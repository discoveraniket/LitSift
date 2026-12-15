/**
 * Unified Model & Provider Configuration Service.
 * Manages API keys, endpoint configurations, and custom model presets.
 */

import { AIModelOption, SavedModelPreset, QUICK_MODELS, ThinkingEffort } from '../types/chat';
import { ModelProviderType, ModelTier, ProviderDialect } from '../types/agent';

export const DEFAULT_LOCAL_ENDPOINT = 'http://localhost:11434/v1';

export const GEMINI_API_KEY_STORAGE_KEY = 'litsift_gemini_api_key';
export const LOCAL_ENDPOINT_STORAGE_KEY = 'litsift_local_endpoint_url';
export const OPENROUTER_API_KEY_STORAGE_KEY = 'litsift_openrouter_api_key';
export const GENERIC_ENDPOINT_API_KEY_STORAGE_KEY = 'litsift_generic_endpoint_api_key';
export const SAVED_MODEL_PRESETS_STORAGE_KEY = 'litsift_saved_model_presets_v2';
export const ACTIVE_CUSTOM_MODEL_ID_STORAGE_KEY = 'litsift_active_custom_model_id_v1';
export const DELETED_MODELS_STORAGE_KEY = 'litsift_deleted_model_ids_v1';
export const MODEL_LAST_USED_STORAGE_KEY = 'litsift_model_last_used_timestamps_v1';
export const META_TOOLING_STORAGE_KEY = 'litsift_meta_tooling_enabled';
export const THINKING_EFFORT_STORAGE_KEY = 'litsift_thinking_effort_v1';
export const DEDICATED_EXTRACTION_MODEL_ENABLED_KEY = 'litsift_dedicated_extraction_model_enabled_v1';
export const DEDICATED_EXTRACTION_MODEL_ID_KEY = 'litsift_dedicated_extraction_model_id_v1';
export const DEDICATED_EXTRACTION_PROVIDER_KEY = 'litsift_dedicated_extraction_provider_v1';
export const DEDICATED_EXTRACTION_ENDPOINT_KEY = 'litsift_dedicated_extraction_endpoint_v1';
export const DEDICATED_EXTRACTION_API_KEY_KEY = 'litsift_dedicated_extraction_api_key_v1';

export const MODEL_CONFIG_CHANGE_EVENT = 'litsift_model_config_changed';
export const SAVED_MODELS_CHANGE_EVENT = 'litsift_saved_models_changed';
export const THINKING_EFFORT_CHANGE_EVENT = 'litsift_thinking_effort_changed';

export const PRESET_ENDPOINTS = {
  local: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
} as const;

/* --- Credentials & Endpoints --- */
export function getEnvGeminiApiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY as string) || (import.meta.env.GEMINI_API_KEY as string) || '';
}

export function getStoredGeminiApiKey(): string {
  try { return localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() || ''; } catch { return ''; }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key.trim());
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

export const getGeminiApiKey = (): string => getStoredGeminiApiKey() || getEnvGeminiApiKey();

export function getLocalEndpointUrl(): string {
  try {
    const stored = localStorage.getItem(LOCAL_ENDPOINT_STORAGE_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {}
  return (import.meta.env.VITE_LOCAL_ENDPOINT_URL as string) || DEFAULT_LOCAL_ENDPOINT;
}

export function setLocalEndpointUrl(url: string): void {
  try {
    localStorage.setItem(LOCAL_ENDPOINT_STORAGE_KEY, url.trim());
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

export function getEnvOpenRouterApiKey(): string {
  return (import.meta.env.VITE_OPENROUTER_API_KEY as string) || (import.meta.env.OPENROUTER_API_KEY as string) || '';
}

export function getStoredOpenRouterApiKey(): string {
  try { return localStorage.getItem(OPENROUTER_API_KEY_STORAGE_KEY)?.trim() || ''; } catch { return ''; }
}

export function setOpenRouterApiKey(key: string): void {
  try {
    localStorage.setItem(OPENROUTER_API_KEY_STORAGE_KEY, key.trim());
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

export const getOpenRouterApiKey = (): string => getStoredOpenRouterApiKey() || getEnvOpenRouterApiKey();

export function getEnvNvidiaApiKey(): string {
  return (import.meta.env.VITE_NVIDIA_API_KEY as string) || (import.meta.env.NVIDIA_API_KEY as string) || '';
}

export function getEnvGenericEndpointApiKey(): string {
  return (
    (import.meta.env.VITE_GENERIC_ENDPOINT_API_KEY as string) ||
    (import.meta.env.GENERIC_ENDPOINT_API_KEY as string) ||
    getEnvNvidiaApiKey() ||
    ''
  );
}

export function getStoredGenericEndpointApiKey(): string {
  try { return localStorage.getItem(GENERIC_ENDPOINT_API_KEY_STORAGE_KEY)?.trim() || ''; } catch { return ''; }
}

export function setGenericEndpointApiKey(key: string): void {
  try {
    localStorage.setItem(GENERIC_ENDPOINT_API_KEY_STORAGE_KEY, key.trim());
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

export const getGenericEndpointApiKey = (): string => getStoredGenericEndpointApiKey() || getEnvGenericEndpointApiKey();

/* --- Dynamic Meta-Tooling Preferences --- */
export function getStoredMetaToolingEnabled(): boolean {
  try {
    const val = localStorage.getItem(META_TOOLING_STORAGE_KEY);
    if (val === null) return true; // Enabled by default for local/open-weight models
    return val === 'true';
  } catch {
    return true;
  }
}

export function setStoredMetaToolingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(META_TOOLING_STORAGE_KEY, String(enabled));
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

/* --- Model Thinking Effort Regulation --- */
export function getStoredThinkingEffort(): ThinkingEffort {
  try {
    const val = localStorage.getItem(THINKING_EFFORT_STORAGE_KEY) as ThinkingEffort;
    if (val === 'off' || val === 'low' || val === 'med' || val === 'high') {
      return val;
    }
    return 'med';
  } catch {
    return 'med';
  }
}

export function setStoredThinkingEffort(effort: ThinkingEffort): void {
  try {
    localStorage.setItem(THINKING_EFFORT_STORAGE_KEY, effort);
    window.dispatchEvent(new CustomEvent(THINKING_EFFORT_CHANGE_EVENT, { detail: effort }));
  } catch {}
}

/* --- Dedicated PDF Extraction Sub-Agent Configuration --- */

export interface DedicatedExtractionConfig {
  enabled: boolean;
  modelId: string;
  provider: ModelProviderType;
  providerDialect?: ProviderDialect;
  endpointUrl?: string;
  apiKey?: string;
}

export const DEFAULT_EXTRACTION_MODEL_ID = 'gemini-3.5-flash-lite';

export function getDedicatedExtractionModelConfig(): DedicatedExtractionConfig {
  try {
    const enabled = localStorage.getItem(DEDICATED_EXTRACTION_MODEL_ENABLED_KEY) === 'true';
    const modelId =
      localStorage.getItem(DEDICATED_EXTRACTION_MODEL_ID_KEY)?.trim() || DEFAULT_EXTRACTION_MODEL_ID;
    const provider =
      (localStorage.getItem(DEDICATED_EXTRACTION_PROVIDER_KEY)?.trim() as ModelProviderType) ||
      'gemini';
    const providerDialect =
      (localStorage.getItem('litsift_dedicated_extraction_dialect_v1')?.trim() as ProviderDialect) ||
      undefined;
    const endpointUrl =
      localStorage.getItem(DEDICATED_EXTRACTION_ENDPOINT_KEY)?.trim() || undefined;
    const apiKey =
      localStorage.getItem(DEDICATED_EXTRACTION_API_KEY_KEY)?.trim() || undefined;

    return {
      enabled,
      modelId,
      provider,
      providerDialect,
      endpointUrl,
      apiKey,
    };
  } catch {
    return {
      enabled: false,
      modelId: DEFAULT_EXTRACTION_MODEL_ID,
      provider: 'gemini',
    };
  }
}

export function setDedicatedExtractionModelConfig(config: Partial<DedicatedExtractionConfig>): void {
  try {
    if (config.enabled !== undefined) {
      localStorage.setItem(DEDICATED_EXTRACTION_MODEL_ENABLED_KEY, String(config.enabled));
    }
    if (config.modelId !== undefined) {
      localStorage.setItem(DEDICATED_EXTRACTION_MODEL_ID_KEY, config.modelId.trim());
    }
    if (config.provider !== undefined) {
      localStorage.setItem(DEDICATED_EXTRACTION_PROVIDER_KEY, config.provider);
    }
    if (config.providerDialect !== undefined) {
      localStorage.setItem('litsift_dedicated_extraction_dialect_v1', config.providerDialect);
    }
    if (config.endpointUrl !== undefined) {
      localStorage.setItem(DEDICATED_EXTRACTION_ENDPOINT_KEY, config.endpointUrl.trim());
    }
    if (config.apiKey !== undefined) {
      localStorage.setItem(DEDICATED_EXTRACTION_API_KEY_KEY, config.apiKey.trim());
    }
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

/* --- Model Usage & Deletion Tracking --- */

export function getDeletedModelIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DELETED_MODELS_STORAGE_KEY);
    if (raw) return new Set(JSON.parse(raw));
  } catch {}
  return new Set();
}

export function getModelLastUsedTimestamps(): Record<string, number> {
  try {
    const raw = localStorage.getItem(MODEL_LAST_USED_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function touchModelUsage(modelId: string): void {
  const timestamps = getModelLastUsedTimestamps();
  timestamps[modelId] = Date.now();
  try {
    localStorage.setItem(MODEL_LAST_USED_STORAGE_KEY, JSON.stringify(timestamps));
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
    window.dispatchEvent(new CustomEvent(SAVED_MODELS_CHANGE_EVENT));
  } catch {}
}

/* --- Model Presets & Catalog --- */

export function getSavedModelPresets(): SavedModelPreset[] {
  try {
    const raw = localStorage.getItem(SAVED_MODEL_PRESETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return [];
}

export function saveModelPreset(preset: {
  id?: string;
  name: string;
  modelId: string;
  provider: ModelProviderType;
  providerDialect?: ProviderDialect;
  tier: ModelTier;
  endpointUrl?: string;
  apiKey?: string;
  description?: string;
}): SavedModelPreset {
  const existing = getSavedModelPresets();
  const id = preset.id || `preset-${Date.now()}`;
  const newPreset: SavedModelPreset = {
    id,
    name: preset.name.trim() || preset.modelId.trim(),
    modelId: preset.modelId.trim(),
    provider: preset.provider,
    providerDialect: preset.providerDialect,
    tier: preset.tier,
    endpointUrl: preset.provider === 'openai-compatible' ? preset.endpointUrl?.trim() || getLocalEndpointUrl() : undefined,
    apiKey: preset.apiKey?.trim(),
    description: preset.description?.trim() || `Custom ${preset.provider} model: ${preset.modelId}`,
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
  };

  const filtered = existing.filter((p) => p.id !== id && p.modelId !== newPreset.modelId);
  const updated = [...filtered, newPreset];

  // Remove from deleted list if re-added
  const deleted = getDeletedModelIds();
  if (deleted.has(newPreset.modelId)) {
    deleted.delete(newPreset.modelId);
    try { localStorage.setItem(DELETED_MODELS_STORAGE_KEY, JSON.stringify(Array.from(deleted))); } catch {}
  }

  touchModelUsage(newPreset.modelId);

  try {
    localStorage.setItem(SAVED_MODEL_PRESETS_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(SAVED_MODELS_CHANGE_EVENT, { detail: updated }));
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}

  return newPreset;
}

export function deleteModel(modelId: string): void {
  // Remove from saved custom presets
  const existing = getSavedModelPresets();
  const updated = existing.filter((p) => p.modelId !== modelId && p.id !== modelId);

  // Add to deleted set so built-in models can also be deleted
  const deleted = getDeletedModelIds();
  deleted.add(modelId);

  try {
    localStorage.setItem(SAVED_MODEL_PRESETS_STORAGE_KEY, JSON.stringify(updated));
    localStorage.setItem(DELETED_MODELS_STORAGE_KEY, JSON.stringify(Array.from(deleted)));
    window.dispatchEvent(new CustomEvent(SAVED_MODELS_CHANGE_EVENT, { detail: updated }));
    window.dispatchEvent(new CustomEvent(MODEL_CONFIG_CHANGE_EVENT));
  } catch {}
}

export function deleteModelPreset(id: string): void {
  deleteModel(id);
}

export function getAllAvailableModels(): AIModelOption[] {
  const deleted = getDeletedModelIds();
  const timestamps = getModelLastUsedTimestamps();
  const customPresets = getSavedModelPresets();

  const customOptions: AIModelOption[] = customPresets.map((preset) => ({
    id: preset.modelId,
    name: preset.name,
    tier: preset.tier,
    provider: preset.provider,
    providerDialect: preset.providerDialect,
    endpointUrl: preset.endpointUrl,
    description: preset.description,
    lastUsedAt: timestamps[preset.modelId] || preset.lastUsedAt || preset.createdAt,
  }));

  const combined = [...QUICK_MODELS];
  for (const c of customOptions) {
    const idx = combined.findIndex((m) => m.id === c.id);
    if (idx >= 0) {
      combined[idx] = c;
    } else {
      combined.push(c);
    }
  }

  // Filter out deleted models and attach timestamps
  const available = combined
    .filter((m) => !deleted.has(m.id))
    .map((m) => ({
      ...m,
      lastUsedAt: timestamps[m.id] ?? m.lastUsedAt ?? 0,
    }));

  // Sort by lastUsedAt descending: most recently used model is always first at the top
  return available.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
}
