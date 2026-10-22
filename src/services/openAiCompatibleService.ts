/**
 * OpenAI-Compatible Provider Client for LitSift2.
 * Supports standard /v1/chat/completions API with streaming and tool-calling
 * for Ollama, LM Studio, local vLLM, and OpenRouter.
 */

import { ChatMessage, PerformanceMetrics, AIModelOption, QUICK_MODELS } from '../types/chat';
import { ToolDefinition } from '../types/agent';
import { agentLogger } from '../agent/telemetry/logger';

export const DEFAULT_LOCAL_ENDPOINT = 'http://localhost:11434/v1';

export const LOCAL_ENDPOINT_STORAGE_KEY = 'litsift_local_endpoint_url';
export const OPENROUTER_API_KEY_STORAGE_KEY = 'litsift_openrouter_api_key';
export const GENERIC_ENDPOINT_API_KEY_STORAGE_KEY = 'litsift_generic_endpoint_api_key';

export const PRESET_ENDPOINTS = {
  local: 'http://localhost:11434/v1',
  nvidia: 'https://integrate.api.nvidia.com/v1',
  openrouter: 'https://openrouter.ai/api/v1',
} as const;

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

export function getEnvNvidiaApiKey(): string {
  return (
    (import.meta.env.VITE_NVIDIA_API_KEY as string) ||
    (import.meta.env.NVIDIA_API_KEY as string) ||
    ''
  );
}

export function getEnvGenericEndpointApiKey(): string {
  return (
    (import.meta.env.VITE_GENERIC_ENDPOINT_API_KEY as string) ||
    (import.meta.env.GENERIC_ENDPOINT_API_KEY as string) ||
    getEnvNvidiaApiKey() ||
    ''
  );
}

export function getGenericEndpointApiKey(): string {
  try {
    const stored = localStorage.getItem(GENERIC_ENDPOINT_API_KEY_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim();
    }
  } catch {
    // fallback
  }
  return getEnvGenericEndpointApiKey();
}

export function setGenericEndpointApiKey(key: string): void {
  try {
    localStorage.setItem(GENERIC_ENDPOINT_API_KEY_STORAGE_KEY, key.trim());
  } catch (err) {
    console.warn('Failed to store generic endpoint API key', err);
  }
}

export interface SavedModelPreset {
  id: string;
  name: string;
  modelId: string;
  endpointUrl?: string;
  tier?: 'local' | 'frontier';
  createdAt: number;
}

export const SAVED_MODEL_PRESETS_STORAGE_KEY = 'litsift_saved_model_presets_v1';
export const ACTIVE_CUSTOM_MODEL_ID_STORAGE_KEY = 'litsift_active_custom_model_id_v1';
export const SAVED_MODELS_CHANGE_EVENT = 'litsift_saved_models_changed';

export function getSavedModelPresets(): SavedModelPreset[] {
  try {
    const raw = localStorage.getItem(SAVED_MODEL_PRESETS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('Failed to load saved model presets', err);
  }
  return [];
}

export function saveModelPreset(preset: {
  id?: string;
  name: string;
  modelId: string;
  endpointUrl?: string;
  tier?: 'local' | 'frontier';
}): SavedModelPreset {
  const existing = getSavedModelPresets();
  const id = preset.id || `preset-${Date.now()}`;
  const newPreset: SavedModelPreset = {
    id,
    name: preset.name.trim() || preset.modelId.trim(),
    modelId: preset.modelId.trim(),
    endpointUrl: preset.endpointUrl?.trim(),
    tier: preset.tier || 'local',
    createdAt: Date.now(),
  };

  const filtered = existing.filter((p) => p.id !== id && p.modelId !== newPreset.modelId);
  const updated = [...filtered, newPreset];

  try {
    localStorage.setItem(SAVED_MODEL_PRESETS_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(SAVED_MODELS_CHANGE_EVENT, { detail: updated }));
  } catch (err) {
    console.warn('Failed to persist model preset', err);
  }

  return newPreset;
}

export function deleteModelPreset(id: string): void {
  const existing = getSavedModelPresets();
  const updated = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(SAVED_MODEL_PRESETS_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(SAVED_MODELS_CHANGE_EVENT, { detail: updated }));
  } catch (err) {
    console.warn('Failed to delete model preset', err);
  }
}

export function getActiveCustomModelId(): string {
  try {
    const stored = localStorage.getItem(ACTIVE_CUSTOM_MODEL_ID_STORAGE_KEY);
    if (stored && stored.trim().length > 0) {
      return stored.trim();
    }
  } catch {
    // fallback
  }
  return '';
}

export function setActiveCustomModelId(modelId: string): void {
  try {
    localStorage.setItem(ACTIVE_CUSTOM_MODEL_ID_STORAGE_KEY, modelId.trim());
  } catch (err) {
    console.warn('Failed to store active custom model ID', err);
  }
}

export function getAllAvailableModels(): AIModelOption[] {
  const customPresets = getSavedModelPresets();
  const customOptions: AIModelOption[] = customPresets.map((preset) => ({
    id: preset.modelId,
    name: preset.name,
    tier: preset.tier || 'local',
    provider: 'openai-compatible',
    endpointUrl: preset.endpointUrl || getLocalEndpointUrl(),
    description: `Custom model: ${preset.modelId}`,
  }));

  const combined = [...QUICK_MODELS];
  for (const c of customOptions) {
    const idx = combined.findIndex((m) => m.id === c.id);
    if (idx >= 0) {
      combined[idx] = c;
    } else {
      combined.push(c);
    }
  }
  return combined;
}

export function resolveApiKeyForEndpoint(url: string, explicitKey?: string): string {
  if (explicitKey && explicitKey.trim().length > 0) {
    return explicitKey.trim();
  }
  if (url.includes('openrouter.ai')) {
    return getOpenRouterApiKey();
  }
  if (url.includes('api.nvidia.com') || url.includes('/api/nvidia')) {
    return getGenericEndpointApiKey() || getEnvNvidiaApiKey();
  }
  const isLocal = (url.includes('localhost') || url.includes('127.0.0.1')) && !url.includes('/api/nvidia');
  if (isLocal) {
    return getGenericEndpointApiKey() || '';
  }
  return getGenericEndpointApiKey() || getEnvNvidiaApiKey() || getOpenRouterApiKey() || '';
}

export interface ProviderApiErrorInfo {
  status: number;
  message: string;
  isRateLimit: boolean;
  isDailyQuotaExhausted: boolean;
  suggestedAction?: string;
}

export function parseProviderHttpError(status: number, rawDetail: string, url: string): ProviderApiErrorInfo {
  const isRateLimit = status === 429;
  const isDailyQuotaExhausted =
    isRateLimit &&
    (rawDetail.includes('free-models-per-day') ||
      rawDetail.toLowerCase().includes('daily') ||
      rawDetail.toLowerCase().includes('add 10 credits'));

  let message = rawDetail;
  let suggestedAction: string | undefined;

  if (isDailyQuotaExhausted) {
    message = 'OpenRouter daily free-tier limit reached (50/50 requests used today).';
    suggestedAction = 'Switch to Gemini 3.1 Flash Lite or NVIDIA NIM in the model selector, or add credits to OpenRouter to continue.';
  } else if (isRateLimit) {
    if (url.includes('api.nvidia.com')) {
      message = `NVIDIA NIM rate limit exceeded: ${rawDetail}`;
      suggestedAction = 'Wait a moment before retrying, or switch to Gemini 3.1 Flash Lite.';
    } else {
      message = `Rate limit exceeded (HTTP 429): ${rawDetail}`;
      suggestedAction = 'Wait a few seconds before sending another request, or switch model provider.';
    }
  } else if (status === 403 && url.includes('api.nvidia.com')) {
    message = 'NVIDIA NIM Authorization Error (403): Your account lacks Public API Endpoint permissions or the key is not active for chat inference.';
    suggestedAction = 'Verify your API key permissions at build.nvidia.com or switch to Google Gemini.';
  } else if (status === 401) {
    message = `Provider Authentication Error (401): ${rawDetail}`;
    suggestedAction = 'Please verify your API key in Settings or environment variables.';
  }

  return {
    status,
    message,
    isRateLimit,
    isDailyQuotaExhausted,
    suggestedAction,
  };
}

export function formatNetworkErrorMessage(err: unknown, originalUrl: string, targetUrl: string): string {
  if (err instanceof Error && err.name === 'AbortError') {
    return 'Request aborted by user';
  }
  const rawMsg = err instanceof Error ? err.message : String(err);
  const isFailedToFetch = rawMsg.toLowerCase().includes('failed to fetch');

  if (isFailedToFetch) {
    if (originalUrl.includes('api.nvidia.com') || targetUrl.includes('/api/nvidia')) {
      return `Network connection to NVIDIA NIM failed (${originalUrl}). If running locally, please restart your Vite dev server so the /api/nvidia proxy takes effect. Also ensure your network has internet reachability.`;
    }
    const isLocal = originalUrl.includes('localhost') || originalUrl.includes('127.0.0.1');
    if (isLocal) {
      return `Could not connect to local model server (${originalUrl}). Please ensure Ollama or LM Studio is running and accepting connections.`;
    }
    return `Network error connecting to endpoint (${originalUrl}): Failed to fetch. This may be caused by CORS restrictions, ad-blockers, or network reachability.`;
  }

  return `Network error connecting to endpoint (${originalUrl}): ${rawMsg}`;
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
  onChunk?: (chunk: string, parsed: { thinking?: string; content: string; metrics: PerformanceMetrics }) => void;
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
 * Resolves an external API endpoint to a local proxy route if required by browser CORS policy.
 * Specifically, NVIDIA NIM (`https://integrate.api.nvidia.com`) does not supply CORS headers
 * for browser origins, so it is transparently routed through Vite's `/api/nvidia` proxy.
 */
export function resolveProxyUrl(url: string): string {
  if (typeof window !== 'undefined' && url.includes('integrate.api.nvidia.com')) {
    return url.replace(/^https?:\/\/integrate\.api\.nvidia\.com/, '/api/nvidia');
  }
  return url;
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
  const apiKey = resolveApiKeyForEndpoint(url, options.apiKey);

  if (!apiKey && url.includes('openrouter.ai')) {
    throw new Error('OpenRouter API key is required for OpenRouter models. Please configure your OpenRouter API key in Settings (or .env as VITE_OPENROUTER_API_KEY).');
  }

  if (!apiKey && url.includes('api.nvidia.com')) {
    throw new Error('NVIDIA NIM API key is required. Please set NVIDIA_API_KEY in your environment or configure the endpoint key in Settings.');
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

  const targetUrl = resolveProxyUrl(url);
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: options.signal,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    const errMsg = formatNetworkErrorMessage(err, url, targetUrl);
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
    const parsed = parseProviderHttpError(response.status, errorDetail, url);
    const finalMsg = parsed.suggestedAction
      ? `Provider Rate Limit (${response.status}): ${parsed.message} ${parsed.suggestedAction}`
      : `Provider API Error (${response.status}): ${errorDetail}`;
    throw new Error(finalMsg);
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
  let apiCachedTokens: number | undefined;
  let apiOutputTokens: number | undefined;
  let apiTotalTokens: number | undefined;
  let apiReasoningTokens: number | undefined;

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
            const cached = parsed.usage.prompt_tokens_details?.cached_tokens ?? parsed.usage.cached_tokens;
            if (typeof cached === 'number') {
              apiCachedTokens = cached;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              apiOutputTokens = parsed.usage.completion_tokens;
            }
            const reasoning = parsed.usage.completion_tokens_details?.reasoning_tokens;
            if (typeof reasoning === 'number') {
              apiReasoningTokens = reasoning;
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
              cachedTokens: apiCachedTokens,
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
      activeGenMs: Math.round(activeGenSec * 1000),
      reasoningTokens: apiReasoningTokens,
      tokensPerSec: finalTokensPerSecond,
      contextTokens: finalContextTokens,
      cachedTokens: apiCachedTokens,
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
  const apiKey = resolveApiKeyForEndpoint(url, options.apiKey);
  const model = options.model || (isLocal ? 'llama3.2' : 'nvidia/nemotron-3.5-lightning:free');

  if (!apiKey && url.includes('openrouter.ai')) {
    const errorMsg = 'OpenRouter API key is required for OpenRouter models. Please configure your OpenRouter API key in Settings (or .env as VITE_OPENROUTER_API_KEY).';
    agentLogger.error('openAiCompatibleService', errorMsg);
    throw new Error(errorMsg);
  }

  if (!apiKey && url.includes('api.nvidia.com')) {
    const errorMsg = 'NVIDIA NIM API key is required. Please set NVIDIA_API_KEY in your environment or configure the endpoint key in Settings.';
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
    stream: true,
    stream_options: {
      include_usage: true,
    },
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
  let ttftMs: number | undefined;
  const targetUrl = resolveProxyUrl(url);
  let response: Response;
  try {
    response = await fetch(targetUrl, {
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
    const errMsg = formatNetworkErrorMessage(err, url, targetUrl);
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
    const parsed = parseProviderHttpError(response.status, errorDetail, url);
    const finalMsg = parsed.suggestedAction
      ? `Provider Rate Limit (${response.status}): ${parsed.message} ${parsed.suggestedAction}`
      : `Provider API Error (${response.status}): ${errorDetail}`;

    agentLogger.error('openAiCompatibleService', finalMsg, {
      status: response.status,
      errorDetail,
      isDailyQuotaExhausted: parsed.isDailyQuotaExhausted,
    });
    throw new Error(finalMsg);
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
  let apiCachedTokens: number | undefined;
  let apiOutputTokens: number | undefined;
  let apiTotalTokens: number | undefined;
  let apiReasoningTokens: number | undefined;

  const fallbackContextTokens = Math.round(
    messagesPayload.reduce((acc, m) => acc + (typeof m.content === 'string' ? m.content.length : 0), 0) / 4
  );

  interface PartialToolCall {
    index: number;
    id: string;
    name: string;
    arguments: string;
  }
  const toolCallsByIndex = new Map<number, PartialToolCall>();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      sseBuffer += decoder.decode(value, { stream: true });
      const lines = sseBuffer.split('\n');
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
            const cached = parsed.usage.prompt_tokens_details?.cached_tokens ?? parsed.usage.cached_tokens;
            if (typeof cached === 'number') {
              apiCachedTokens = cached;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              apiOutputTokens = parsed.usage.completion_tokens;
            }
            const reasoning = parsed.usage.completion_tokens_details?.reasoning_tokens;
            if (typeof reasoning === 'number') {
              apiReasoningTokens = reasoning;
            }
            if (typeof parsed.usage.total_tokens === 'number') {
              apiTotalTokens = parsed.usage.total_tokens;
            }
          }

          const delta = parsed.choices?.[0]?.delta;
          if (!delta && !parsed.usage) continue;

          if (ttftMs === undefined && (delta?.content || delta?.reasoning_content || delta?.tool_calls)) {
            ttftMs = Math.round(performance.now() - startTime);
          }

          if (delta?.reasoning_content) {
            accumulatedThinking += delta.reasoning_content;
          } else if ((delta as Record<string, unknown>)?.reasoning) {
            accumulatedThinking += (delta as Record<string, unknown>).reasoning as string;
          }

          if (delta?.content) {
            accumulatedContent += delta.content;
            tokenCount += 1;
          }

          if (delta?.tool_calls && Array.isArray(delta.tool_calls)) {
            for (const tcDelta of delta.tool_calls) {
              const idx = tcDelta.index ?? 0;
              let existing = toolCallsByIndex.get(idx);
              if (!existing) {
                existing = {
                  index: idx,
                  id: tcDelta.id || `call-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                  name: tcDelta.function?.name || '',
                  arguments: '',
                };
                toolCallsByIndex.set(idx, existing);
              } else {
                if (tcDelta.id) existing.id = tcDelta.id;
                if (tcDelta.function?.name) existing.name += tcDelta.function.name;
              }
              if (tcDelta.function?.arguments) {
                existing.arguments += tcDelta.function.arguments;
              }
            }
          }

          if (delta?.content || delta?.reasoning_content || (delta as Record<string, unknown>)?.reasoning) {
            const parsedStream = parseOpenAiThinkingAndContent(accumulatedContent, accumulatedThinking);
            const currentDurationMs = Math.round(performance.now() - startTime);
            const outputTokens = apiOutputTokens ?? (tokenCount + Math.round(accumulatedThinking.length / 4));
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
                cachedTokens: apiCachedTokens,
                outputTokens,
                totalTokens: apiTotalTokens ?? (contextTokens + outputTokens),
              },
            });
          }
        } catch {
          // ignore chunk parse errors
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const totalTimeMs = Math.round(performance.now() - startTime);

  const parsedToolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = [];
  const rawToolCalls: OpenAiToolCall[] = [];

  for (const [, item] of Array.from(toolCallsByIndex.entries()).sort((a, b) => a[0] - b[0])) {
    let parsedArgs: Record<string, unknown> = {};
    if (item.arguments.trim()) {
      try {
        parsedArgs = JSON.parse(item.arguments);
      } catch {
        parsedArgs = { _rawArguments: item.arguments };
      }
    }

    parsedToolCalls.push({
      id: item.id,
      name: item.name || 'unknown_tool',
      args: parsedArgs,
    });

    rawToolCalls.push({
      id: item.id,
      type: 'function',
      function: {
        name: item.name || 'unknown_tool',
        arguments: item.arguments,
      },
    });
  }

  const parsedFinal = parseOpenAiThinkingAndContent(accumulatedContent, accumulatedThinking);
  const finalOutputTokens = apiOutputTokens ?? (tokenCount + Math.round(accumulatedThinking.length / 4));
  const finalContextTokens = apiContextTokens ?? fallbackContextTokens;
  const activeGenSec = ttftMs !== undefined && totalTimeMs > ttftMs ? (totalTimeMs - ttftMs) / 1000 : totalTimeMs / 1000;
  const finalTokensPerSecond = activeGenSec > 0.05 && finalOutputTokens > 0 ? Math.round((finalOutputTokens / activeGenSec) * 10) / 10 : undefined;

  const rawMessage: OpenAiMessage = {
    role: 'assistant',
    content: parsedFinal.content || (parsedToolCalls.length > 0 ? null : ''),
    tool_calls: rawToolCalls.length > 0 ? rawToolCalls : undefined,
  };

  agentLogger.api('openAiCompatibleService', 'Received streaming response from provider', {
    hasText: Boolean(parsedFinal.content),
    toolCallsCount: parsedToolCalls.length,
    toolCallNames: parsedToolCalls.map((tc) => tc.name),
    tokensPerSec: finalTokensPerSecond,
    totalTimeMs,
  });

  return {
    content: parsedFinal.content,
    thinking: parsedFinal.thinking,
    toolCalls: parsedToolCalls.length > 0 ? parsedToolCalls : undefined,
    rawMessage,
    metrics: {
      ttftMs: ttftMs ?? totalTimeMs,
      totalTimeMs,
      activeGenMs: Math.round(activeGenSec * 1000),
      reasoningTokens: apiReasoningTokens,
      tokensPerSec: finalTokensPerSecond,
      contextTokens: finalContextTokens,
      cachedTokens: apiCachedTokens,
      outputTokens: finalOutputTokens,
      totalTokens: apiTotalTokens ?? (finalContextTokens + finalOutputTokens),
    },
  };
}
