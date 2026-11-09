export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageStatus = 'idle' | 'sending' | 'executing' | 'streaming' | 'complete' | 'error';
export type ThinkingEffort = 'off' | 'low' | 'med' | 'high';

export interface PerformanceMetrics {
  ttftMs?: number;        // Time To First Token in ms
  totalTimeMs?: number;   // Total generation duration in ms
  tokensPerSec?: number;  // Generation speed in tokens/sec
  activeGenMs?: number;   // Cumulative pure token generation duration excluding network/prefill
  reasoningTokens?: number; // Thinking / reasoning tokens generated
  prefillTokensPerSec?: number; // Context prefill throughput
  contextTokens?: number; // Input prompt context size estimation
  cachedTokens?: number;  // Prompt tokens served from cache
  outputTokens?: number;  // Generated output token count estimation
  totalTokens?: number;
}

export interface ContextPill {
  id: string;
  label: string;
  icon?: 'file' | 'claim' | 'paper' | 'tag';
}

export interface ToolStep {
  id: string;
  label: string;             // e.g. "terminal:esbuild", "search:pubmed"
  iconType: 'terminal' | 'search' | 'tool' | 'code' | 'bolt';
  durationText?: string;     // e.g. "Worked for 4m"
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
  status?: MessageStatus;
  metrics?: PerformanceMetrics;
  error?: string;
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
  timestamp: number;
  status?: MessageStatus;
  error?: string;
  metrics?: PerformanceMetrics;
  toolSteps?: ToolStep[];
  followUpChips?: string[];
  contextPills?: ContextPill[];
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turns: TimelineTurn[];
  messages?: ChatMessage[];
}

import type { ModelTier, ModelProviderType } from './agent';

export interface AIModelOption {
  id: string;
  name: string;
  tier: ModelTier;
  provider: ModelProviderType;
  description?: string;
  isDefault?: boolean;
  contextWindow?: number;
  tag?: string;
  endpointUrl?: string;
  lastUsedAt?: number;
}

export interface SavedModelPreset {
  id: string;
  name: string;
  modelId: string;
  provider: ModelProviderType;
  tier: ModelTier;
  endpointUrl?: string;
  apiKey?: string;
  description?: string;
  contextWindow?: number;
  lastUsedAt?: number;
  createdAt: number;
}

export const DEFAULT_MODEL_ID = 'gemini-3.1-flash-lite';

export const QUICK_MODELS: AIModelOption[] = [
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    tier: 'frontier',
    provider: 'gemini',
    isDefault: true,
    description: 'Frontier cloud model (1M+ context window, native Google AI)',
    contextWindow: 1_000_000,
  },
  {
    id: 'gemini-2.5-flash',
    name: 'Gemini 2.5 Flash',
    tier: 'frontier',
    provider: 'gemini',
    description: 'High-speed reasoning & multimodal analysis (Google AI)',
    contextWindow: 1_000_000,
  },
  {
    id: 'gemini-2.5-pro',
    name: 'Gemini 2.5 Pro',
    tier: 'frontier',
    provider: 'gemini',
    description: 'Deep analytical frontier reasoning (Google AI)',
    contextWindow: 2_000_000,
  },
  {
    id: 'nvidia/llama-3.1-nemotron-70b-instruct',
    name: 'Nemotron 70B (NVIDIA NIM)',
    tier: 'local',
    provider: 'openai-compatible',
    description: 'NVIDIA direct NIM inference (free API credits, high-accuracy 70B)',
    contextWindow: 131_072,
    endpointUrl: 'https://integrate.api.nvidia.com/v1',
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    name: 'Nemotron 3.5 (OpenRouter)',
    tier: 'local',
    provider: 'openai-compatible',
    description: 'Fast small model via OpenRouter (daily limit 50 free requests)',
    contextWindow: 32_768,
    endpointUrl: 'https://openrouter.ai/api/v1',
  },
];
