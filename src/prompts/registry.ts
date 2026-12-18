/**
 * Prompt Registry for litsift.
 * Central registry of all prompt templates with metadata for versioning,
 * documentation generation, and tooling support.
 */

import type { PromptRegistry, PromptRegistryEntry } from './types';
import {
  buildLocalIterativeSystemPrompt,
  LOCAL_ITERATIVE_BASELINE_PROMPT,
} from './system/localIterative';
import {
  buildFrontierDenseSystemPrompt,
  FRONTIER_DENSE_BASELINE_PROMPT,
} from './system/frontierDense';
import { DEFAULT_GEMINI_SYSTEM_PROMPT } from './system/defaultGemini';
import { buildStructuredExtractionPrompt } from './extraction/structuredExtraction';
import type { ToolDefinition } from '../types/agent';
import type { ExtractionSchemaContract } from '../types/agent';
import type { ExtractionDocumentSource } from '../agent/adapters/documentIngestionAdapter';

// Type-safe parameter types for each prompt (matching function signatures)
type LocalIterativeParams = { tools: ToolDefinition[] };
type FrontierDenseParams = { tools: ToolDefinition[] };
type DefaultGeminiParams = Record<string, never>;
type StructuredExtractionParams = {
  contract: ExtractionSchemaContract;
  documentSource: ExtractionDocumentSource;
  paperDoi?: string;
  priorErrors?: string[];
};

/**
 * Central prompt registry with full metadata.
 * Keys follow the pattern: '<domain>.<category>.<name>'
 */
export const promptRegistry: PromptRegistry = {
  'agent.system.localIterative': {
    id: 'agent.system.localIterative',
    version: '1.0.0',
    description:
      'Local model strategy system prompt with meta-tooling support for on-demand tool loading',
    template: buildLocalIterativeSystemPrompt,
    paramNames: ['tools'] as const,
    tags: ['agent', 'system', 'local', 'meta-tooling'] as const,
  } as PromptRegistryEntry<LocalIterativeParams>,

  'agent.system.frontierDense': {
    id: 'agent.system.frontierDense',
    version: '1.0.0',
    description:
      'Frontier model strategy system prompt optimized for large context windows and batch execution',
    template: buildFrontierDenseSystemPrompt,
    paramNames: ['tools'] as const,
    tags: ['agent', 'system', 'frontier', 'batch'] as const,
  } as PromptRegistryEntry<FrontierDenseParams>,

  'service.gemini.default': {
    id: 'service.gemini.default',
    version: '1.0.0',
    description:
      'Neutral baseline system prompt for Gemini when no custom instruction is provided',
    template: () => DEFAULT_GEMINI_SYSTEM_PROMPT,
    paramNames: [] as const,
    tags: ['service', 'gemini', 'baseline'] as const,
  } as PromptRegistryEntry<DefaultGeminiParams>,

  'extraction.structured': {
    id: 'extraction.structured',
    version: '1.0.0',
    description:
      'Schema-driven multi-row structured data extraction from research papers with evidence citations',
    template: buildStructuredExtractionPrompt,
    paramNames: [
      'contract',
      'documentSource',
      'paperDoi?',
      'priorErrors?',
    ] as const,
    tags: ['extraction', 'structured', 'schema-driven', 'evidence'] as const,
  } as PromptRegistryEntry<StructuredExtractionParams>,
};

/**
 * Baseline prompts (used as defaults in strategies)
 * These are pre-computed with minimal tool sets for immediate use.
 */
export const baselinePrompts = {
  localIterative: LOCAL_ITERATIVE_BASELINE_PROMPT,
  frontierDense: FRONTIER_DENSE_BASELINE_PROMPT,
} as const;

/**
 * Get a prompt template by registry key with type-safe parameters.
 */
export function getPrompt<K extends keyof typeof promptRegistry>(
  key: K,
): (typeof promptRegistry)[K]['template'] {
  return promptRegistry[key].template;
}

/**
 * Get prompt metadata by registry key.
 */
export function getPromptMetadata<K extends keyof typeof promptRegistry>(
  key: K,
): (typeof promptRegistry)[K] {
  return promptRegistry[key];
}

/**
 * List all prompt IDs in the registry.
 */
export function listPromptIds(): string[] {
  return Object.keys(promptRegistry);
}

/**
 * List prompts filtered by tags.
 */
export function listPromptsByTag(tag: string): string[] {
  return Object.entries(promptRegistry)
    .filter(([, meta]) => meta.tags.includes(tag))
    .map(([id]) => id);
}
