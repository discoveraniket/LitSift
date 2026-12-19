/**
 * Prompt type definitions for the litsift Prompt Registry.
 * Provides type-safe prompt templates with metadata.
 */

// Support both tuple-style (positional) and object-style (named) parameters
export type PromptParams = readonly unknown[] | Record<string, unknown>;

export type PromptTemplate<TParams extends PromptParams = PromptParams> = (
  ...args: TParams extends readonly unknown[] ? TParams : [TParams]
) => string;

export interface PromptMetadata<TParams extends PromptParams = PromptParams> {
  /** Unique identifier for the prompt (e.g., 'agent.system.localIterative') */
  id: string;
  /** Semantic version of the prompt template */
  version: string;
  /** Human-readable description of what this prompt does */
  description: string;
  /** The prompt template function */
  template: PromptTemplate<TParams>;
  /** Parameter names for documentation/tooling */
  paramNames: readonly string[];
  /** Tags for categorization and filtering */
  tags: readonly string[];
}

/** Registry entry combining metadata and template */
export type PromptRegistryEntry<TParams extends PromptParams = PromptParams> =
  PromptMetadata<TParams>;

/** Type-safe registry map */
export interface PromptRegistry {
  [key: string]: PromptRegistryEntry<never>;
}
