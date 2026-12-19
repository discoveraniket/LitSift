/**
 * Unified Model & Provider Configuration Service.
 * Canonical registry for presets (keyed by presetId), dialect-isolated credentials,
 * active preset selection, dedicated extraction routing, and ResolvedModelTarget resolution.
 */

import {
  type AIModelOption,
  DEFAULT_MODEL_PRESET_ID,
  QUICK_MODELS,
  type SavedModelPreset,
  type ThinkingEffort,
} from '../types/chat';
import type {
  ModelProviderType,
  ModelTier,
  ProviderDialect,
  ReasoningCapability,
  ResolvedModelTarget,
} from '../types/agent';
import { savePortableSection } from './workspaceStateService';

export const GEMINI_API_KEY_STORAGE_KEY = 'litsift_gemini_api_key';
export const OPENROUTER_API_KEY_STORAGE_KEY = 'litsift_openrouter_api_key';
export const NVIDIA_API_KEY_STORAGE_KEY = 'litsift_nvidia_api_key';
export const CUSTOM_API_KEY_STORAGE_KEY = 'litsift_custom_api_key';

export const SAVED_MODEL_PRESETS_STORAGE_KEY = 'litsift_saved_model_presets_v3';
export const ACTIVE_PRESET_ID_STORAGE_KEY = 'litsift_active_preset_id_v2';
export const DELETED_MODELS_STORAGE_KEY = 'litsift_deleted_model_ids_v1';
export const MODEL_LAST_USED_STORAGE_KEY =
  'litsift_model_last_used_timestamps_v1';
export const META_TOOLING_STORAGE_KEY = 'litsift_meta_tooling_enabled';
export const THINKING_EFFORT_STORAGE_KEY = 'litsift_thinking_effort_v1';
export const DEDICATED_EXTRACTION_CONFIG_KEY =
  'litsift_dedicated_extraction_v2';

export const MODEL_CONFIG_CHANGE_EVENT = 'litsift_model_config_changed';
export const SAVED_MODELS_CHANGE_EVENT = 'litsift_saved_models_changed';
export const ACTIVE_MODEL_CHANGE_EVENT = 'litsift_active_model_changed';
export const THINKING_EFFORT_CHANGE_EVENT = 'litsift_thinking_effort_changed';

export const PRESET_ENDPOINTS = {
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  custom: 'http://localhost:8000/v1',
} as const;

function emitWindowEvent(eventName: string, detail?: unknown): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(eventName, detail !== undefined ? { detail } : undefined),
    );
  }
}

function persistPortableModelSettings(): void {
  try {
    const presets = getSavedModelPresets().map(
      ({ apiKey: _secret, ...preset }) => preset,
    );
    const settings = {
      savedModelPresets: presets,
      activePresetId: getActivePresetId(),
      metaToolingEnabled: String(getStoredMetaToolingEnabled()),
      thinkingEffort: getStoredThinkingEffort(),
      dedicatedExtraction: getDedicatedExtractionModelConfig(),
      deletedModelIds: Array.from(getDeletedModelIds()),
      modelLastUsed: getModelLastUsedTimestamps(),
    };
    void savePortableSection('settings', settings).catch((error: unknown) =>
      console.warn('Failed to persist portable model settings:', error),
    );
  } catch (error) {
    console.warn('Could not prepare portable model settings:', error);
  }
}

/* --- Dialect-Isolated Credentials --- */

export function getEnvGeminiApiKey(): string {
  return (
    (import.meta.env.VITE_GEMINI_API_KEY as string) ||
    (import.meta.env.GEMINI_API_KEY as string) ||
    ''
  );
}

export function getStoredGeminiApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    localStorage.setItem(GEMINI_API_KEY_STORAGE_KEY, key.trim());
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

export const getGeminiApiKey = (): string =>
  getStoredGeminiApiKey() || getEnvGeminiApiKey();

export function getEnvOpenRouterApiKey(): string {
  return (
    (import.meta.env.VITE_OPENROUTER_API_KEY as string) ||
    (import.meta.env.OPENROUTER_API_KEY as string) ||
    ''
  );
}

export function getStoredOpenRouterApiKey(): string {
  try {
    return localStorage.getItem(OPENROUTER_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setOpenRouterApiKey(key: string): void {
  try {
    localStorage.setItem(OPENROUTER_API_KEY_STORAGE_KEY, key.trim());
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

export const getOpenRouterApiKey = (): string =>
  getStoredOpenRouterApiKey() || getEnvOpenRouterApiKey();

export function getEnvNvidiaApiKey(): string {
  return (
    (import.meta.env.VITE_NVIDIA_API_KEY as string) ||
    (import.meta.env.NVIDIA_API_KEY as string) ||
    ''
  );
}

export function getStoredNvidiaApiKey(): string {
  try {
    return localStorage.getItem(NVIDIA_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setNvidiaApiKey(key: string): void {
  try {
    localStorage.setItem(NVIDIA_API_KEY_STORAGE_KEY, key.trim());
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

export const getNvidiaApiKey = (): string =>
  getStoredNvidiaApiKey() || getEnvNvidiaApiKey();

export function getEnvCustomApiKey(): string {
  return (
    (import.meta.env.VITE_GENERIC_ENDPOINT_API_KEY as string) ||
    (import.meta.env.GENERIC_ENDPOINT_API_KEY as string) ||
    ''
  );
}

export function getStoredCustomApiKey(): string {
  try {
    return localStorage.getItem(CUSTOM_API_KEY_STORAGE_KEY)?.trim() || '';
  } catch {
    return '';
  }
}

export function setCustomApiKey(key: string): void {
  try {
    localStorage.setItem(CUSTOM_API_KEY_STORAGE_KEY, key.trim());
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

export const getCustomApiKey = (): string =>
  getStoredCustomApiKey() || getEnvCustomApiKey();

export function resolveApiKeyForDialect(
  dialect: ProviderDialect,
  presetApiKey?: string,
): string {
  if (presetApiKey?.trim()) {
    return presetApiKey.trim();
  }
  switch (dialect) {
    case 'gemini':
      return getGeminiApiKey();
    case 'nvidia':
      return getNvidiaApiKey();
    case 'openrouter':
      return getOpenRouterApiKey();
    case 'custom':
      return getCustomApiKey();
    case 'ollama':
    case 'lmstudio':
      return '';
  }
}

/* --- Dynamic Meta-Tooling Preferences --- */

export function getStoredMetaToolingEnabled(): boolean {
  try {
    const val = localStorage.getItem(META_TOOLING_STORAGE_KEY);
    if (val === null) return true;
    return val === 'true';
  } catch {
    return true;
  }
}

export function setStoredMetaToolingEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(META_TOOLING_STORAGE_KEY, String(enabled));
    persistPortableModelSettings();
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

/* --- Model Thinking Effort Regulation --- */

export function getStoredThinkingEffort(): ThinkingEffort {
  try {
    const val = localStorage.getItem(
      THINKING_EFFORT_STORAGE_KEY,
    ) as ThinkingEffort;
    if (
      val === 'off' ||
      val === 'low' ||
      val === 'med' ||
      val === 'high' ||
      val === 'none' ||
      val === 'minimal' ||
      val === 'medium' ||
      val === 'xhigh'
    ) {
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
    persistPortableModelSettings();
    emitWindowEvent(THINKING_EFFORT_CHANGE_EVENT, effort);
  } catch {}
}

/* --- Active Main Agent Preset Selection --- */

export function getActivePresetId(): string {
  try {
    const stored = localStorage.getItem(ACTIVE_PRESET_ID_STORAGE_KEY)?.trim();
    if (stored) return stored;
  } catch {}
  return DEFAULT_MODEL_PRESET_ID;
}

export function setActivePresetId(presetId: string): void {
  const trimmed = presetId.trim();
  if (!trimmed) return;
  try {
    localStorage.setItem(ACTIVE_PRESET_ID_STORAGE_KEY, trimmed);
    touchModelUsage(trimmed);
    persistPortableModelSettings();
    emitWindowEvent(ACTIVE_MODEL_CHANGE_EVENT, trimmed);
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

/* --- Dedicated Extraction Sub-Agent Reference --- */

export interface DedicatedExtractionConfig {
  enabled: boolean;
  presetId: string;
}

export function getDedicatedExtractionModelConfig(): DedicatedExtractionConfig {
  try {
    const raw = localStorage.getItem(DEDICATED_EXTRACTION_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DedicatedExtractionConfig>;
      return {
        enabled: Boolean(parsed.enabled),
        presetId:
          typeof parsed.presetId === 'string' && parsed.presetId.trim()
            ? parsed.presetId.trim()
            : DEFAULT_MODEL_PRESET_ID,
      };
    }
  } catch {}
  return {
    enabled: false,
    presetId: DEFAULT_MODEL_PRESET_ID,
  };
}

export function setDedicatedExtractionModelConfig(
  config: Partial<DedicatedExtractionConfig>,
): void {
  const current = getDedicatedExtractionModelConfig();
  const next: DedicatedExtractionConfig = {
    enabled: config.enabled ?? current.enabled,
    presetId: config.presetId?.trim() || current.presetId,
  };
  try {
    localStorage.setItem(DEDICATED_EXTRACTION_CONFIG_KEY, JSON.stringify(next));
    persistPortableModelSettings();
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

/* --- Model Usage & Deletion Tracking (keyed by presetId) --- */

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

export function touchModelUsage(presetId: string): void {
  const timestamps = getModelLastUsedTimestamps();
  timestamps[presetId] = Date.now();
  try {
    localStorage.setItem(
      MODEL_LAST_USED_STORAGE_KEY,
      JSON.stringify(timestamps),
    );
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
    emitWindowEvent(SAVED_MODELS_CHANGE_EVENT);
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
  providerDialect: ProviderDialect;
  tier: ModelTier;
  endpointUrl?: string;
  apiKey?: string;
  description?: string;
  contextWindow?: number;
  reasoningCapability?: ReasoningCapability;
}): SavedModelPreset {
  const trimmedEndpoint = preset.endpointUrl?.trim();
  if (preset.provider === 'openai-compatible' && !trimmedEndpoint) {
    throw new Error(
      `Endpoint URL is required for ${preset.providerDialect} preset "${preset.name || preset.modelId}".`,
    );
  }

  const existing = getSavedModelPresets();
  const id =
    preset.id ||
    `preset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const existingEntry = existing.find((p) => p.id === id);

  const newPreset: SavedModelPreset = {
    id,
    name: preset.name.trim() || preset.modelId.trim(),
    modelId: preset.modelId.trim(),
    provider: preset.provider,
    providerDialect: preset.providerDialect,
    tier: preset.tier,
    endpointUrl:
      preset.provider === 'openai-compatible' ? trimmedEndpoint : undefined,
    apiKey: preset.apiKey?.trim() || undefined,
    description:
      preset.description?.trim() ||
      `${preset.providerDialect} model: ${preset.modelId}`,
    contextWindow: preset.contextWindow ?? existingEntry?.contextWindow,
    reasoningCapability:
      preset.reasoningCapability ?? existingEntry?.reasoningCapability,
    createdAt: existingEntry?.createdAt ?? Date.now(),
    lastUsedAt: Date.now(),
  };

  const updated = [...existing.filter((p) => p.id !== id), newPreset];

  const deleted = getDeletedModelIds();
  if (deleted.has(newPreset.id)) {
    deleted.delete(newPreset.id);
    try {
      localStorage.setItem(
        DELETED_MODELS_STORAGE_KEY,
        JSON.stringify(Array.from(deleted)),
      );
    } catch {}
  }

  touchModelUsage(newPreset.id);

  try {
    localStorage.setItem(
      SAVED_MODEL_PRESETS_STORAGE_KEY,
      JSON.stringify(updated),
    );
    persistPortableModelSettings();
    emitWindowEvent(SAVED_MODELS_CHANGE_EVENT, updated);
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}

  return newPreset;
}

export function deleteModel(presetId: string): void {
  const existing = getSavedModelPresets();
  const updated = existing.filter((p) => p.id !== presetId);

  const deleted = getDeletedModelIds();
  deleted.add(presetId);

  try {
    localStorage.setItem(
      SAVED_MODEL_PRESETS_STORAGE_KEY,
      JSON.stringify(updated),
    );
    localStorage.setItem(
      DELETED_MODELS_STORAGE_KEY,
      JSON.stringify(Array.from(deleted)),
    );
    persistPortableModelSettings();

    // Keep dedicated extraction valid if its preset was deleted
    const dedicated = getDedicatedExtractionModelConfig();
    if (dedicated.presetId === presetId) {
      setDedicatedExtractionModelConfig({
        enabled: false,
        presetId: DEFAULT_MODEL_PRESET_ID,
      });
    }

    // Re-home active preset if the deleted one was active
    if (getActivePresetId() === presetId) {
      const remaining = getAllAvailableModels();
      setActivePresetId(remaining[0]?.id || DEFAULT_MODEL_PRESET_ID);
    }

    emitWindowEvent(SAVED_MODELS_CHANGE_EVENT, updated);
    emitWindowEvent(MODEL_CONFIG_CHANGE_EVENT);
  } catch {}
}

export function getAllAvailableModels(): AIModelOption[] {
  const deleted = getDeletedModelIds();
  const timestamps = getModelLastUsedTimestamps();
  const customPresets = getSavedModelPresets();

  const customOptions: AIModelOption[] = customPresets.map((preset) => ({
    id: preset.id,
    modelId: preset.modelId,
    name: preset.name,
    tier: preset.tier,
    provider: preset.provider,
    providerDialect: preset.providerDialect,
    endpointUrl: preset.endpointUrl,
    apiKey: preset.apiKey,
    description: preset.description,
    contextWindow: preset.contextWindow,
    reasoningCapability: preset.reasoningCapability,
    lastUsedAt: timestamps[preset.id] || preset.lastUsedAt || preset.createdAt,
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

  return combined
    .filter((m) => !deleted.has(m.id))
    .map((m) => ({
      ...m,
      lastUsedAt: timestamps[m.id] ?? m.lastUsedAt ?? 0,
    }))
    .sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
}

/* --- Single Canonical Target Resolution --- */

export function resolveModelTargetByPresetId(
  presetId: string,
): ResolvedModelTarget {
  const option = getAllAvailableModels().find((m) => m.id === presetId);
  if (!option) {
    throw new Error(
      `Model preset "${presetId}" was not found. Please select or configure a model in Settings.`,
    );
  }

  const endpointUrl =
    option.provider === 'openai-compatible'
      ? option.endpointUrl?.trim()
      : undefined;
  if (option.provider === 'openai-compatible' && !endpointUrl) {
    throw new Error(
      `Model "${option.name}" (${option.providerDialect}) has no endpointUrl configured.`,
    );
  }

  const apiKey =
    resolveApiKeyForDialect(option.providerDialect, option.apiKey) || undefined;

  return {
    presetId: option.id,
    name: option.name,
    modelId: option.modelId,
    provider: option.provider,
    dialect: option.providerDialect,
    tier: option.tier,
    contextWindow:
      option.contextWindow ?? (option.tier === 'frontier' ? 1_000_000 : 32_768),
    endpointUrl,
    apiKey,
    reasoningCapability: option.reasoningCapability,
  };
}

export function getActiveModelTarget(): ResolvedModelTarget {
  const activeId = getActivePresetId();
  const available = getAllAvailableModels();
  const validId = available.some((m) => m.id === activeId)
    ? activeId
    : available[0]?.id || DEFAULT_MODEL_PRESET_ID;

  if (validId !== activeId) {
    setActivePresetId(validId);
  }
  return resolveModelTargetByPresetId(validId);
}

export function resolveExtractionTarget(fallbackTarget?: ResolvedModelTarget): {
  target: ResolvedModelTarget;
  isDedicated: boolean;
} {
  const dedicated = getDedicatedExtractionModelConfig();
  if (dedicated.enabled && dedicated.presetId) {
    return {
      target: resolveModelTargetByPresetId(dedicated.presetId),
      isDedicated: true,
    };
  }
  return {
    target: fallbackTarget ?? getActiveModelTarget(),
    isDedicated: false,
  };
}
