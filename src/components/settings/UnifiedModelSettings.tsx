import React, { useState } from 'react';
import { Check } from 'lucide-react';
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

      {/* 2. Past Model History */}
      <ModelHistoryList onFeedback={onFeedback} />
    </div>
  );
};

export default UnifiedModelSettings;
