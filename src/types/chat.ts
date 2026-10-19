export type MessageRole = 'user' | 'assistant' | 'system';
export type MessageStatus = 'idle' | 'sending' | 'executing' | 'streaming' | 'complete' | 'error';

export interface PerformanceMetrics {
  ttftMs?: number;        // Time To First Token in ms
  totalTimeMs?: number;   // Total generation duration in ms
  tokensPerSec?: number;  // Generation speed in tokens/sec
  contextTokens?: number; // Input prompt context size estimation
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
}

export const DEFAULT_MODEL_ID = 'gemini-3.1-flash-lite';

export const QUICK_MODELS: AIModelOption[] = [
  {
    id: 'auto',
    name: 'Auto (Gemini Flash)',
    tier: 'frontier',
    provider: 'gemini',
    description: 'Cloud frontier model with large context window',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'Gemini 3.1 Flash Lite',
    tier: 'frontier',
    provider: 'gemini',
    isDefault: true,
    description: 'Fast cloud frontier model (1M context)',
    contextWindow: 1_000_000,
  },
  {
    id: 'gemini-3.8-flash',
    name: 'Gemini 3.8 Flash',
    tier: 'frontier',
    provider: 'gemini',
    description: 'Advanced reasoning cloud frontier model (1M+ context)',
    contextWindow: 1_000_000,
  },
  {
    id: 'ollama-local',
    name: 'Ollama (Local)',
    tier: 'local',
    provider: 'openai-compatible',
    description: 'Local execution via Ollama (32k context, unlimited RPM)',
    contextWindow: 32_768,
    endpointUrl: 'http://localhost:11434/v1',
  },
  {
    id: 'lmstudio-local',
    name: 'LM Studio (Local)',
    tier: 'local',
    provider: 'openai-compatible',
    description: 'Local execution via LM Studio (32k context, unlimited RPM)',
    contextWindow: 32_768,
    endpointUrl: 'http://localhost:1234/v1',
  },
  {
    id: 'openrouter-frontier',
    name: 'OpenRouter (Frontier)',
    tier: 'frontier',
    provider: 'openai-compatible',
    description: 'Cloud frontier models via OpenRouter OpenAI endpoint',
    endpointUrl: 'https://openrouter.ai/api/v1',
  },
];
