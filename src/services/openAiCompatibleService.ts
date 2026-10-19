/**
 * OpenAI-Compatible Provider Client for LitSift2.
 * Supports standard /v1/chat/completions API with streaming and tool-calling
 * for Ollama, LM Studio, local vLLM, and OpenRouter.
 */

import { ChatMessage, PerformanceMetrics } from '../types/chat';
import { ToolDefinition } from '../types/agent';
import { agentLogger } from '../agent/telemetry/logger';

export const DEFAULT_LOCAL_ENDPOINT = 'http://localhost:11434/v1';

export const LOCAL_ENDPOINT_STORAGE_KEY = 'litsift_local_endpoint_url';
export const OPENROUTER_API_KEY_STORAGE_KEY = 'litsift_openrouter_api_key';

export function getLocalEndpointUrl(): string {
  try {
    const stored = localStorage.getItem(LOCAL_ENDPOINT_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim();
    }
  } catch {
    // fallback
  }
  return (import.meta.env.VITE_LOCAL_ENDPOINT_URL as string) || DEFAULT_LOCAL_ENDPOINT;
}

export function setLocalEndpointUrl(url: string): void {
  try {
    localStorage.setItem(LOCAL_ENDPOINT_STORAGE_KEY, url.trim());
  } catch (err) {
    console.warn('Failed to store local endpoint URL', err);
  }
}

export function getEnvOpenRouterApiKey(): string {
  return (
    (import.meta.env.VITE_OPENROUTER_API_KEY as string) ||
    (import.meta.env.OPENROUTER_API_KEY as string) ||
    ''
  );
}

export function getOpenRouterApiKey(): string {
  try {
    const stored = localStorage.getItem(OPENROUTER_API_KEY_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim();
    }
  } catch {
    // fallback
  }
  return getEnvOpenRouterApiKey();
}

export function setOpenRouterApiKey(key: string): void {
  try {
    localStorage.setItem(OPENROUTER_API_KEY_STORAGE_KEY, key.trim());
  } catch (err) {
    console.warn('Failed to store OpenRouter API key', err);
  }
}

export type OpenAiRole = 'system' | 'user' | 'assistant' | 'tool';

export interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string; // JSON string
  };
}

export interface OpenAiMessage {
  role: OpenAiRole;
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: OpenAiToolCall[];
}

export interface SendOpenAiMessageOptions {
  apiKey?: string;
  endpointUrl?: string;
  model?: string;
  systemInstruction?: string;
  signal?: AbortSignal;
  temperature?: number;
  onChunk?: (chunk: string, parsed: { thinking?: string; content: string; metrics: PerformanceMetrics }) => void;
}

export interface SendOpenAiWithToolsOptions {
  messages: OpenAiMessage[];
  tools?: ToolDefinition[];
  systemInstruction?: string;
  apiKey?: string;
  endpointUrl?: string;
  model?: string;
  signal?: AbortSignal;
  temperature?: number;
}

export interface OpenAiWithToolsResult {
  content: string;
  thinking?: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }>;
  rawMessage?: OpenAiMessage;
  metrics?: PerformanceMetrics;
}

/**
 * Normalizes an arbitrary endpoint URL (e.g. "http://localhost:11434" or "http://localhost:11434/v1")
 * into a full `/chat/completions` URL.
 */
export function normalizeChatCompletionsUrl(endpointUrl?: string): string {
  const trimmed = (endpointUrl || getLocalEndpointUrl()).trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  if (trimmed.endsWith('/v1')) {
    return `${trimmed}/chat/completions`;
  }
  return `${trimmed}/v1/chat/completions`;
}

/**
 * Extracts thinking/reasoning content whether emitted via <think> tags or reasoning fields.
 */
export function parseOpenAiThinkingAndContent(
  rawText: string,
  reasoningContent?: string
): { thinking?: string; content: string } {
  let thinking = reasoningContent?.trim() || '';
  let content = rawText || '';

  // Check for embedded <think>...</think> or <thought>...</thought> tags in text content
  const thinkMatch = content.match(/<(think|thought)>([\s\S]*?)<\/\1>/i);
  if (thinkMatch) {
    const embeddedThinking = thinkMatch[2].trim();
    thinking = thinking ? `${thinking}\n${embeddedThinking}` : embeddedThinking;
    content = content.replace(/<(think|thought)>[\s\S]*?<\/\1>/i, '').trim();
  } else {
    // Check unclosed think tag during streaming
    const unclosedMatch = content.match(/<(think|thought)>([\s\S]*)$/i);
    if (unclosedMatch) {
      const liveThinking = unclosedMatch[2].trim();
      thinking = thinking ? `${thinking}\n${liveThinking}` : liveThinking;
      content = '';
    }
  }

  return {
    thinking: thinking || undefined,
    content,
  };
}

/**
 * Standard Chat Streaming against an OpenAI-compatible endpoint.
 */
export async function sendChatMessageToOpenAiCompatible(
  messages: ChatMessage[],
  options: SendOpenAiMessageOptions = {}
): Promise<{ content: string; thinking?: string; metrics: PerformanceMetrics }> {
  const url = normalizeChatCompletionsUrl(options.endpointUrl);
  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  const apiKey = options.apiKey || (isLocal ? '' : getOpenRouterApiKey());

  if (!apiKey && url.includes('openrouter.ai')) {
    throw new Error('OpenRouter API key is required for OpenRouter models. Please configure your OpenRouter API key in Settings (or .env as VITE_OPENROUTER_API_KEY).');
  }

  const openAiMessages: OpenAiMessage[] = [];
  if (options.systemInstruction) {
    openAiMessages.push({
      role: 'system',
      content: options.systemInstruction,
    });
  }

  for (const m of messages) {
    if (m.role === 'user' || m.role === 'assistant') {
      openAiMessages.push({
        role: m.role,
        content: m.content,
      });
    }
  }

  const payload = {
    model: options.model || 'llama3.2',
    messages: openAiMessages,
    stream: true,
    stream_options: { include_usage: true },
    temperature: options.temperature ?? 0.7,
  };

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  if (url.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://litsift.local';
    headers['X-Title'] = 'LitSift2';
  }

  const startTime = performance.now();
  let ttftMs: number | undefined;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(`Network error connecting to endpoint (${url}): ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = await response.json();
      errorDetail = errJson.error?.message || errJson.message || response.statusText;
    } catch {
      errorDetail = response.statusText;
    }
    throw new Error(`Provider API Error (${response.status}): ${errorDetail}`);
  }

  if (!response.body) {
    throw new Error('No response body received from provider.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  let accumulatedContent = '';
  let accumulatedThinking = '';
  let tokenCount = 0;
  let sseBuffer = '';
  let apiContextTokens: number | undefined;
  let apiOutputTokens: number | undefined;
  let apiTotalTokens: number | undefined;

  const fallbackContextTokens = Math.round(
    openAiMessages.reduce((acc, m) => acc + (typeof m.content === 'string' ? m.content.length : 0), 0) / 4
  );

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split('\n');
      // Keep incomplete trailing line in the buffer
      sseBuffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;

        const dataStr = trimmed.slice(5).trim();
        if (dataStr === '[DONE]') break;

        try {
          const parsed = JSON.parse(dataStr);

          if (parsed.usage) {
            if (typeof parsed.usage.prompt_tokens === 'number') {
              apiContextTokens = parsed.usage.prompt_tokens;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              apiOutputTokens = parsed.usage.completion_tokens;
            }
            if (typeof parsed.usage.total_tokens === 'number') {
              apiTotalTokens = parsed.usage.total_tokens;
            }
          }

          const delta = parsed.choices?.[0]?.delta;
          if (!delta && !parsed.usage) continue;

          if (ttftMs === undefined && delta) {
            ttftMs = Math.round(performance.now() - startTime);
          }

          if (delta?.reasoning_content) {
            accumulatedThinking += delta.reasoning_content;
          }

          if (delta?.content) {
            accumulatedContent += delta.content;
            tokenCount += 1;
          }

          const parsedStream = parseOpenAiThinkingAndContent(accumulatedContent, accumulatedThinking);
          const currentDurationMs = Math.round(performance.now() - startTime);
          const outputTokens = apiOutputTokens ?? tokenCount;
          const contextTokens = apiContextTokens ?? fallbackContextTokens;
          const activeGenSec = ttftMs !== undefined && currentDurationMs > ttftMs ? (currentDurationMs - ttftMs) / 1000 : currentDurationMs / 1000;
          const tokensPerSecond = activeGenSec > 0.05 && outputTokens > 0 ? Math.round((outputTokens / activeGenSec) * 10) / 10 : undefined;

          options.onChunk?.(delta?.content || '', {
            thinking: parsedStream.thinking,
            content: parsedStream.content,
            metrics: {
              ttftMs,
              totalTimeMs: currentDurationMs,
              tokensPerSec: tokensPerSecond,
              contextTokens,
              outputTokens,
              totalTokens: apiTotalTokens ?? (contextTokens + outputTokens),
            },
          });
        } catch {
          // ignore chunk parse errors
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const parsedFinal = parseOpenAiThinkingAndContent(accumulatedContent, accumulatedThinking);
  const totalTimeMs = Math.round(performance.now() - startTime);
  const finalOutputTokens = apiOutputTokens ?? tokenCount;
  const finalContextTokens = apiContextTokens ?? fallbackContextTokens;
  const activeGenSec = ttftMs !== undefined && totalTimeMs > ttftMs ? (totalTimeMs - ttftMs) / 1000 : totalTimeMs / 1000;
  const finalTokensPerSecond = activeGenSec > 0.05 && finalOutputTokens > 0 ? Math.round((finalOutputTokens / activeGenSec) * 10) / 10 : undefined;

  return {
    content: parsedFinal.content,
    thinking: parsedFinal.thinking,
    metrics: {
      ttftMs: ttftMs ?? totalTimeMs,
      totalTimeMs,
      tokensPerSec: finalTokensPerSecond,
      contextTokens: finalContextTokens,
      outputTokens: finalOutputTokens,
      totalTokens: apiTotalTokens ?? (finalContextTokens + finalOutputTokens),
    },
  };
}

/**
 * Executes a function-calling step against an OpenAI-compatible endpoint for the ReAct loop.
 */
export async function sendOpenAiCompatibleWithTools(
  options: SendOpenAiWithToolsOptions
): Promise<OpenAiWithToolsResult> {
  const url = normalizeChatCompletionsUrl(options.endpointUrl);
  const isLocal = url.includes('localhost') || url.includes('127.0.0.1');
  const apiKey = options.apiKey || (isLocal ? '' : getOpenRouterApiKey());
  const model = options.model || (isLocal ? 'llama3.2' : 'nvidia/nemotron-3.5-lightning:free');

  if (!apiKey && url.includes('openrouter.ai')) {
    const errorMsg = 'OpenRouter API key is required for Nemotron / OpenRouter models. Please configure your OpenRouter API key in Settings (or .env as VITE_OPENROUTER_API_KEY).';
    agentLogger.error('openAiCompatibleService', errorMsg);
    throw new Error(errorMsg);
  }

  // Format messages including system prompt if provided
  const messagesPayload: OpenAiMessage[] = [];
  if (options.systemInstruction) {
    messagesPayload.push({
      role: 'system',
      content: options.systemInstruction,
    });
  }
  messagesPayload.push(...options.messages);

  // Format tool declarations into standard OpenAI function calling schema
  const toolsPayload = options.tools && options.tools.length > 0
    ? options.tools.map((t) => ({
        type: 'function' as const,
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
    : undefined;

  const requestPayload: Record<string, unknown> = {
    model,
    messages: messagesPayload,
    temperature: options.temperature ?? 0.6,
  };

  if (toolsPayload && toolsPayload.length > 0) {
    requestPayload.tools = toolsPayload;
    requestPayload.tool_choice = 'auto';
  }

  agentLogger.api('openAiCompatibleService', `Sending request to OpenAI-compatible endpoint (${url}, model: ${model})`, {
    messageCount: messagesPayload.length,
    toolsProvided: options.tools?.map((t) => t.name),
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  if (url.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = 'https://litsift.local';
    headers['X-Title'] = 'LitSift2';
  }

  const startTime = performance.now();
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestPayload),
      signal: options.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      agentLogger.warn('openAiCompatibleService', 'Request aborted by user');
      throw err;
    }
    const errMsg = `Network error connecting to endpoint (${url}): ${err instanceof Error ? err.message : String(err)}`;
    agentLogger.error('openAiCompatibleService', errMsg);
    throw new Error(errMsg);
  }

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = await response.json();
      errorDetail = errJson.error?.message || errJson.message || response.statusText;
    } catch {
      errorDetail = response.statusText;
    }
    const errorMsg = `Provider API Error (${response.status}): ${errorDetail}`;
    agentLogger.error('openAiCompatibleService', errorMsg, { status: response.status, errorDetail });
    throw new Error(errorMsg);
  }

  const data = await response.json();
  const totalTimeMs = Math.round(performance.now() - startTime);
  const choice = data.choices?.[0];
  const message: OpenAiMessage = choice?.message || { role: 'assistant', content: '' };

  const parsedToolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];
  if (message.tool_calls && Array.isArray(message.tool_calls)) {
    for (const tc of message.tool_calls) {
      let parsedArgs: Record<string, unknown> = {};
      if (typeof tc.function?.arguments === 'string') {
        try {
          parsedArgs = JSON.parse(tc.function.arguments);
        } catch {
          parsedArgs = { _rawArguments: tc.function.arguments };
        }
      } else if (typeof tc.function?.arguments === 'object' && tc.function.arguments !== null) {
        parsedArgs = tc.function.arguments as Record<string, unknown>;
      }

      parsedToolCalls.push({
        id: tc.id || `call-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: tc.function?.name || 'unknown_tool',
        args: parsedArgs,
      });
    }
  }

  const reasoningContent = (choice?.message as Record<string, unknown>)?.reasoning_content as string | undefined;
  const parsed = parseOpenAiThinkingAndContent(message.content || '', reasoningContent);

  const contextTokens = data.usage?.prompt_tokens;
  const outputTokens = data.usage?.completion_tokens ?? Math.round((message.content || '').length / 4);
  const totalTokens = data.usage?.total_tokens;
  const tokensPerSec = totalTimeMs > 0 && outputTokens > 0 ? Math.round((outputTokens / (totalTimeMs / 1000)) * 10) / 10 : undefined;

  agentLogger.api('openAiCompatibleService', 'Received response from provider', {
    hasText: Boolean(parsed.content),
    toolCallsCount: parsedToolCalls.length,
    toolCallNames: parsedToolCalls.map((tc) => tc.name),
    tokensPerSec,
    totalTimeMs,
  });

  return {
    content: parsed.content,
    thinking: parsed.thinking,
    toolCalls: parsedToolCalls.length > 0 ? parsedToolCalls : undefined,
    rawMessage: message,
    metrics: {
      ttftMs: totalTimeMs,
      totalTimeMs,
      tokensPerSec,
      contextTokens,
      outputTokens,
      totalTokens,
    },
  };
}
