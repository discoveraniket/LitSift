import React, { useState } from 'react';
import { Check, Layers, Cpu } from 'lucide-react';
import {
  saveModelPreset,
  getLocalEndpointUrl,
  setLocalEndpointUrl,
  getEnvGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  getStoredGenericEndpointApiKey,
  getEnvNvidiaApiKey,
  setGenericEndpointApiKey,
  getStoredOpenRouterApiKey,
  getEnvOpenRouterApiKey,
  setOpenRouterApiKey,
  getStoredMetaToolingEnabled,
  setStoredMetaToolingEnabled,
  getDedicatedExtractionModelConfig,
  setDedicatedExtractionModelConfig,
  DedicatedExtractionConfig,
} from '../../services/modelConfigService';
import { PROVIDERS, ProviderKey } from './providerPresets';
import { ModelHistoryList } from './ModelHistoryList';

interface UnifiedModelSettingsProps {
  onFeedback: (msg: string) => void;
}

export const UnifiedModelSettings: React.FC<UnifiedModelSettingsProps> = ({ onFeedback }) => {
  const [providerKey, setProviderKey] = useState<ProviderKey>('gemini');
  const [selectedModelId, setSelectedModelId] = useState<string>('gemini-2.5-flash');
  const [customModelId, setCustomModelId] = useState<string>('');
  const [friendlyName, setFriendlyName] = useState<string>('');
  const [endpointUrl, setEndpointUrl] = useState<string>(getLocalEndpointUrl);
  const [geminiKey, setGeminiKey] = useState<string>(getStoredGeminiApiKey);
  const [genericKey, setGenericKey] = useState<string>(getStoredGenericEndpointApiKey);
  const [openRouterKey, setOpenRouterKey] = useState<string>(getStoredOpenRouterApiKey);
  const [metaToolingEnabled, setMetaToolingEnabled] = useState<boolean>(getStoredMetaToolingEnabled);

  // Dedicated Extraction Sub-Agent State
  const [extractionConfig, setExtractionConfig] = useState<DedicatedExtractionConfig>(getDedicatedExtractionModelConfig);
  const [isExtractionCustom, setIsExtractionCustom] = useState<boolean>(() => {
    const cfg = getDedicatedExtractionModelConfig();
    return !['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'].includes(cfg.modelId);
  });
  const [extractionCustomModel, setExtractionCustomModel] = useState<string>(() => {
    const cfg = getDedicatedExtractionModelConfig();
    return !['gemini-3.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'].includes(cfg.modelId)
      ? cfg.modelId
      : '';
  });

  const handleToggleDedicatedExtraction = (checked: boolean) => {
    const updated = { ...extractionConfig, enabled: checked };
    setExtractionConfig(updated);
    setDedicatedExtractionModelConfig(updated);
    onFeedback(
      checked
        ? `Dedicated extraction enabled using ${updated.modelId}`
        : 'Dedicated extraction disabled (inheriting main agent model)'
    );
  };

  const handleExtractionModelChange = (modelId: string) => {
    let provider: DedicatedExtractionConfig['provider'] = 'gemini';
    if (modelId.startsWith('nvidia/') || modelId.startsWith('meta/') || modelId.startsWith('deepseek') || modelId.includes('/')) {
      provider = 'openai-compatible';
    }
    const updated = { ...extractionConfig, modelId, provider };
    setExtractionConfig(updated);
    setDedicatedExtractionModelConfig(updated);
    onFeedback(`Extraction sub-agent model set to ${modelId}`);
  };

  const handleToggleMetaTooling = (checked: boolean) => {
    setMetaToolingEnabled(checked);
    setStoredMetaToolingEnabled(checked);
    onFeedback(
      checked
        ? 'Meta-tooling enabled for local models (on-demand suite loading)'
        : 'Meta-tooling disabled for local models (all tools exposed)'
    );
  };

  const activeProvider = PROVIDERS.find((p) => p.key === providerKey) || PROVIDERS[0];
  const isCustomModel = selectedModelId === '__custom__' || providerKey === 'custom';

  const handleProviderChange = (newKey: ProviderKey) => {
    setProviderKey(newKey);
    const p = PROVIDERS.find((item) => item.key === newKey) || PROVIDERS[0];
    if (p.defaultEndpoint) {
      setEndpointUrl(p.defaultEndpoint);
      setLocalEndpointUrl(p.defaultEndpoint);
    }
    if (p.curatedModels.length > 0) {
      setSelectedModelId(p.curatedModels[0].id);
      setFriendlyName(p.curatedModels[0].name);
    } else {
      setSelectedModelId('__custom__');
      setFriendlyName('');
    }
  };

  const handleModelDropdownChange = (val: string) => {
    setSelectedModelId(val);
    if (val === '__custom__') {
      setFriendlyName('');
    } else {
      const match = activeProvider.curatedModels.find((m) => m.id === val);
      if (match) setFriendlyName(match.name);
    }
  };

  const handleSaveAndActivate = (e: React.FormEvent) => {
    e.preventDefault();
    const finalModelId = isCustomModel ? customModelId.trim() : selectedModelId.trim();
    if (!finalModelId) return;

    if (providerKey === 'gemini' && geminiKey) setStoredGeminiApiKey(geminiKey);
    if (providerKey === 'openrouter' && openRouterKey) setOpenRouterApiKey(openRouterKey);
    if ((providerKey === 'nvidia' || providerKey === 'custom') && genericKey) setGenericEndpointApiKey(genericKey);
    if (providerKey !== 'gemini' && endpointUrl) setLocalEndpointUrl(endpointUrl);

    const isGem = providerKey === 'gemini';
    const saved = saveModelPreset({
      modelId: finalModelId,
      name: friendlyName.trim() || finalModelId,
      provider: isGem ? 'gemini' : 'openai-compatible',
      tier: isGem ? 'frontier' : 'local',
      endpointUrl: isGem ? undefined : endpointUrl.trim(),
    });

    window.dispatchEvent(new CustomEvent('litsift_switch_model', { detail: saved.modelId }));
    onFeedback(`Model "${saved.name}" saved and set active`);
  };

  return (
    <div className="space-y-6">
      {/* 1. Unified Configuration Form */}
      <form onSubmit={handleSaveAndActivate} className="p-4 rounded-lg bg-[#181818] border border-[#2b2b2b] space-y-4">
        <div className="text-xs font-semibold text-white uppercase tracking-wider font-mono">
          Configure Model
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Provider Dropdown */}
          <div className="space-y-1">
            <label className="text-[11px] text-[#888888] font-mono block">Provider:</label>
            <select
              value={providerKey}
              onChange={(e) => handleProviderChange(e.target.value as ProviderKey)}
              className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
            >
              {PROVIDERS.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Model Dropdown / Custom Toggle */}
          <div className="space-y-1">
            <label className="text-[11px] text-[#888888] font-mono block">Model:</label>
            <select
              value={selectedModelId}
              onChange={(e) => handleModelDropdownChange(e.target.value)}
              className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
            >
              {activeProvider.curatedModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))}
              <option value="__custom__">+ Enter Custom Model ID...</option>
            </select>
          </div>

          {/* Custom Model ID & Friendly Name Inputs */}
          {isCustomModel && (
            <>
              <div className="space-y-1">
                <label className="text-[11px] text-[#888888] font-mono block">Custom Model ID:</label>
                <input
                  type="text"
                  required
                  value={customModelId}
                  onChange={(e) => setCustomModelId(e.target.value)}
                  placeholder={providerKey === 'gemini' ? 'e.g. gemini-2.0-flash' : 'e.g. qwen2.5:14b'}
                  className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-white font-mono outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[#888888] font-mono block">Friendly Label (optional):</label>
                <input
                  type="text"
                  value={friendlyName}
                  onChange={(e) => setFriendlyName(e.target.value)}
                  placeholder="e.g. My Fast Model"
                  className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </>
          )}

          {/* Contextual Endpoint URL (non-gemini) */}
          {providerKey !== 'gemini' && (
            <div className="space-y-1">
              <label className="text-[11px] text-[#888888] font-mono block">Base URL:</label>
              <input
                type="text"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="http://localhost:11434/v1"
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}

          {/* Contextual API Key Inputs */}
          {providerKey === 'gemini' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono">
                <label className="text-[#888888]">Gemini API Key:</label>
                {!geminiKey && getEnvGeminiApiKey() && (
                  <span className="text-emerald-400">Detected in .env</span>
                )}
              </div>
              <input
                type="password"
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder={getEnvGeminiApiKey() ? '•••••••••••••••• (from .env)' : 'AIzaSy...'}
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}

          {providerKey === 'openrouter' && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono">
                <label className="text-[#888888]">OpenRouter API Key:</label>
                {!openRouterKey && getEnvOpenRouterApiKey() && (
                  <span className="text-emerald-400">Detected in .env</span>
                )}
              </div>
              <input
                type="password"
                value={openRouterKey}
                onChange={(e) => setOpenRouterKey(e.target.value)}
                placeholder={getEnvOpenRouterApiKey() ? '•••••••••••••••• (from .env)' : 'sk-or-v1-...'}
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}

          {(providerKey === 'nvidia' || providerKey === 'custom') && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono">
                <label className="text-[#888888]">API Key:</label>
                {providerKey === 'nvidia' && !genericKey && getEnvNvidiaApiKey() && (
                  <span className="text-emerald-400">Detected NVIDIA_API_KEY</span>
                )}
              </div>
              <input
                type="password"
                value={genericKey}
                onChange={(e) => setGenericKey(e.target.value)}
                placeholder={providerKey === 'nvidia' && getEnvNvidiaApiKey() ? '•••••••••••••••• (from .env)' : 'nvapi-... or custom key'}
                className="w-full bg-[#141414] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
              />
            </div>
          )}
        </div>

        <button
          type="submit"
          className="w-full py-2 px-3 rounded bg-[#238636] hover:bg-[#2ea043] text-white text-xs font-medium transition-colors cursor-pointer flex items-center justify-center space-x-1.5"
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save & Set Active Model</span>
        </button>
      </form>

      {/* 2. Agent Strategy & Token Economy */}
      <div className="p-4 rounded-lg bg-[#181818] border border-[#2b2b2b] space-y-3">
        <div className="flex items-center space-x-2 text-xs font-semibold text-white uppercase tracking-wider font-mono">
          <Layers className="w-3.5 h-3.5 text-[#58a6ff]" />
          <span>Agent Strategy & Context Economy</span>
        </div>

        {/* Dedicated PDF Extraction Sub-Agent Card */}
        <div className="p-3 rounded-md bg-[#141414] border border-[#282828] space-y-3">
          <div className="flex items-start justify-between space-x-4">
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <Cpu className="w-3.5 h-3.5 text-emerald-400" />
                <label
                  htmlFor="dedicated-extraction-toggle"
                  className="text-xs font-medium text-white cursor-pointer select-none"
                >
                  Dedicated PDF Extraction Sub-Agent Model
                </label>
              </div>
              <p className="text-[11.5px] text-[#888888] leading-relaxed">
                Offload heavy multimodal/tabular PDF extraction to a dedicated high-capacity model (e.g.{' '}
                <span className="text-[#cccccc] font-mono">gemini-3.5-flash-lite</span> or{' '}
                <span className="text-[#cccccc] font-mono">gemini-2.5-flash</span>) while your Main Agent runs on a
                local model (Nemotron, Ollama, LM Studio). Preserves cloud token quotas for extraction while keeping
                conversational turns fast, free, and private.
              </p>
            </div>

            <div className="flex items-center pt-0.5">
              <input
                id="dedicated-extraction-toggle"
                type="checkbox"
                checked={extractionConfig.enabled}
                onChange={(e) => handleToggleDedicatedExtraction(e.target.checked)}
                className="w-4 h-4 rounded bg-[#222222] border-[#444444] text-emerald-500 focus:ring-0 focus:ring-offset-0 cursor-pointer accent-emerald-500"
              />
            </div>
          </div>

          {extractionConfig.enabled && (
            <div className="pt-2 border-t border-[#222222] grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-[#888888] font-mono block">Sub-Agent Model:</label>
                <select
                  value={isExtractionCustom ? '__custom__' : extractionConfig.modelId}
                  onChange={(e) => {
                    if (e.target.value === '__custom__') {
                      setIsExtractionCustom(true);
                      const customVal = extractionCustomModel.trim() || 'gemini-3.5-flash-lite';
                      handleExtractionModelChange(customVal);
                    } else {
                      setIsExtractionCustom(false);
                      handleExtractionModelChange(e.target.value);
                    }
                  }}
                  className="w-full bg-[#1c1c1c] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-white outline-none cursor-pointer"
                >
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Max Free Tier: 500 RPD, 15 RPM)</option>
                  <option value="gemini-2.5-flash">Gemini 2.5 Flash (Balanced Reasoning & Vision)</option>
                  <option value="gemini-2.0-flash">Gemini 2.0 Flash (High Throughput 1M TPM)</option>
                  <option value="gemini-2.5-pro">Gemini 2.5 Pro (Deep Complex Reasoning)</option>
                  <option value="__custom__">+ Enter Custom Extraction Model ID...</option>
                </select>
              </div>

              {isExtractionCustom && (
                <div className="space-y-1">
                  <label className="text-[11px] text-[#888888] font-mono block">Custom Model ID:</label>
                  <input
                    type="text"
                    value={extractionCustomModel || extractionConfig.modelId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setExtractionCustomModel(val);
                      handleExtractionModelChange(val);
                    }}
                    placeholder="e.g. gemini-3.5-flash-lite, gpt-4o, etc."
                    className="w-full bg-[#1c1c1c] border border-[#333333] focus:border-[#58a6ff] rounded px-2.5 py-1.5 text-xs text-[#cccccc] font-mono outline-none"
                    autoFocus
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Meta-Tooling Toggle Card */}
        <div className="flex items-start justify-between p-3 rounded-md bg-[#141414] border border-[#282828] space-x-4">
          <div className="space-y-1">
            <label
              htmlFor="meta-tooling-toggle"
              className="text-xs font-medium text-white cursor-pointer select-none"
            >
              Enable Meta-Tooling for Local Models (Ollama, NIM, OpenRouter)
            </label>
            <p className="text-[11.5px] text-[#888888] leading-relaxed">
              Reduces initial prompt size from ~6.6k to ~420 tokens on simple and conversational turns by discovering
              and loading tool suites (<span className="text-[#cccccc] font-mono">workspace</span>,{' '}
              <span className="text-[#cccccc] font-mono">paper</span>,{' '}
              <span className="text-[#cccccc] font-mono">grid</span>,{' '}
              <span className="text-[#cccccc] font-mono">ui</span>) on-demand. Frontier models (Google Gemini) continue
              to use direct full-tool execution to optimize RPM and work per request.
            </p>
          </div>

          <div className="flex items-center pt-0.5">
            <input
              id="meta-tooling-toggle"
              type="checkbox"
              checked={metaToolingEnabled}
              onChange={(e) => handleToggleMetaTooling(e.target.checked)}
              className="w-4 h-4 rounded bg-[#222222] border-[#444444] text-[#58a6ff] focus:ring-0 focus:ring-offset-0 cursor-pointer accent-[#58a6ff]"
            />
          </div>
        </div>
      </div>

      {/* 3. Past Model History */}
      <ModelHistoryList onFeedback={onFeedback} />
    </div>
  );
};

export default UnifiedModelSettings;
