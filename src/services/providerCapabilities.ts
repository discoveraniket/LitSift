/**
 * Provider Dialect & Capability Registry.
 * Centralizes wire protocol differences (structured JSON modes, thinking parameters)
 * and maintains a session-level downgrade cache so rejected parameters never repeat.
 */

import type { ProviderDialect, ReasoningCapability } from '../types/agent';
import type { ThinkingEffort } from '../types/chat';

export type StructuredOutputMode = 'json_object' | 'json_schema' | 'none';
export type ThinkingParamMode = 'nvidia_template_kwargs' | 'openai_reasoning_effort' | 'none';

export interface ProviderCapabilities {
  dialect: ProviderDialect;
  badgeLabel: string;
  structuredOutput: StructuredOutputMode;
  thinkingParam: ThinkingParamMode;
  allowJsonWithThinking: boolean;
}

export const PROVIDER_CAPABILITIES: Record<ProviderDialect, ProviderCapabilities> = {
  gemini: {
    dialect: 'gemini',
    badgeLabel: 'Gemini',
    structuredOutput: 'json_object',
    thinkingParam: 'none',
    allowJsonWithThinking: true,
  },
  lmstudio: {
    dialect: 'lmstudio',
    badgeLabel: 'LM Studio',
    structuredOutput: 'json_schema',
    thinkingParam: 'openai_reasoning_effort',
    allowJsonWithThinking: true,
  },
  ollama: {
    dialect: 'ollama',
    badgeLabel: 'Ollama',
    structuredOutput: 'json_object',
    thinkingParam: 'openai_reasoning_effort',
    allowJsonWithThinking: true,
  },
  nvidia: {
    dialect: 'nvidia',
    badgeLabel: 'NIM',
    structuredOutput: 'json_object',
    thinkingParam: 'nvidia_template_kwargs',
    allowJsonWithThinking: true,
  },
  openrouter: {
    dialect: 'openrouter',
    badgeLabel: 'OpenRouter',
    structuredOutput: 'json_object',
    thinkingParam: 'openai_reasoning_effort',
    allowJsonWithThinking: true,
  },
  custom: {
    dialect: 'custom',
    badgeLabel: 'Custom',
    structuredOutput: 'json_object',
    thinkingParam: 'openai_reasoning_effort',
    allowJsonWithThinking: true,
  },
};

const downgradedJsonEndpoints = new Set<string>();
const discoveredReasoningCache = new Map<string, ReasoningCapability>();

function getDowngradeCacheKey(endpointUrl: string, model: string): string {
  return `${endpointUrl.trim().replace(/\/+$/, '').toLowerCase()}::${model.trim().toLowerCase()}`;
}

export function getDefaultReasoningCapability(dialect: ProviderDialect): ReasoningCapability {
  switch (dialect) {
    case 'gemini':
      return { mode: 'level', allowedOptions: ['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'] };
    case 'nvidia':
      return { mode: 'budget', allowedOptions: ['off', 'low', 'med', 'high'] };
    case 'lmstudio':
    case 'ollama':
    case 'openrouter':
    case 'custom':
    default:
      return { mode: 'none' };
  }
}

export function parseLmStudioReasoningCapability(rawReasoning: unknown): ReasoningCapability {
  if (!rawReasoning || typeof rawReasoning !== 'object') {
    return { mode: 'none' };
  }
  const obj = rawReasoning as { allowed_options?: unknown; default?: unknown };
  if (!Array.isArray(obj.allowed_options) || obj.allowed_options.length === 0) {
    return { mode: 'none' };
  }
  const allowedOptions = obj.allowed_options
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim().toLowerCase());

  if (allowedOptions.length === 0) {
    return { mode: 'none' };
  }

  const defaultOption = typeof obj.default === 'string' ? obj.default.trim().toLowerCase() : undefined;
  const isBinaryToggle = allowedOptions.every((opt) => opt === 'off' || opt === 'on');

  return {
    mode: isBinaryToggle ? 'toggle' : 'effort',
    allowedOptions,
    defaultOption,
  };
}

export interface DiscoveredLmStudioModel {
  id: string;
  reasoningCapability: ReasoningCapability;
  contextWindow?: number;
}

function getLmStudioBaseHost(endpointUrl: string): string {
  return endpointUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

/**
 * Queries LM Studio's native `/api/v1/models` endpoint to discover per-model
 * reasoning capabilities (`allowed_options`) and context window.
 */
export async function fetchLmStudioModelsWithCapabilities(
  endpointUrl: string,
  signal?: AbortSignal
): Promise<DiscoveredLmStudioModel[] | null> {
  const baseHost = getLmStudioBaseHost(endpointUrl);
  if (!baseHost) return null;

  try {
    const res = await fetch(`${baseHost}/api/v1/models`, { method: 'GET', signal });
    if (!res.ok) return null;
    const json = await res.json();
    const rawList = Array.isArray(json?.models) ? json.models : Array.isArray(json?.data) ? json.data : [];
    const results: DiscoveredLmStudioModel[] = [];

    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      const id = typeof m.key === 'string' ? m.key : typeof m.id === 'string' ? m.id : '';
      if (!id) continue;

      const capsObj = m.capabilities as Record<string, unknown> | undefined;
      const reasoningCapability = parseLmStudioReasoningCapability(capsObj?.reasoning);
      const contextWindow = typeof m.max_context_length === 'number' ? m.max_context_length : undefined;

      discoveredReasoningCache.set(getDowngradeCacheKey(endpointUrl, id), reasoningCapability);
      results.push({ id, reasoningCapability, contextWindow });
    }
    return results;
  } catch {
    return null;
  }
}

export async function resolveLmStudioReasoningCapability(
  endpointUrl: string,
  model: string,
  presetCapability?: ReasoningCapability
): Promise<ReasoningCapability> {
  if (presetCapability) {
    return presetCapability;
  }
  const cacheKey = getDowngradeCacheKey(endpointUrl, model);
  const cached = discoveredReasoningCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1000);
  try {
    await fetchLmStudioModelsWithCapabilities(endpointUrl, controller.signal);
  } finally {
    clearTimeout(timeout);
  }

  return discoveredReasoningCache.get(cacheKey) ?? { mode: 'none' };
}

export function recordStructuredOutputDowngrade(endpointUrl: string, model: string): void {
  downgradedJsonEndpoints.add(getDowngradeCacheKey(endpointUrl, model));
}

export function isStructuredOutputDowngraded(endpointUrl: string, model: string): boolean {
  return downgradedJsonEndpoints.has(getDowngradeCacheKey(endpointUrl, model));
}

export function clearStructuredOutputDowngrades(): void {
  downgradedJsonEndpoints.clear();
}

/**
 * Applies strictly dialect- and model-capability-driven thinking/reasoning effort
 * parameters onto an OpenAI-compatible payload.
 * - `nvidia`: `chat_template_kwargs.enable_thinking` + `reasoning_budget`
 * - `lmstudio`: `reasoning_effort` strictly within discovered `allowedOptions`
 * - Other dialects (`ollama`, `openrouter`, `custom`): omitted so the server uses its default.
 */
export function applyThinkingEffortToOpenAiPayload(
  payload: Record<string, unknown>,
  dialect: ProviderDialect,
  effort: ThinkingEffort,
  reasoningCapability?: ReasoningCapability
): void {
  const caps = PROVIDER_CAPABILITIES[dialect];

  if (caps.thinkingParam === 'nvidia_template_kwargs') {
    if (effort === 'off') {
      payload.chat_template_kwargs = { enable_thinking: false };
    } else {
      const budgetMap: Record<string, number> = { low: 1024, med: 2048, high: 8192 };
      payload.chat_template_kwargs = { enable_thinking: true };
      payload.reasoning_budget = budgetMap[effort] || 2048;
    }
    return;
  }

  if (dialect !== 'lmstudio' || !reasoningCapability || reasoningCapability.mode === 'none') {
    return;
  }

  const allowed = reasoningCapability.allowedOptions ?? [];
  if (allowed.length === 0) return;

  if (reasoningCapability.mode === 'toggle') {
    if (effort === 'off') {
      if (allowed.includes('off')) {
        payload.reasoning_effort = 'off';
      }
    } else if (allowed.includes('on')) {
      payload.reasoning_effort = 'on';
    }
    return;
  }

  if (reasoningCapability.mode === 'effort') {
    if (effort === 'off') {
      if (allowed.includes('off')) {
        payload.reasoning_effort = 'off';
      } else if (allowed.includes('none')) {
        payload.reasoning_effort = 'none';
      }
      return;
    }
    const effortMap: Record<string, string> = { low: 'low', med: 'medium', high: 'high' };
    const mapped = effortMap[effort];
    if (mapped && allowed.includes(mapped)) {
      payload.reasoning_effort = mapped;
    }
  }
}

export type OpenAiResponseFormatPayload =
  | { type: 'json_object' }
  | {
      type: 'json_schema';
      json_schema: {
        name: string;
        strict: boolean;
        schema: Record<string, unknown>;
      };
    };

const DEFAULT_EXTRACTION_JSON_SCHEMA: Record<string, unknown> = {
  type: 'object',
  properties: {
    _paperMeta: { type: 'object' },
    _paperMetaEvidence: { type: 'object' },
    rows: { type: 'array' },
  },
  required: ['rows'],
  additionalProperties: true,
};

/**
 * Resolves the wire `response_format` payload for structured JSON requests,
 * respecting dialect capabilities (`json_schema` for LM Studio), thinking rules,
 * and the runtime downgrade cache.
 */
export function resolveStructuredOutputPayload(options: {
  dialect: ProviderDialect;
  endpointUrl: string;
  model: string;
  effort: ThinkingEffort;
  requestedFormat?: OpenAiResponseFormatPayload;
}): OpenAiResponseFormatPayload | undefined {
  const { dialect, endpointUrl, model, effort, requestedFormat } = options;
  if (!requestedFormat) return undefined;

  if (isStructuredOutputDowngraded(endpointUrl, model)) {
    return undefined;
  }

  const caps = PROVIDER_CAPABILITIES[dialect];
  if (caps.structuredOutput === 'none') {
    return undefined;
  }
  if (!caps.allowJsonWithThinking && effort !== 'off') {
    return undefined;
  }

  if (caps.structuredOutput === 'json_schema') {
    return requestedFormat.type === 'json_schema'
      ? requestedFormat
      : {
          type: 'json_schema',
          json_schema: {
            name: 'extraction_output',
            strict: false,
            schema: DEFAULT_EXTRACTION_JSON_SCHEMA,
          },
        };
  }

  return requestedFormat;
}
