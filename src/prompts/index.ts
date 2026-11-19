/**
 * LitSift2 Prompt Registry - Public API
 * Single import point for all prompt templates and registry utilities.
 */

// Types
export type {
  PromptTemplate,
  PromptMetadata,
  PromptRegistryEntry,
  PromptRegistry,
} from './types';

// System Prompts
export {
  buildLocalIterativeSystemPrompt,
  LOCAL_ITERATIVE_BASELINE_PROMPT,
  type LocalIterativePromptParams,
} from './system/localIterative';

export {
  buildFrontierDenseSystemPrompt,
  FRONTIER_DENSE_BASELINE_PROMPT,
  type FrontierDensePromptParams,
} from './system/frontierDense';

export {
  DEFAULT_GEMINI_SYSTEM_PROMPT,
} from './system/defaultGemini';

// Extraction Prompts
export {
  buildStructuredExtractionPrompt,
  type StructuredExtractionPromptParams,
} from './extraction/structuredExtraction';

// Registry
export {
  promptRegistry,
  baselinePrompts,
  getPrompt,
  getPromptMetadata,
  listPromptIds,
  listPromptsByTag,
} from './registry';