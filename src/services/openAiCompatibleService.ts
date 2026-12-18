/**
 * OpenAI-Compatible Provider Client for litsift.
 * Supports standard /v1/chat/completions API with streaming and tool-calling
 * for Ollama, LM Studio, local vLLM, and OpenRouter.
 */

import type { PerformanceMetrics, ThinkingEffort } from '../types/chat';
import type {
  ProviderDialect,
  ResolvedModelTarget,
  ToolDefinition,
} from '../types/agent';
import { agentLogger } from '../agent/telemetry/logger';
import {
  applyThinkingEffortToOpenAiPayload,
  recordStructuredOutputDowngrade,
  resolveLmStudioReasoningCapability,
  resolveStructuredOutputPayload,
  type OpenAiResponseFormatPayload,
} from './providerCapabilities';
import { getStoredThinkingEffort } from './modelConfigService';

export interface ProviderApiErrorInfo {
  status: number;
  message: string;
  isRateLimit: boolean;
  isDailyQuotaExhausted: boolean;
  suggestedAction?: string;
}

export function parseProviderHttpError(
  status: number,
  rawDetail: string,
  dialect: ProviderDialect,
): ProviderApiErrorInfo {
  const isRateLimit = status === 429;
  const isDailyQuotaExhausted =
    isRateLimit &&
    (rawDetail.includes('free-models-per-day') ||
      rawDetail.toLowerCase().includes('daily') ||
      rawDetail.toLowerCase().includes('add 10 credits'));

  let message = rawDetail;
  let suggestedAction: string | undefined;

  if (isDailyQuotaExhausted) {
    message =
      'OpenRouter daily free-tier limit reached (50/50 requests used today).';
    suggestedAction =
      'Switch to Gemini 3.1 Flash Lite or NVIDIA NIM in the model selector, or add credits to OpenRouter to continue.';
  } else if (isRateLimit) {
    if (dialect === 'nvidia') {
      message = `NVIDIA NIM rate limit exceeded: ${rawDetail}`;
      suggestedAction =
        'Wait a moment before retrying, or switch to Gemini 3.1 Flash Lite.';
    } else {
      message = `Rate limit exceeded (HTTP 429): ${rawDetail}`;
      suggestedAction =
        'Wait a few seconds before sending another request, or switch model provider.';
    }
  } else if (status === 403 && dialect === 'nvidia') {
    message =
      'NVIDIA NIM Authorization Error (403): Your account lacks Public API Endpoint permissions or the key is not active for chat inference.';
    suggestedAction =
      'Verify your API key permissions at build.nvidia.com or switch to Google Gemini.';
  } else if (status === 401) {
    message = `Provider Authentication Error (401): ${rawDetail}`;
    suggestedAction =
      'Please verify your API key in Settings or environment variables.';
  }

  return {
    status,
    message,
    isRateLimit,
    isDailyQuotaExhausted,
    suggestedAction,
  };
}

export function formatNetworkErrorMessage(
  err: unknown,
  originalUrl: string,
  targetUrl: string,
  dialect: ProviderDialect,
): string {
  if (err instanceof Error && err.name === 'AbortError') {
    return 'Request aborted by user';
  }
  const rawMsg = err instanceof Error ? err.message : String(err);
  const isFailedToFetch = rawMsg.toLowerCase().includes('failed to fetch');

  if (isFailedToFetch) {
    if (dialect === 'nvidia' || targetUrl.includes('/api/nvidia')) {
      return `Network connection to NVIDIA NIM failed (${originalUrl}). If running locally, please restart your Vite dev server so the /api/nvidia proxy takes effect. Also ensure your network has internet reachability.`;
    }
    if (dialect === 'ollama' || dialect === 'lmstudio') {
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

export interface SendOpenAiWithToolsOptions {
  target: ResolvedModelTarget;
  messages: OpenAiMessage[];
  tools?: ToolDefinition[];
  systemInstruction?: string;
  signal?: AbortSignal;
  temperature?: number;
  thinkingEffort?: ThinkingEffort;
  responseFormat?: OpenAiResponseFormatPayload;
  onChunk?: (
    chunk: string,
    parsed: { thinking?: string; content: string; metrics: PerformanceMetrics },
  ) => void;
}

export interface OpenAiWithToolsResult {
  content: string;
  thinking?: string;
  finishReason?: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }>;
  rawMessage?: OpenAiMessage;
  metrics?: PerformanceMetrics;
}

/**
 * Normalizes a required endpoint base URL (e.g. "http://localhost:11434/v1")
 * into a full `/chat/completions` URL. Throws if missing rather than falling back to localhost.
 */
export function normalizeChatCompletionsUrl(endpointUrl?: string): string {
  const trimmed = endpointUrl?.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error(
      'OpenAI-compatible endpointUrl is required and cannot be empty.',
    );
  }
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
  if (
    typeof window !== 'undefined' &&
    url.includes('integrate.api.nvidia.com')
  ) {
    return url.replace(
      /^https?:\/\/integrate\.api\.nvidia\.com/,
      '/api/nvidia',
    );
  }
  return url;
}

/**
 * Extracts thinking/reasoning content whether emitted via <think> tags or reasoning fields.
 */
export function parseOpenAiThinkingAndContent(
  rawText: string,
  reasoningContent?: string,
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
 * Executes a function-calling step against an OpenAI-compatible endpoint for the ReAct loop
 * or extraction sub-agent using a pre-resolved ResolvedModelTarget.
 */
export async function sendOpenAiCompatibleWithTools(
  options: SendOpenAiWithToolsOptions,
): Promise<OpenAiWithToolsResult> {
  const { target } = options;
  const url = normalizeChatCompletionsUrl(target.endpointUrl);
  const apiKey = target.apiKey;
  const model = target.modelId;
  const dialect = target.dialect;

  if (!apiKey && dialect === 'openrouter') {
    const errorMsg =
      'OpenRouter API key is required for OpenRouter models. Please configure your OpenRouter API key in Settings (or .env as VITE_OPENROUTER_API_KEY).';
    agentLogger.error('openAiCompatibleService', errorMsg);
    throw new Error(errorMsg);
  }

  if (!apiKey && dialect === 'nvidia') {
    const errorMsg =
      'NVIDIA NIM API key is required. Please set NVIDIA_API_KEY in your environment or configure it in Settings.';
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
  const toolsPayload =
    options.tools && options.tools.length > 0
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

  // Capability-driven Thinking & Structured Output Resolution
  const effort = options.thinkingEffort || getStoredThinkingEffort();
  const resolvedReasoningCap =
    dialect === 'lmstudio'
      ? await resolveLmStudioReasoningCapability(
          url,
          model,
          target.reasoningCapability,
        )
      : target.reasoningCapability;
  applyThinkingEffortToOpenAiPayload(
    requestPayload,
    dialect,
    effort,
    resolvedReasoningCap,
  );

  const resolvedResponseFormat =
    !toolsPayload || toolsPayload.length === 0
      ? resolveStructuredOutputPayload({
          dialect,
          endpointUrl: url,
          model,
          effort,
          requestedFormat: options.responseFormat,
        })
      : undefined;
  if (resolvedResponseFormat) {
    requestPayload.response_format = resolvedResponseFormat;
  }

  agentLogger.api(
    'openAiCompatibleService',
    `Sending request to OpenAI-compatible endpoint (${url}, model: ${model})`,
    {
      presetId: target.presetId,
      messageCount: messagesPayload.length,
      toolsProvided: options.tools?.map((t) => t.name),
      thinkingEffort: effort,
      dialect,
    },
  );

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (dialect === 'openrouter') {
    headers['HTTP-Referer'] = 'https://litsift.local';
    headers['X-Title'] = 'litsift';
  }

  const startTime = performance.now();
  let ttftMs: number | undefined;
  const targetUrl = resolveProxyUrl(url);

  const postCompletions = async (
    bodyPayload: Record<string, unknown>,
  ): Promise<Response> => {
    try {
      return await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(bodyPayload),
        signal: options.signal,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        agentLogger.warn('openAiCompatibleService', 'Request aborted by user');
        throw err;
      }
      const errMsg = formatNetworkErrorMessage(err, url, targetUrl, dialect);
      agentLogger.error('openAiCompatibleService', errMsg);
      throw new Error(errMsg);
    }
  };

  let response = await postCompletions(requestPayload);

  if (
    !response.ok &&
    (response.status === 400 || response.status === 422) &&
    requestPayload.response_format
  ) {
    let rejectDetail = '';
    try {
      const errJson = await response.json();
      rejectDetail =
        errJson.error?.message || errJson.message || response.statusText;
    } catch {
      rejectDetail = response.statusText;
    }
    agentLogger.warn(
      'openAiCompatibleService',
      `Endpoint rejected response_format (${response.status}: ${rejectDetail}); caching downgrade and retrying without response_format`,
    );
    recordStructuredOutputDowngrade(url, model);
    requestPayload.response_format = undefined;
    response = await postCompletions(requestPayload);
  }

  if (!response.ok) {
    let errorDetail = '';
    try {
      const errJson = await response.json();
      errorDetail =
        errJson.error?.message || errJson.message || response.statusText;
    } catch {
      errorDetail = response.statusText;
    }
    const parsed = parseProviderHttpError(
      response.status,
      errorDetail,
      dialect,
    );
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
  let finishReason: string | undefined;

  const fallbackContextTokens = Math.round(
    messagesPayload.reduce(
      (acc, m) => acc + (typeof m.content === 'string' ? m.content.length : 0),
      0,
    ) / 4,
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
            const cached =
              parsed.usage.prompt_tokens_details?.cached_tokens ??
              parsed.usage.cached_tokens;
            if (typeof cached === 'number') {
              apiCachedTokens = cached;
            }
            if (typeof parsed.usage.completion_tokens === 'number') {
              apiOutputTokens = parsed.usage.completion_tokens;
            }
            const reasoning =
              parsed.usage.completion_tokens_details?.reasoning_tokens;
            if (typeof reasoning === 'number') {
              apiReasoningTokens = reasoning;
            }
            if (typeof parsed.usage.total_tokens === 'number') {
              apiTotalTokens = parsed.usage.total_tokens;
            }
          }

          const choice = parsed.choices?.[0];
          if (choice?.finish_reason) {
            finishReason = choice.finish_reason;
          }
          const delta = choice?.delta;
          if (!delta && !parsed.usage) continue;

          if (
            ttftMs === undefined &&
            (delta?.content || delta?.reasoning_content || delta?.tool_calls)
          ) {
            ttftMs = Math.round(performance.now() - startTime);
          }

          if (delta?.reasoning_content) {
            accumulatedThinking += delta.reasoning_content;
          } else if ((delta as Record<string, unknown>)?.reasoning) {
            accumulatedThinking += (delta as Record<string, unknown>)
              .reasoning as string;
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
                  id:
                    tcDelta.id ||
                    `call-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                  name: tcDelta.function?.name || '',
                  arguments: '',
                };
                toolCallsByIndex.set(idx, existing);
              } else {
                if (tcDelta.id) existing.id = tcDelta.id;
                if (tcDelta.function?.name)
                  existing.name += tcDelta.function.name;
              }
              if (tcDelta.function?.arguments) {
                existing.arguments += tcDelta.function.arguments;
              }
            }
          }

          if (
            delta?.content ||
            delta?.reasoning_content ||
            (delta as Record<string, unknown>)?.reasoning
          ) {
            const parsedStream = parseOpenAiThinkingAndContent(
              accumulatedContent,
              accumulatedThinking,
            );
            const currentDurationMs = Math.round(performance.now() - startTime);
            const outputTokens =
              apiOutputTokens ??
              tokenCount + Math.round(accumulatedThinking.length / 4);
            const contextTokens = apiContextTokens ?? fallbackContextTokens;
            const activeGenSec =
              ttftMs !== undefined && currentDurationMs > ttftMs
                ? (currentDurationMs - ttftMs) / 1000
                : currentDurationMs / 1000;
            const tokensPerSecond =
              activeGenSec > 0.05 && outputTokens > 0
                ? Math.round((outputTokens / activeGenSec) * 10) / 10
                : undefined;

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
                totalTokens: apiTotalTokens ?? contextTokens + outputTokens,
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

  const parsedToolCalls: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }> = [];
  const rawToolCalls: OpenAiToolCall[] = [];

  for (const [, item] of Array.from(toolCallsByIndex.entries()).sort(
    (a, b) => a[0] - b[0],
  )) {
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

  const parsedFinal = parseOpenAiThinkingAndContent(
    accumulatedContent,
    accumulatedThinking,
  );

  // If a reasoning endpoint returned empty content under structured response_format (e.g. grammar suppressed output),
  // cache the downgrade and retry once without response_format.
  if (
    requestPayload.response_format &&
    !parsedFinal.content.trim() &&
    parsedToolCalls.length === 0 &&
    finishReason !== 'length' &&
    !options.signal?.aborted
  ) {
    agentLogger.warn(
      'openAiCompatibleService',
      'Endpoint returned empty content with response_format; caching downgrade and retrying without response_format',
    );
    recordStructuredOutputDowngrade(url, model);
    return sendOpenAiCompatibleWithTools({
      ...options,
      responseFormat: undefined,
    });
  }
  const finalOutputTokens =
    apiOutputTokens ?? tokenCount + Math.round(accumulatedThinking.length / 4);
  const finalContextTokens = apiContextTokens ?? fallbackContextTokens;
  const activeGenSec =
    ttftMs !== undefined && totalTimeMs > ttftMs
      ? (totalTimeMs - ttftMs) / 1000
      : totalTimeMs / 1000;
  const finalTokensPerSecond =
    activeGenSec > 0.05 && finalOutputTokens > 0
      ? Math.round((finalOutputTokens / activeGenSec) * 10) / 10
      : undefined;

  const rawMessage: OpenAiMessage = {
    role: 'assistant',
    content: parsedFinal.content || (parsedToolCalls.length > 0 ? null : ''),
    tool_calls: rawToolCalls.length > 0 ? rawToolCalls : undefined,
  };

  agentLogger.api(
    'openAiCompatibleService',
    'Received streaming response from provider',
    {
      hasText: Boolean(parsedFinal.content),
      toolCallsCount: parsedToolCalls.length,
      toolCallNames: parsedToolCalls.map((tc) => tc.name),
      finishReason,
      tokensPerSec: finalTokensPerSecond,
      totalTimeMs,
    },
  );

  return {
    content: parsedFinal.content,
    thinking: parsedFinal.thinking,
    finishReason,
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
      totalTokens: apiTotalTokens ?? finalContextTokens + finalOutputTokens,
    },
  };
}
