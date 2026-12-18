/**
 * Core agent domain types for the litsift Agentic Engine.
 * Provides strict typing for the Tool System, ReAct Agent Loop events,
 * the Dual-Pipeline Model Tiering Strategy, and the Schema Contract
 * for structured multi-row extraction.
 */

import type { ToolStep, PerformanceMetrics, ThinkingSegment } from './chat';

/**
 * Model execution tiers for dual-pipeline routing.
 * - 'frontier': Cloud frontier models with 1M+ context and strict RPM limits (Gemini, Claude, OpenRouter Frontier).
 * - 'local': Local or high-throughput models with smaller context and unlimited free RPM (Ollama, LM Studio).
 */
export type ModelTier = 'frontier' | 'local';

/**
 * Supported provider API protocols.
 */
export type ModelProviderType = 'gemini' | 'openai-compatible';

/**
 * Concrete provider dialect explicitly configured for a model preset.
 */
export type ProviderDialect =
  | 'gemini'
  | 'ollama'
  | 'lmstudio'
  | 'nvidia'
  | 'openrouter'
  | 'custom';

/**
 * Reasoning control mode supported by a provider or discovered model.
 */
export type ReasoningMode = 'none' | 'toggle' | 'effort' | 'level' | 'budget';

/**
 * Per-model or per-dialect reasoning capability metadata.
 */
export interface ReasoningCapability {
  mode: ReasoningMode;
  allowedOptions?: string[];
  defaultOption?: string;
}

/**
 * Immutable, fully resolved model execution target created once at the entry boundary.
 * Consumed directly by the agent loop, tools, sub-agents, and transport clients.
 */
export interface ResolvedModelTarget {
  presetId: string;
  name: string;
  modelId: string;
  provider: ModelProviderType;
  dialect: ProviderDialect;
  tier: ModelTier;
  contextWindow?: number;
  endpointUrl?: string;
  apiKey?: string;
  reasoningCapability?: ReasoningCapability;
}

/**
 * Strategy interface governing how the agent executes based on the active model tier.
 */
export interface AgentPipelineStrategy {
  /** The model tier targeted by this strategy */
  tier: ModelTier;
  /** Maximum number of ReAct loop iterations allowed */
  maxIterations: number;
  /** Baseline system instructions tailored for the tier */
  systemPrompt: string;
  /** Dynamically generates system instructions based on available tools */
  getSystemPrompt?: (availableTools: ToolDefinition[]) => string;
  /** Filters or exposes tools appropriate for this execution tier */
  filterTools: (availableTools: ToolDefinition[]) => ToolDefinition[];
}

/**
 * Parameter definition for tools, matching the JSON Schema format
 * required by LLM Function Calling.
 */
export interface ToolPropertyDef {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  description: string;
  items?: {
    type: 'string' | 'number' | 'boolean' | 'object';
    properties?: Record<string, unknown>;
    required?: string[];
    enum?: string[];
  };
  enum?: string[];
  properties?: Record<string, unknown>;
}

export interface ToolParameterSchema {
  type: 'object';
  properties: Record<string, ToolPropertyDef>;
  required?: string[];
}

/**
 * Definition of an agent tool for model declaration.
 */
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ToolParameterSchema;
}

/**
 * An invocation emitted by the LLM during reasoning.
 */
export interface ToolCallInvocation {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

/**
 * Structured worker outcome classification for extraction runs.
 */
export type ExtractionOutcomeStatus =
  | 'clean'
  | 'partial'
  | 'blocked_by_schema'
  | 'empty'
  | 'failed';

/**
 * Categorized per-row validation rejection causes.
 */
export type RejectionReasonCategory =
  | 'row_key_missing'
  | 'no_measurement_data'
  | 'missing_columns'
  | 'invalid_shape';

/**
 * Diagnostic metadata for a single quarantined candidate row.
 */
export interface RejectedRowDiagnostic {
  rowIndex: number;
  entityPreview: Record<string, string>;
  reasonCategory: RejectionReasonCategory;
  missingFields: string[];
  message: string;
}

/**
 * Capped diagnostic summary returned to the Main Agent when rows are quarantined.
 */
export interface RejectedSummary {
  totalRejected: number;
  byCategory: Record<RejectionReasonCategory, number>;
  samples: RejectedRowDiagnostic[];
  truncated: boolean;
}

export const TOOL_METRICS_SIDEBAND_KEY = '_metrics' as const;

/**
 * Output returned from executing a tool.
 */
export interface ToolExecutionResult {
  callId: string;
  toolName: string;
  success: boolean;
  result: Record<string, unknown>;
  /** Internal sub-agent/tool telemetry stripped from `result` before LLM serialization. */
  metrics?: PerformanceMetrics;
  error?: string;
}

/**
 * Discrete events streamed by the ReAct Agent Loop during execution.
 */
export type AgentLoopEvent =
  | { type: 'step_start'; stepIndex: number; maxSteps: number }
  | { type: 'thinking'; thinking: string; segments: ThinkingSegment[] }
  | { type: 'tool_call'; toolStep: ToolStep; invocation: ToolCallInvocation }
  | { type: 'tool_result'; toolStep: ToolStep; result: ToolExecutionResult }
  | { type: 'message_chunk'; text: string }
  | { type: 'follow_ups'; chips: string[] }
  | {
      type: 'complete';
      finishReason: 'completed' | 'max_iterations' | 'blocked' | 'aborted';
      metrics?: PerformanceMetrics;
    }
  | { type: 'error'; error: string };

/**
 * Structural contract for multi-row extraction.
 * Resolved from grid-owned configuration (`rowKeyColumnIds`, `rowGranularity`)
 * with left-to-right column inference fallback via resolveSchemaContract().
 */
export interface ExtractionSchemaContract {
  /** Column names (in order) that together uniquely identify one row. */
  rowKey: string[];

  /** All non-metadata column names in left-to-right grid order. */
  allColumns: string[];

  /** Column names belonging to the top-level entity — repeated across
   *  interaction rows. */
  entityLevelColumns: string[];

  /** Column names specific to each row-key combination — the "interaction"
   *  or measurement layer. */
  interactionLevelColumns: string[];

  /** Whether rows split per unique rowKey combo or consolidate per primary entity. */
  granularityMode?: 'per_combination' | 'one_per_primary';

  /** True when explicitly selected by the user on the active grid. */
  isUserConfigured?: boolean;
}
