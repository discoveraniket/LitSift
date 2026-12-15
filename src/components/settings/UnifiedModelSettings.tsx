import React, { useState, useEffect } from 'react';
import {
  saveModelPreset,
  deleteModel,
  getAllAvailableModels,
  touchModelUsage,
  setLocalEndpointUrl,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  getStoredGenericEndpointApiKey,
  setGenericEndpointApiKey,
  getStoredOpenRouterApiKey,
  setOpenRouterApiKey,
  getEnvGeminiApiKey,
  getEnvOpenRouterApiKey,
  getEnvNvidiaApiKey,
  getEnvGenericEndpointApiKey,
  getStoredMetaToolingEnabled,
  setStoredMetaToolingEnabled,
  getDedicatedExtractionModelConfig,
  setDedicatedExtractionModelConfig,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
} from '../../services/modelConfigService';
import type { ProviderDialect } from '../../types/agent';
interface SavedModel {
  id: string;
  name: string;
  provider: 'gemini' | 'openai-compatible';
  providerDialect?: ProviderDialect;
  endpointUrl?: string;
}

interface EditingModel {
  id: string;        // the original model's id (to delete after new save)
  modelId: string;   // current modelId in form
  name: string;      // current name in form
  modelIdBackup: string; // original modelId before edit started
  nameBackup: string; // original name before edit started
}

interface UnifiedModelSettingsProps {
  onFeedback: (msg: string) => void;
}

type ProviderKey = ProviderDialect;

// Env var name mapping per provider
const ENV_API_KEY_NAMES: Record<ProviderKey, string> = {
  gemini: 'VITE_GEMINI_API_KEY',
  ollama: '',
  lmstudio: '',
  nvidia: 'VITE_NVIDIA_API_KEY',
  openrouter: 'VITE_OPENROUTER_API_KEY',
  custom: 'VITE_GENERIC_ENDPOINT_API_KEY',
};

// Placeholder text when no key detected
const ENV_API_KEY_PLACEHOLDERS: Record<ProviderKey, string> = {
  gemini: 'AIzaSy...',
  ollama: '',
  lmstudio: '',
  nvidia: 'nvapi-...',
  openrouter: 'sk-or-v1-...',
  custom: 'nvapi-... or custom key',
};

const PROVIDER_OPTIONS: { key: ProviderKey; label: string; needsEndpoint: boolean; needsApiKey: boolean; defaultEndpoint: string }[] = [
  { key: 'gemini', label: 'Google Gemini', needsEndpoint: false, needsApiKey: true, defaultEndpoint: '' },
  { key: 'ollama', label: 'Ollama (Local)', needsEndpoint: true, needsApiKey: false, defaultEndpoint: 'http://localhost:11434/v1' },
  { key: 'lmstudio', label: 'LM Studio (Local)', needsEndpoint: true, needsApiKey: false, defaultEndpoint: 'http://localhost:1234/v1' },
  { key: 'nvidia', label: 'NVIDIA NIM', needsEndpoint: true, needsApiKey: true, defaultEndpoint: 'https://integrate.api.nvidia.com/v1' },
  { key: 'openrouter', label: 'OpenRouter', needsEndpoint: true, needsApiKey: true, defaultEndpoint: 'https://openrouter.ai/api/v1' },
  { key: 'custom', label: 'Custom OpenAI-Compatible', needsEndpoint: true, needsApiKey: true, defaultEndpoint: 'http://localhost:8000/v1' },
];

/* --- Helper: detect which env var name to show --- */
function getEnvApiKeyName(provider: ProviderKey): string | undefined {
  const name = ENV_API_KEY_NAMES[provider];
  return name && name.trim() ? name : undefined;
}

function getEnvApiKeyPlaceholder(provider: ProviderKey): string {
  return ENV_API_KEY_PLACEHOLDERS[provider] || 'API Key';
}

function getEnvApiKey(provider: ProviderKey): string {
  switch (provider) {
    case 'gemini':
      return getEnvGeminiApiKey();
    case 'openrouter':
      return getEnvOpenRouterApiKey();
    case 'nvidia':
      return getEnvNvidiaApiKey();
    case 'custom':
      return getEnvGenericEndpointApiKey();
    default:
      return '';
  }
}

/* --- Component --- */
export const UnifiedModelSettings: React.FC<UnifiedModelSettingsProps> = ({ onFeedback }) => {
  // Form state
  const [providerKey, setProviderKey] = useState<ProviderKey>('gemini');
  const [modelId, setModelId] = useState<string>('');
  const [friendlyName, setFriendlyName] = useState<string>('');
  const [endpointUrl, setEndpointUrl] = useState<string>('');
  const [apiKey, setApiKey] = useState<string>('');

  // Editing model state - when user clicks "Edit" on a saved model
  const [editingModel, setEditingModel] = useState<EditingModel | null>(null);

  // Auto-discovered local models (LM Studio / Ollama)
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<string | null>(null);

  // Saved models list
  const [savedModels, setSavedModels] = useState<SavedModel[]>([]);

  // Task assignments
  const [mainModelId, setMainModelId] = useState<string>('');
  const [extractionModelId, setExtractionModelId] = useState<string>('');
  const [extractionEnabled, setExtractionEnabled] = useState(false);
  const [metaToolingEnabled, setMetaToolingEnabled] = useState(false);

  // Load saved models on mount and when changes occur
  useEffect(() => {
    const loadModels = () => {
      const models = getAllAvailableModels();
      setSavedModels(models.map(m => ({
        id: m.id,
        name: m.name,
        provider: m.provider,
        endpointUrl: m.endpointUrl,
      })));
      // Set main model to currently active if not set
      if (!mainModelId && models.length > 0) {
        const active = models.find(m => m.id === localStorage.getItem('litsift_active_model'));
        setMainModelId(active?.id || models[0].id);
      }
    };
    loadModels();
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, loadModels);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, loadModels);
    return () => {
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, loadModels);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, loadModels);
    };
  }, [mainModelId]);

  // Load meta-tooling and extraction config on mount
  useEffect(() => {
    setMetaToolingEnabled(getStoredMetaToolingEnabled());
    const extractionCfg = getDedicatedExtractionModelConfig();
    setExtractionEnabled(extractionCfg.enabled);
    setExtractionModelId(extractionCfg.modelId);
  }, []);

  const currentProvider = PROVIDER_OPTIONS.find(p => p.key === providerKey)!;
  const showEndpoint = currentProvider.needsEndpoint;
  const supportsModelDiscovery = providerKey === 'lmstudio' || providerKey === 'ollama';

  const fetchAvailableModels = async (baseUrl: string) => {
    const cleanUrl = baseUrl.trim().replace(/\/+$/, '');
    if (!cleanUrl) return;
    setIsFetchingModels(true);
    setModelFetchError(null);
    try {
      const res = await fetch(`${cleanUrl}/models`, { method: 'GET' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      const ids: string[] = Array.isArray(json?.data)
        ? json.data.map((m: { id?: unknown }) => (typeof m?.id === 'string' ? m.id : '')).filter(Boolean)
        : [];
      setDiscoveredModels(ids);
      if (ids.length === 0) {
        setModelFetchError('No models loaded in server.');
      } else if (!modelId.trim() && !editingModel) {
        setModelId(ids[0]);
      }
    } catch {
      setDiscoveredModels([]);
      setModelFetchError(`Could not reach ${cleanUrl}/models — enter model ID manually or start server.`);
    } finally {
      setIsFetchingModels(false);
    }
  };

  useEffect(() => {
    if (!supportsModelDiscovery || !endpointUrl.trim()) {
      setDiscoveredModels([]);
      setModelFetchError(null);
      return;
    }
    fetchAvailableModels(endpointUrl);
  }, [providerKey, endpointUrl]);
  const showApiKey = currentProvider.needsApiKey;

  // Update endpoint default and detect env var when provider changes
  useEffect(() => {
    if (currentProvider.defaultEndpoint) {
      setEndpointUrl(currentProvider.defaultEndpoint);
      setLocalEndpointUrl(currentProvider.defaultEndpoint);
    } else {
      setEndpointUrl('');
    }
    // Load API key from storage if previously saved, otherwise keep empty
    // (env var detection happens via getEnvApiKey() on render)
    if (providerKey === 'gemini') setApiKey(getStoredGeminiApiKey());
    else if (providerKey === 'openrouter') setApiKey(getStoredOpenRouterApiKey());
    else if (providerKey === 'nvidia' || providerKey === 'custom') setApiKey(getStoredGenericEndpointApiKey());
    else setApiKey('');
  }, [providerKey]);

  const handleSaveModel = (e: React.FormEvent) => {
    e.preventDefault();
    const finalModelId = modelId.trim();
    const finalName = friendlyName.trim() || finalModelId;
    if (!finalModelId) return;

    // If we're editing an existing model, preserve the old one
    // and create a new entry with the edited values
    if (editingModel) {
      // Save the edited model as a new preset
      if (providerKey === 'gemini' && apiKey) setStoredGeminiApiKey(apiKey);
      if (providerKey === 'openrouter' && apiKey) setOpenRouterApiKey(apiKey);
      if ((providerKey === 'nvidia' || providerKey === 'custom') && apiKey) setGenericEndpointApiKey(apiKey);
      if (showEndpoint && endpointUrl) setLocalEndpointUrl(endpointUrl);

      const isGemini = providerKey === 'gemini';
      const saved = saveModelPreset({
        modelId: finalModelId,
        name: finalName,
        provider: isGemini ? 'gemini' : 'openai-compatible',
        providerDialect: providerKey,
        tier: isGemini ? 'frontier' : 'local',
        endpointUrl: isGemini ? undefined : endpointUrl.trim(),
      });

      // Keep the old model - do NOT delete it
      // Auto-select the new model
      setMainModelId(saved.modelId);
      window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: saved.modelId }));
      onFeedback(`Model "${saved.name}" saved and activated (edited version)`);

      // Reset editing state and form
      setEditingModel(null);
      setModelId('');
      setFriendlyName('');
      setApiKey('');
      setEndpointUrl('');
    } else {
      // Save API key to storage
      if (providerKey === 'gemini' && apiKey) setStoredGeminiApiKey(apiKey);
      if (providerKey === 'openrouter' && apiKey) setOpenRouterApiKey(apiKey);
      if ((providerKey === 'nvidia' || providerKey === 'custom') && apiKey) setGenericEndpointApiKey(apiKey);
      if (showEndpoint && endpointUrl) setLocalEndpointUrl(endpointUrl);

      const isGemini = providerKey === 'gemini';
      const saved = saveModelPreset({
        modelId: finalModelId,
        name: finalName,
        provider: isGemini ? 'gemini' : 'openai-compatible',
        providerDialect: providerKey,
        tier: isGemini ? 'frontier' : 'local',
        endpointUrl: isGemini ? undefined : endpointUrl.trim(),
      });

      // Auto-select as main model
      setMainModelId(saved.modelId);
      window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: saved.modelId }));
      onFeedback(`Model "${saved.name}" saved and activated`);

      // Reset form
      setModelId('');
      setFriendlyName('');
      setApiKey('');
    }
  };

  const handleUseModel = (modelId: string, name: string) => {
    touchModelUsage(modelId);
    setMainModelId(modelId);
    window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: modelId }));
    onFeedback(`Main agent set to "${name}"`);
  };

  const handleDeleteModel = (modelId: string, name: string) => {
    deleteModel(modelId);
    onFeedback(`Removed "${name}"`);
    if (mainModelId === modelId) setMainModelId('');
    if (extractionModelId === modelId) setExtractionModelId('');
  };

  const handleToggleExtraction = (enabled: boolean) => {
    setExtractionEnabled(enabled);
    const updated = { ...getDedicatedExtractionModelConfig(), enabled };
    setDedicatedExtractionModelConfig(updated);
    onFeedback(enabled ? `Extraction sub-agent enabled` : 'Extraction sub-agent disabled');
  };

  const handleExtractionModelChange = (modelId: string) => {
    setExtractionModelId(modelId);
    const chosen = getAllAvailableModels().find((m) => m.id === modelId);
    const updated = {
      ...getDedicatedExtractionModelConfig(),
      modelId,
      provider: chosen?.provider || 'gemini',
      providerDialect: chosen?.providerDialect,
      endpointUrl: chosen?.endpointUrl,
      enabled: true,
    };
    setDedicatedExtractionModelConfig(updated);
    setExtractionEnabled(true);
    onFeedback(`Extraction model set to ${modelId}`);
  };

  const handleToggleMetaTooling = (enabled: boolean) => {
    setMetaToolingEnabled(enabled);
    setStoredMetaToolingEnabled(enabled);
    onFeedback(enabled ? 'Meta-tooling enabled' : 'Meta-tooling disabled');
  };

  return (
    <div className="space-y-8">
      {/* SAVE MODEL FORM */}
      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-white uppercase tracking-wider font-mono">SAVE MODEL</h3>

        <form onSubmit={handleSaveModel} className="space-y-3">
          <div className="space-y-1">
            <select
              value={providerKey}
              onChange={(e) => setProviderKey(e.target.value as ProviderKey)}
              className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white outline-none cursor-pointer"
            >
              {PROVIDER_OPTIONS.map(p => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            {supportsModelDiscovery && discoveredModels.length > 0 ? (
              <div className="flex gap-2">
                <select
                  value={editingModel ? editingModel.modelId : modelId}
                  onChange={(e) => {
                    setModelId(e.target.value);
                    setEditingModel(prev => prev ? { ...prev, modelId: e.target.value } : null);
                  }}
                  className="flex-1 bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white font-mono outline-none"
                >
                  {!discoveredModels.includes(editingModel ? editingModel.modelId : modelId) && (editingModel ? editingModel.modelId : modelId) && (
                    <option value={editingModel ? editingModel.modelId : modelId}>
                      {editingModel ? editingModel.modelId : modelId} (custom)
                    </option>
                  )}
                  {discoveredModels.map((id) => (
                    <option key={id} value={id}>{id}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => fetchAvailableModels(endpointUrl)}
                  disabled={isFetchingModels}
                  className="px-3 py-2 bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-[#333333] rounded text-xs text-[#cccccc] disabled:opacity-50"
                  title="Refresh available models"
                >
                  {isFetchingModels ? '...' : 'Refresh'}
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={editingModel ? editingModel.modelId : modelId}
                  onChange={(e) => {
                    setModelId(e.target.value);
                    setEditingModel(prev => prev ? { ...prev, modelId: e.target.value } : null);
                  }}
                  placeholder="Model ID (e.g. gemini-2.5-flash, llama3.2:latest, nvidia/nemotron-70b)"
                  className="flex-1 bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white font-mono outline-none"
                />
                {supportsModelDiscovery && (
                  <button
                    type="button"
                    onClick={() => fetchAvailableModels(endpointUrl)}
                    disabled={isFetchingModels}
                    className="px-3 py-2 bg-[#1f1f1f] hover:bg-[#2a2a2a] border border-[#333333] rounded text-xs text-[#cccccc] disabled:opacity-50"
                    title="Fetch available models from local server"
                  >
                    {isFetchingModels ? '...' : 'Refresh'}
                  </button>
                )}
              </div>
            )}
            {supportsModelDiscovery && modelFetchError && (
              <p className="text-xs text-[#888888]">{modelFetchError}</p>
            )}
          </div>

          <div className="space-y-1">
            <input
              type="text"
              value={editingModel ? editingModel.name : friendlyName}
              onChange={(e) => {
                setFriendlyName(e.target.value);
                setEditingModel(prev => prev ? { ...prev, name: e.target.value } : null);
              }}
              placeholder="Label (optional, e.g. My Fast Model)"
              className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white outline-none"
            />
          </div>

          {showEndpoint && (
            <div className="space-y-1">
              <input
                type="text"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="Base URL (e.g. http://localhost:11434/v1)"
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}

          {showApiKey && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono">
                <label className="text-[#888888]">API Key:</label>
                {getEnvApiKey(providerKey) && (
                  <span className="text-emerald-400">Detected in .env ({getEnvApiKeyName(providerKey)})</span>
                )}
              </div>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={apiKey ? '' : getEnvApiKeyPlaceholder(providerKey)}
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2 px-3 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-sm font-medium transition-colors cursor-pointer"
          >
            Save Model
          </button>
        </form>
      </section>

      {/* SAVED MODELS LIST */}
      <section className="space-y-4 pt-4 border-t border-[#2b2b2b]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-white uppercase tracking-wider font-mono">
            SAVED MODELS ({savedModels.length})
          </h3>
        </div>

        {savedModels.length === 0 ? (
          <p className="text-xs text-[#666666]">No models saved yet. Add one above.</p>
        ) : (
          <div className="space-y-1">
            {savedModels.map(m => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-white truncate">{m.name}</p>
                  <p className="text-xs text-[#666666] font-mono truncate">
                    {m.id} {m.endpointUrl ? `· ${m.endpointUrl}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUseModel(m.id, m.name)}
                    className="text-xs text-[#58a6ff] hover:underline cursor-pointer"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingModel({
                      id: m.id,
                      modelIdBackup: m.id,
                      nameBackup: m.name,
                      modelId: m.id,
                      name: m.name,
                    })}
                    className="text-xs text-[#58a6ff] hover:underline cursor-pointer"
                    title="Edit"
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteModel(m.id, m.name)}
                    className="text-red-400 hover:text-red-300 cursor-pointer text-sm"
                    title="Delete"
                  >
                    🗑
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* TASK ASSIGNMENTS */}
      <section className="space-y-4 pt-4 border-t border-[#2b2b2b]">
        <h3 className="text-xs font-semibold text-white uppercase tracking-wider font-mono">TASK ASSIGNMENTS</h3>

        {/* Main Agent */}
        <div className="space-y-2">
          <div className="space-y-1">
            <p className="text-xs font-medium text-white">Main Agent</p>
            <select
              value={mainModelId}
              onChange={(e) => handleUseModel(e.target.value, savedModels.find(m => m.id === e.target.value)?.name || '')}
              className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white outline-none cursor-pointer"
            >
              {savedModels.map(m => (
                <option key={m.id} value={m.id}>{m.name} ({m.id})</option>
              ))}
            </select>
          </div>

          {/* Meta-Tooling Toggle */}
          <label className="flex items-center justify-between py-2">
            <div>
              <p className="text-sm font-medium text-white">Meta-Tooling</p>
              <p className="text-xs text-[#888888]">Load tool suites on-demand for local models (reduces prompt tokens)</p>
            </div>
            <input
              type="checkbox"
              checked={metaToolingEnabled}
              onChange={(e) => handleToggleMetaTooling(e.target.checked)}
              className="w-5 h-5 accent-[#58a6ff] cursor-pointer"
            />
          </label>
        </div>

        {/* Extraction Sub-Agent */}
        <div className="space-y-2 pt-4 border-t border-[#2b2b2b]">
          <label className="flex items-center justify-between py-2">
            <div>
              <p className="text-sm font-medium text-white">Extraction Sub-Agent</p>
              <p className="text-xs text-[#888888}">Dedicated model for PDF extraction (vision/multimodal)</p>
            </div>
            <input
              type="checkbox"
              checked={extractionEnabled}
              onChange={(e) => handleToggleExtraction(e.target.checked)}
              className="w-5 h-5 accent-emerald-500 cursor-pointer"
            />
          </label>

          {extractionEnabled && (
            <div className="space-y-1">
              <select
                value={extractionModelId}
                onChange={(e) => handleExtractionModelChange(e.target.value)}
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-3 py-2 text-sm text-white outline-none cursor-pointer"
              >
                {savedModels.map(m => (
                  <option key={m.id} value={m.id}>{m.name} ({m.id})</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};

export default UnifiedModelSettings;
