/**
 * Provider Dialect & Capability Registry.
 * Centralizes wire protocol differences (structured JSON modes, thinking parameters)
 * and maintains a session-level downgrade cache so rejected parameters never repeat.
 */

import type { ProviderDialect } from '../types/agent';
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

function getDowngradeCacheKey(endpointUrl: string, model: string): string {
  return `${endpointUrl.trim().replace(/\/+$/, '').toLowerCase()}::${model.trim().toLowerCase()}`;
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
 * Applies strictly dialect-driven thinking/reasoning effort parameters onto an OpenAI-compatible payload.
 */
export function applyThinkingEffortToOpenAiPayload(
  payload: Record<string, unknown>,
  dialect: ProviderDialect,
  effort: ThinkingEffort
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

  if (caps.thinkingParam === 'openai_reasoning_effort' && effort !== 'off') {
    const effortMap: Record<string, string> = { low: 'low', med: 'medium', high: 'high' };
    if (effortMap[effort]) {
      payload.reasoning_effort = effortMap[effort];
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
