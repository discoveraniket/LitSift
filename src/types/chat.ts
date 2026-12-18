export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageStatus =
  | 'idle'
  | 'sending'
  | 'executing'
  | 'streaming'
  | 'complete'
  | 'error';
export type ThinkingEffort =
  | 'off'
  | 'low'
  | 'med'
  | 'high'
  | 'none'
  | 'minimal'
  | 'medium'
  | 'xhigh';

export interface PerformanceMetrics {
  ttftMs?: number; // Time To First Token in ms
  totalTimeMs?: number; // Total generation duration in ms
  tokensPerSec?: number; // Generation speed in tokens/sec
  activeGenMs?: number; // Cumulative pure token generation duration excluding network/prefill
  reasoningTokens?: number; // Thinking / reasoning tokens generated
  prefillTokensPerSec?: number; // Context prefill throughput
  contextTokens?: number; // Input prompt context size estimation
  cachedTokens?: number; // Prompt tokens served from cache
  outputTokens?: number; // Generated output token count estimation
  totalTokens?: number;
}

export interface ContextPill {
  id: string;
  label: string;
  icon?: 'file' | 'claim' | 'paper' | 'grid' | 'tag';
  mode?: 'full' | 'reference';
  tokensLabel?: string;
}

export interface ToolStep {
  id: string;
  label: string; // e.g. "terminal:esbuild", "search:pubmed"
  iconType: 'terminal' | 'search' | 'tool' | 'code' | 'bolt';
  durationText?: string; // e.g. "Worked for 4m"
  status: 'completed' | 'running' | 'error';
  command?: string;
  output?: string;
}

export interface UserTurn {
  id: string;
  kind: 'user';
  role?: 'user';
  prompt: string;
  content?: string;
  timestamp: number;
  contextPills?: ContextPill[];
  attachedContextRecords?: TurnAttachmentRecord[];
  status?: MessageStatus;
  metrics?: PerformanceMetrics;
  error?: string;
}

export interface ThinkingSegment {
  source: 'main' | 'subagent';
  label?: string;
  text: string;
}

export interface AgentTurn {
  id: string;
  kind: 'agent';
  role?: 'assistant';
  timestamp: number;
  status: MessageStatus;
  toolSteps?: ToolStep[];
  reasoning?: {
    thinking: string;
    segments?: ThinkingSegment[];
    durationText?: string;
  };
  thinking?: string;
  content: string;
  prompt?: string;
  followUpChips?: string[];
  metrics?: PerformanceMetrics;
  error?: string;
}

export type TimelineTurn = UserTurn | AgentTurn;

// Unified message type providing seamless compatibility across turns
export interface ChatMessage {
  id: string;
  kind?: 'user' | 'agent';
  role: MessageRole;
  prompt?: string;
  content: string;
  thinking?: string;
  reasoning?: AgentTurn['reasoning'];
  timestamp: number;
  status?: MessageStatus;
  error?: string;
  metrics?: PerformanceMetrics;
  toolSteps?: ToolStep[];
  followUpChips?: string[];
  contextPills?: ContextPill[];
  attachedContextRecords?: TurnAttachmentRecord[];
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: TimelineTurn[];
  messages?: ChatMessage[];
}

import type {
  ModelTier,
  ModelProviderType,
  ProviderDialect,
  ReasoningCapability,
} from './agent';
import type { TurnAttachmentRecord } from './context';

export interface AIModelOption {
  /** Canonical preset identifier (unique per saved/built-in configuration) */
  id: string;
  /** Wire model identifier sent to the provider API */
  modelId: string;
  name: string;
  tier: ModelTier;
  provider: ModelProviderType;
  providerDialect: ProviderDialect;
  description?: string;
  isDefault?: boolean;
  contextWindow?: number;
  tag?: string;
  endpointUrl?: string;
  apiKey?: string;
  reasoningCapability?: ReasoningCapability;
  lastUsedAt?: number;
}

export interface SavedModelPreset {
  id: string;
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
  lastUsedAt?: number;
  createdAt: number;
}

export const DEFAULT_MODEL_PRESET_ID = 'builtin:gemini-3.1-flash-lite';
export const DEFAULT_GEMINI_WIRE_MODEL = 'gemini-3.1-flash-lite';

export const QUICK_MODELS: AIModelOption[] = [
  {
    id: 'builtin:gemini-3.1-flash-lite',
    modelId: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    tier: 'frontier',
    provider: 'gemini',
    providerDialect: 'gemini',
    isDefault: true,
    description: 'Frontier cloud model (1M+ context window, native Google AI)',
    contextWindow: 1_000_000,
  },
  {
    id: 'builtin:openrouter-nemotron-3.5-free',
    modelId: 'nvidia/nemotron-3.5-lightning:free',
    name: 'Nemotron 3.5 (OpenRouter)',
    tier: 'local',
    provider: 'openai-compatible',
    providerDialect: 'openrouter',
    description:
      'Fast small model via OpenRouter (daily limit 50 free requests)',
    contextWindow: 32_768,
    endpointUrl: 'https://openrouter.ai/api/v1',
  },
];
