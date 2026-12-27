import type React from 'react';
import { useState, useEffect, useCallback } from 'react';
import {
  saveModelPreset,
  deleteModel,
  getAllAvailableModels,
  getActiveModelTarget,
  setActivePresetId,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  getStoredOpenRouterApiKey,
  setOpenRouterApiKey,
  getStoredNvidiaApiKey,
  setNvidiaApiKey,
  getStoredCustomApiKey,
  setCustomApiKey,
  getEnvGeminiApiKey,
  getEnvOpenRouterApiKey,
  getEnvNvidiaApiKey,
  getEnvCustomApiKey,
  getStoredMetaToolingEnabled,
  setStoredMetaToolingEnabled,
  getDedicatedExtractionModelConfig,
  setDedicatedExtractionModelConfig,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
  ACTIVE_MODEL_CHANGE_EVENT,
} from '../../services/modelConfigService';
import type {
  ModelTier,
  ProviderDialect,
  ReasoningCapability,
} from '../../types/agent';
import {
  fetchLmStudioModelsWithCapabilities,
  PROVIDER_CAPABILITIES,
  type DiscoveredLmStudioModel,
} from '../../services/providerCapabilities';

interface SavedModel {
  id: string;
  modelId: string;
  name: string;
  provider: 'gemini' | 'openai-compatible';
  providerDialect: ProviderDialect;
  tier: ModelTier;
  endpointUrl?: string;
}

interface EditingModel {
  id: string;
  modelId: string;
  name: string;
  tier: ModelTier;
}

function getDefaultTierForProvider(provider: ProviderKey): ModelTier {
  return provider === 'gemini' || provider === 'openrouter'
    ? 'frontier'
    : 'local';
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

const PROVIDER_OPTIONS: {
  key: ProviderKey;
  label: string;
  needsEndpoint: boolean;
  needsApiKey: boolean;
  defaultEndpoint: string;
}[] = [
  {
    key: 'gemini',
    label: 'Google Gemini',
    needsEndpoint: false,
    needsApiKey: true,
    defaultEndpoint: '',
  },
  {
    key: 'ollama',
    label: 'Ollama (Local)',
    needsEndpoint: true,
    needsApiKey: false,
    defaultEndpoint: 'http://localhost:11434/v1',
  },
  {
    key: 'lmstudio',
    label: 'LM Studio (Local)',
    needsEndpoint: true,
    needsApiKey: false,
    defaultEndpoint: 'http://localhost:1234/v1',
  },
  {
    key: 'nvidia',
    label: 'NVIDIA NIM',
    needsEndpoint: true,
    needsApiKey: true,
    defaultEndpoint: 'https://integrate.api.nvidia.com/v1',
  },
  {
    key: 'openrouter',
    label: 'OpenRouter',
    needsEndpoint: true,
    needsApiKey: true,
    defaultEndpoint: 'https://openrouter.ai/api/v1',
  },
  {
    key: 'custom',
    label: 'Custom OpenAI-Compatible',
    needsEndpoint: true,
    needsApiKey: true,
    defaultEndpoint: 'http://localhost:8000/v1',
  },
];

/* --- Helper: detect which env var name to show --- */
function getEnvApiKeyName(provider: ProviderKey): string | undefined {
  const name = ENV_API_KEY_NAMES[provider];
  return name?.trim() ? name : undefined;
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
      return getEnvCustomApiKey();
    default:
      return '';
  }
}

/* --- Component --- */
export const UnifiedModelSettings: React.FC<UnifiedModelSettingsProps> = ({
  onFeedback,
}) => {
  // Form state
  const [providerKey, setProviderKey] = useState<ProviderKey>('gemini');
  const [modelId, setModelId] = useState<string>('');
  const [friendlyName, setFriendlyName] = useState<string>('');
  const [endpointUrl, setEndpointUrl] = useState<string>('');
  const [apiKey, setApiKey] = useState<string>('');
  const [modelTier, setModelTier] = useState<ModelTier>('frontier');

  // Editing model state - when user clicks "Edit" on a saved model
  const [editingModel, setEditingModel] = useState<EditingModel | null>(null);

  // Auto-discovered local models (LM Studio / Ollama)
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [discoveredMeta, setDiscoveredMeta] = useState<
    Record<string, DiscoveredLmStudioModel>
  >({});
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState<string | null>(null);

  // Saved models list
  const [savedModels, setSavedModels] = useState<SavedModel[]>([]);

  // Task assignments (bound to presetId)
  const [mainPresetId, setMainPresetId] = useState<string>(
    () => getActiveModelTarget().presetId,
  );
  const [extractionPresetId, setExtractionPresetId] = useState<string>('');
  const [extractionEnabled, setExtractionEnabled] = useState(false);
  const [metaToolingEnabled, setMetaToolingEnabled] = useState(false);

  // Load saved models and active assignments
  useEffect(() => {
    const loadModels = () => {
      const models = getAllAvailableModels();
      setSavedModels(
        models.map((m) => ({
          id: m.id,
          modelId: m.modelId,
          name: m.name,
          provider: m.provider,
          providerDialect: m.providerDialect,
          tier: m.tier,
          endpointUrl: m.endpointUrl,
        })),
      );
      setMainPresetId(getActiveModelTarget().presetId);
    };
    loadModels();
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, loadModels);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, loadModels);
    window.addEventListener(ACTIVE_MODEL_CHANGE_EVENT, loadModels);
    return () => {
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, loadModels);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, loadModels);
      window.removeEventListener(ACTIVE_MODEL_CHANGE_EVENT, loadModels);
    };
  }, []);

  // Load meta-tooling and extraction config on mount
  useEffect(() => {
    setMetaToolingEnabled(getStoredMetaToolingEnabled());
    const extractionCfg = getDedicatedExtractionModelConfig();
    setExtractionEnabled(extractionCfg.enabled);
    const available = getAllAvailableModels();
    const matched = available.find((m) => m.id === extractionCfg.presetId);
    setExtractionPresetId(
      matched ? matched.id : available[0]?.id || extractionCfg.presetId,
    );
  }, []);

  const currentProvider =
    PROVIDER_OPTIONS.find((p) => p.key === providerKey) || PROVIDER_OPTIONS[0];
  const showEndpoint = currentProvider.needsEndpoint;
  const supportsModelDiscovery =
    providerKey === 'lmstudio' || providerKey === 'ollama';

  const fetchAvailableModels = useCallback(
    async (baseUrl: string) => {
      const cleanUrl = baseUrl.trim().replace(/\/+$/, '');
      if (!cleanUrl) return;
      setIsFetchingModels(true);
      setModelFetchError(null);
      try {
        if (providerKey === 'lmstudio') {
          const lmModels = await fetchLmStudioModelsWithCapabilities(cleanUrl);
          if (lmModels && lmModels.length > 0) {
            const metaMap: Record<string, DiscoveredLmStudioModel> = {};
            const ids = lmModels.map((m) => {
              metaMap[m.id] = m;
              return m.id;
            });
            setDiscoveredMeta(metaMap);
            setDiscoveredModels(ids);
            if (!modelId.trim() && !editingModel) {
              setModelId(ids[0]);
            }
            return;
          }
        }

        const res = await fetch(`${cleanUrl}/models`, { method: 'GET' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        const ids: string[] = Array.isArray(json?.data)
          ? json.data
              .map((m: { id?: unknown }) =>
                typeof m?.id === 'string' ? m.id : '',
              )
              .filter(Boolean)
          : [];
        setDiscoveredMeta({});
        setDiscoveredModels(ids);
        if (ids.length === 0) {
          setModelFetchError('No models loaded in server.');
        } else if (!modelId.trim() && !editingModel) {
          setModelId(ids[0]);
        }
      } catch {
        setDiscoveredMeta({});
        setDiscoveredModels([]);
        setModelFetchError(
          `Could not reach ${cleanUrl}/models — enter model ID manually or start server.`,
        );
      } finally {
        setIsFetchingModels(false);
      }
    },
    [editingModel, modelId, providerKey],
  );

  useEffect(() => {
    if (!supportsModelDiscovery || !endpointUrl.trim()) {
      setDiscoveredModels([]);
      setModelFetchError(null);
      return;
    }
    fetchAvailableModels(endpointUrl);
  }, [endpointUrl, fetchAvailableModels, supportsModelDiscovery]);
  const showApiKey = currentProvider.needsApiKey;

  const loadStoredApiKeyForProvider = useCallback(
    (key: ProviderKey): string => {
      if (key === 'gemini') return getStoredGeminiApiKey();
      if (key === 'openrouter') return getStoredOpenRouterApiKey();
      if (key === 'nvidia') return getStoredNvidiaApiKey();
      if (key === 'custom') return getStoredCustomApiKey();
      return '';
    },
    [],
  );

  const handleProviderChange = (nextKey: ProviderKey) => {
    setProviderKey(nextKey);
    const nextOption = PROVIDER_OPTIONS.find((p) => p.key === nextKey);
    setEndpointUrl(nextOption?.defaultEndpoint || '');
    setApiKey(loadStoredApiKeyForProvider(nextKey));
    if (!editingModel) {
      setModelTier(getDefaultTierForProvider(nextKey));
    }
  };

  // Load initial API key for default provider on mount
  useEffect(() => {
    setApiKey(loadStoredApiKeyForProvider(providerKey));
  }, [loadStoredApiKeyForProvider, providerKey]);

  const handleSaveModel = (e: React.FormEvent) => {
    e.preventDefault();
    const finalModelId = modelId.trim();
    const finalName = friendlyName.trim() || finalModelId;
    if (!finalModelId) return;

    const isGemini = providerKey === 'gemini';
    const trimmedEndpoint = endpointUrl.trim();
    if (!isGemini && !trimmedEndpoint) {
      onFeedback('Endpoint URL is required for OpenAI-compatible providers');
      return;
    }

    if (providerKey === 'gemini' && apiKey) setStoredGeminiApiKey(apiKey);
    if (providerKey === 'openrouter' && apiKey) setOpenRouterApiKey(apiKey);
    if (providerKey === 'nvidia' && apiKey) setNvidiaApiKey(apiKey);
    if (providerKey === 'custom' && apiKey) setCustomApiKey(apiKey);

    const meta = discoveredMeta[finalModelId];
    const reasoningCapability: ReasoningCapability | undefined =
      meta?.reasoningCapability;

    const saved = saveModelPreset({
      id: editingModel?.id,
      modelId: finalModelId,
      contextWindow: meta?.contextWindow,
      reasoningCapability,
      name: finalName,
      provider: isGemini ? 'gemini' : 'openai-compatible',
      providerDialect: providerKey,
      tier: modelTier,
      endpointUrl: isGemini ? undefined : trimmedEndpoint,
    });

    setActivePresetId(saved.id);
    setMainPresetId(saved.id);

    if (editingModel) {
      onFeedback(`Model "${saved.name}" updated and activated`);
      setEditingModel(null);
      setModelId('');
      setFriendlyName('');
      setApiKey(loadStoredApiKeyForProvider(providerKey));
      setEndpointUrl(currentProvider.defaultEndpoint || '');
    } else {
      onFeedback(`Model "${saved.name}" saved and activated`);
      setModelId('');
      setFriendlyName('');
      setApiKey(loadStoredApiKeyForProvider(providerKey));
    }
  };

  const handleUseModel = (presetId: string, name: string) => {
    setActivePresetId(presetId);
    setMainPresetId(presetId);
    onFeedback(`Main agent set to "${name}"`);
  };

  const handleDeleteModel = (presetId: string, name: string) => {
    deleteModel(presetId);
    onFeedback(`Removed "${name}"`);
    setMainPresetId(getActiveModelTarget().presetId);
    const updatedExtraction = getDedicatedExtractionModelConfig();
    setExtractionEnabled(updatedExtraction.enabled);
    setExtractionPresetId(updatedExtraction.presetId);
  };

  const handleToggleExtraction = (enabled: boolean) => {
    setExtractionEnabled(enabled);
    const available = getAllAvailableModels();
    const effectiveId =
      available.find((m) => m.id === extractionPresetId)?.id ||
      available[0]?.id ||
      extractionPresetId;
    if (enabled && effectiveId) {
      setExtractionPresetId(effectiveId);
      setDedicatedExtractionModelConfig({
        enabled: true,
        presetId: effectiveId,
      });
    } else {
      setDedicatedExtractionModelConfig({ enabled });
    }
    onFeedback(
      enabled
        ? 'Extraction sub-agent enabled'
        : 'Extraction sub-agent disabled',
    );
  };

  const handleExtractionModelChange = (presetId: string) => {
    setExtractionPresetId(presetId);
    setDedicatedExtractionModelConfig({ enabled: true, presetId });
    setExtractionEnabled(true);
    const chosen = getAllAvailableModels().find((m) => m.id === presetId);
    onFeedback(`Extraction model set to ${chosen?.name || presetId}`);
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
        <h3 className="text-xs font-semibold text-[var(--vs-fg-active)] uppercase tracking-wider font-mono">
          SAVE MODEL
        </h3>

        <form onSubmit={handleSaveModel} className="space-y-3">
          <div className="space-y-1">
            <select
              value={providerKey}
              onChange={(e) =>
                handleProviderChange(e.target.value as ProviderKey)
              }
              className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] outline-none cursor-pointer"
            >
              {PROVIDER_OPTIONS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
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
                    setEditingModel((prev) =>
                      prev ? { ...prev, modelId: e.target.value } : null,
                    );
                  }}
                  className="flex-1 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] font-mono outline-none"
                >
                  {!discoveredModels.includes(
                    editingModel ? editingModel.modelId : modelId,
                  ) &&
                    (editingModel ? editingModel.modelId : modelId) && (
                      <option
                        value={editingModel ? editingModel.modelId : modelId}
                      >
                        {editingModel ? editingModel.modelId : modelId} (custom)
                      </option>
                    )}
                  {discoveredModels.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => fetchAvailableModels(endpointUrl)}
                  disabled={isFetchingModels}
                  className="px-3 py-2 bg-[var(--vs-bg-editor)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded text-xs text-[var(--vs-fg-primary)] disabled:opacity-50"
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
                    setEditingModel((prev) =>
                      prev ? { ...prev, modelId: e.target.value } : null,
                    );
                  }}
                  placeholder="Model ID (e.g. gemini-2.5-flash, llama3.2:latest, nvidia/nemotron-70b)"
                  className="flex-1 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] font-mono outline-none"
                />
                {supportsModelDiscovery && (
                  <button
                    type="button"
                    onClick={() => fetchAvailableModels(endpointUrl)}
                    disabled={isFetchingModels}
                    className="px-3 py-2 bg-[var(--vs-bg-editor)] hover:bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded text-xs text-[var(--vs-fg-primary)] disabled:opacity-50"
                    title="Fetch available models from local server"
                  >
                    {isFetchingModels ? '...' : 'Refresh'}
                  </button>
                )}
              </div>
            )}
            {supportsModelDiscovery && modelFetchError && (
              <p className="text-xs text-[var(--vs-fg-muted)]">
                {modelFetchError}
              </p>
            )}
          </div>

          <div className="space-y-1">
            <input
              type="text"
              value={editingModel ? editingModel.name : friendlyName}
              onChange={(e) => {
                setFriendlyName(e.target.value);
                setEditingModel((prev) =>
                  prev ? { ...prev, name: e.target.value } : null,
                );
              }}
              placeholder="Label (optional, e.g. My Fast Model)"
              className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] outline-none"
            />
          </div>

          {showEndpoint && (
            <div className="space-y-1">
              <input
                type="text"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="Base URL (e.g. http://localhost:11434/v1)"
                className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-primary)] font-mono outline-none"
              />
            </div>
          )}

          {showApiKey && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono">
                <label
                  htmlFor="provider-api-key"
                  className="text-[var(--vs-fg-muted)]"
                >
                  API Key:
                </label>
                {getEnvApiKey(providerKey) && (
                  <span className="text-emerald-400">
                    Detected in .env ({getEnvApiKeyName(providerKey)})
                  </span>
                )}
              </div>
              <input
                id="provider-api-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={apiKey ? '' : getEnvApiKeyPlaceholder(providerKey)}
                className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-primary)] font-mono outline-none"
              />
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="pipeline-tier"
              className="block text-[10px] font-mono text-[var(--vs-fg-muted)]"
            >
              Pipeline Tier:
            </label>
            <div id="pipeline-tier" className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setModelTier('frontier')}
                className={`px-3 py-1.5 rounded text-xs border text-left transition-colors cursor-pointer ${
                  modelTier === 'frontier'
                    ? 'bg-[var(--vs-bg-surface)] border-[var(--vs-fg-info)] text-[var(--vs-fg-active)]'
                    : 'bg-[var(--vs-bg-surface)] border-[var(--vs-border-separator)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                }`}
              >
                <div className="font-medium">Frontier</div>
                <div className="text-[10px] opacity-75">
                  Full paper + tools in turn
                </div>
              </button>
              <button
                type="button"
                onClick={() => setModelTier('local')}
                className={`px-3 py-1.5 rounded text-xs border text-left transition-colors cursor-pointer ${
                  modelTier === 'local'
                    ? 'bg-[var(--vs-fg-info)]/15 border-[var(--vs-fg-info)] text-[var(--vs-fg-active)]'
                    : 'bg-[var(--vs-bg-surface)] border-[var(--vs-border-separator)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                }`}
              >
                <div className="font-medium">Local / Iterative</div>
                <div className="text-[10px] opacity-75">
                  Reference pointers + tools JIT
                </div>
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-2 px-3 rounded bg-[var(--vs-fg-success)] hover:text-[var(--vs-fg-on-accent)] text-[var(--vs-fg-on-accent)] text-sm font-medium transition-colors cursor-pointer"
          >
            Save Model
          </button>
        </form>
      </section>

      {/* SAVED MODELS LIST */}
      <section className="space-y-4 pt-4 border-t border-[var(--vs-border-subtle)]">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[var(--vs-fg-active)] uppercase tracking-wider font-mono">
            SAVED MODELS ({savedModels.length})
          </h3>
        </div>

        {savedModels.length === 0 ? (
          <p className="text-xs text-[var(--vs-fg-muted)]">
            No models saved yet. Add one above.
          </p>
        ) : (
          <div className="space-y-1">
            {savedModels.map((m) => (
              <div
                key={m.id}
                className="flex items-center justify-between gap-3 py-2 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-[var(--vs-fg-active)] truncate">
                      {m.name}
                    </p>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--vs-bg-surface)] text-[var(--vs-fg-muted)]">
                      {PROVIDER_CAPABILITIES[m.providerDialect].badgeLabel}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--vs-bg-surface)] text-[var(--vs-fg-info)]">
                      {m.tier === 'frontier' ? 'Frontier' : 'Local'}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--vs-fg-muted)] font-mono truncate">
                    {m.modelId} {m.endpointUrl ? `· ${m.endpointUrl}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleUseModel(m.id, m.name)}
                    className="text-xs text-[var(--vs-fg-info)] hover:underline cursor-pointer"
                  >
                    Use
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetProvider = m.providerDialect;
                      const defaultEp =
                        PROVIDER_OPTIONS.find((p) => p.key === targetProvider)
                          ?.defaultEndpoint || '';
                      setProviderKey(targetProvider);
                      setEndpointUrl(m.endpointUrl || defaultEp);
                      setApiKey(loadStoredApiKeyForProvider(targetProvider));
                      setModelId(m.modelId);
                      setFriendlyName(m.name);
                      setModelTier(m.tier);
                      setEditingModel({
                        id: m.id,
                        modelId: m.modelId,
                        name: m.name,
                        tier: m.tier,
                      });
                    }}
                    className="text-xs text-[var(--vs-fg-info)] hover:underline cursor-pointer"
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
      <section className="space-y-4 pt-4 border-t border-[var(--vs-border-subtle)]">
        <h3 className="text-xs font-semibold text-[var(--vs-fg-active)] uppercase tracking-wider font-mono">
          TASK ASSIGNMENTS
        </h3>

        {/* Main Agent */}
        <div className="space-y-2">
          <div className="space-y-1">
            <p className="text-xs font-medium text-[var(--vs-fg-active)]">
              Main Agent
            </p>
            <select
              value={mainPresetId}
              onChange={(e) =>
                handleUseModel(
                  e.target.value,
                  savedModels.find((m) => m.id === e.target.value)?.name || '',
                )
              }
              className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] outline-none cursor-pointer"
            >
              {savedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.modelId})
                </option>
              ))}
            </select>
          </div>

          {/* Meta-Tooling Toggle */}
          <label className="flex items-center justify-between py-2">
            <div>
              <p className="text-sm font-medium text-[var(--vs-fg-active)]">
                Meta-Tooling
              </p>
              <p className="text-xs text-[var(--vs-fg-muted)]">
                Load tool suites on-demand for local models (reduces prompt
                tokens)
              </p>
            </div>
            <input
              type="checkbox"
              checked={metaToolingEnabled}
              onChange={(e) => handleToggleMetaTooling(e.target.checked)}
              className="w-5 h-5 accent-[var(--vs-fg-info)] cursor-pointer"
            />
          </label>
        </div>

        {/* Extraction Sub-Agent */}
        <div className="space-y-2 pt-4 border-t border-[var(--vs-border-subtle)]">
          <label className="flex items-center justify-between py-2">
            <div>
              <p className="text-sm font-medium text-[var(--vs-fg-active)]">
                Extraction Sub-Agent
              </p>
              <p className="text-xs text-[var(--vs-fg-muted)]">
                Dedicated model for PDF extraction (vision/multimodal)
              </p>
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
                value={extractionPresetId}
                onChange={(e) => handleExtractionModelChange(e.target.value)}
                className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-fg-info)] rounded px-3 py-2 text-sm text-[var(--vs-fg-active)] outline-none cursor-pointer"
              >
                {savedModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.modelId})
                  </option>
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
