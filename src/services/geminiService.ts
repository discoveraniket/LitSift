import {
  type ChatMessage,
  DEFAULT_GEMINI_WIRE_MODEL,
  type PerformanceMetrics,
  type ThinkingEffort,
} from '../types/chat';
import type { ToolDefinition } from '../types/agent';
import { agentLogger } from '../agent/telemetry/logger';
import { parseRateLimitDelay, sleepWithSignal } from '../utils/rateLimitUtils';
import {
  getGeminiApiKey,
  getEnvGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  getStoredThinkingEffort,
} from './modelConfigService';
import { DEFAULT_GEMINI_SYSTEM_PROMPT } from '../prompts';

export {
  getGeminiApiKey,
  getEnvGeminiApiKey,
  getStoredGeminiApiKey,
  setStoredGeminiApiKey,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
};

export interface ParsedStreamChunk {
  thinking?: string;
  content: string;
  metrics: PerformanceMetrics;
}

export interface SendMessageOptions {
  apiKey?: string;
  model?: string;
  systemInstruction?: string;
  signal?: AbortSignal;
  thinkingEffort?: ThinkingEffort;
  maxOutputTokens?: number;
  onChunk?: (chunk: string, parsed: ParsedStreamChunk) => void;
}

export interface GeminiContentPart {
  text?: string;
  thought_signature?: string;
  functionCall?: {
    id?: string;
    name: string;
    args: Record<string, unknown>;
    thought_signature?: string;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  inlineData?: {
    mimeType: string;
    data: string;
  };
  [key: string]: unknown;
}

export interface GeminiContentMessage {
  role: 'user' | 'model';
  parts: GeminiContentPart[];
}

export interface SendGeminiWithToolsOptions {
  messages: GeminiContentMessage[];
  tools?: ToolDefinition[];
  systemInstruction?: string;
  apiKey?: string;
  model?: string;
  signal?: AbortSignal;
  thinkingEffort?: ThinkingEffort;
  maxOutputTokens?: number;
  responseMimeType?: 'application/json' | 'text/plain';
  activeCanvas?: {
    title?: string;
    filePath?: string;
    rows?: number;
    columns?: string[];
  };
  onChunk?: (chunk: string, parsed: ParsedStreamChunk) => void;
}

export interface GeminiWithToolsResult {
  content: string;
  thinking?: string;
  finishReason?: string;
  toolCalls?: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }>;
  /** Complete raw parts exactly as returned by Gemini, preserving thought_signature */
  rawModelParts?: GeminiContentPart[];
  metrics?: PerformanceMetrics;
}

export const DEFAULT_MODEL = DEFAULT_GEMINI_WIRE_MODEL;

export function parseThinkingAndContent(rawText: string): {
  thinking?: string;
  content: string;
} {
  const thoughtMatch = rawText.match(
    /<(?:thought|think)>([\s\S]*?)<\/(?:thought|think)>/i,
  );
  if (thoughtMatch) {
    const thinking = thoughtMatch[1].trim();
    const content = rawText
      .replace(/<(?:thought|think)>[\s\S]*?<\/(?:thought|think)>/gi, '')
      .trim();
    return { thinking, content };
  }

  // Handle unclosed <thought> or <think> during live streaming
  const openThoughtMatch = rawText.match(/<(?:thought|think)>([\s\S]*)$/i);
  if (openThoughtMatch) {
    return {
      thinking: openThoughtMatch[1].trim(),
      content: '',
    };
  }

  return { content: rawText };
}

/**
 * Standard Chat Streaming (used for classic conversational interactions)
 */
export async function sendChatMessageToGemini(
  messages: ChatMessage[],
  options: SendMessageOptions = {},
): Promise<{
  content: string;
  thinking?: string;
  metrics: PerformanceMetrics;
}> {
  const apiKey = options.apiKey || getGeminiApiKey();

  if (!apiKey) {
    throw new Error(
      'Gemini API key not found. Please provide GEMINI_API_KEY in your environment or .env file.',
    );
  }

  const rawModel = options.model || DEFAULT_MODEL;
  const model = rawModel === 'auto' ? DEFAULT_GEMINI_WIRE_MODEL : rawModel;

  const contents = messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content }],
    }));

  const effort = options.thinkingEffort || getStoredThinkingEffort();
  const thinkingLevelMap: Record<ThinkingEffort, string> = {
    off: 'MINIMAL',
    none: 'MINIMAL',
    minimal: 'MINIMAL',
    low: 'LOW',
    med: 'MEDIUM',
    medium: 'MEDIUM',
    high: 'HIGH',
    xhigh: 'HIGH',
  };
  const generationConfig: Record<string, unknown> = {
    temperature: 0.7,
    maxOutputTokens: options.maxOutputTokens || 8192,
    thinkingConfig: { thinkingLevel: thinkingLevelMap[effort] || 'MEDIUM' },
  };

  const payload = {
    system_instruction: {
      parts: [
        { text: options.systemInstruction || DEFAULT_GEMINI_SYSTEM_PROMPT },
      ],
    },
    contents,
    generationConfig,
  };

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const startTime = performance.now();
  let ttftMs: number | undefined;

  let response!: Response;
  const MAX_RATE_LIMIT_RETRIES = 2;

  for (
    let rateAttempt = 0;
    rateAttempt <= MAX_RATE_LIMIT_RETRIES;
    rateAttempt++
  ) {
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: options.signal,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      throw new Error(
        `Network error connecting to Gemini API: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (!response.ok) {
      let errorDetail = '';
      try {
        const errJson = await response.json();
        errorDetail = errJson.error?.message || response.statusText;
      } catch {
        errorDetail = response.statusText;
      }

      if (response.status === 429 && rateAttempt < MAX_RATE_LIMIT_RETRIES) {
        const rateInfo = parseRateLimitDelay(errorDetail, rateAttempt);
        const delayMs = rateInfo.retryAfterMs || 15000;
        const delaySec = Math.round(delayMs / 1000);
        agentLogger.warn(
          'geminiService',
          `Gemini rate limit 429 encountered in stream. Backing off for ${delaySec}s before automatic retry ${rateAttempt + 1}/${MAX_RATE_LIMIT_RETRIES}...`,
        );

        options.onChunk?.('', {
          thinking: `[Rate limit reached on Gemini API. Automatically pausing for ${delaySec}s before retrying...]`,
          content: '',
          metrics: { totalTimeMs: Math.round(performance.now() - startTime) },
        });

        await sleepWithSignal(delayMs, options.signal);
        continue;
      }

      throw new Error(`Gemini API Error (${response.status}): ${errorDetail}`);
    }

    break;
  }

  if (!response.body) {
    throw new Error('No response body received from Gemini API');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let accumulatedText = '';
  let buffer = '';
  let apiContextTokens: number | undefined;
  let apiCachedTokens: number | undefined;
  let apiOutputTokens: number | undefined;
  let apiTotalTokens: number | undefined;

  const fallbackContextTokens = Math.round(
    messages.reduce((acc, m) => acc + (m.content ? m.content.length : 0), 0) /
      4,
  );

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      if (ttftMs === undefined) {
        ttftMs = Math.round(performance.now() - startTime);
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;

        const dataStr = trimmed.replace(/^data:\s*/, '');
        if (dataStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(dataStr);

          if (parsed.usageMetadata) {
            if (typeof parsed.usageMetadata.promptTokenCount === 'number') {
              apiContextTokens = parsed.usageMetadata.promptTokenCount;
            }
            if (
              typeof parsed.usageMetadata.cachedContentTokenCount === 'number'
            ) {
              apiCachedTokens = parsed.usageMetadata.cachedContentTokenCount;
            }
            if (typeof parsed.usageMetadata.candidatesTokenCount === 'number') {
              apiOutputTokens = parsed.usageMetadata.candidatesTokenCount;
            }
            if (typeof parsed.usageMetadata.totalTokenCount === 'number') {
              apiTotalTokens = parsed.usageMetadata.totalTokenCount;
            }
          }

          const chunk = parsed.candidates?.[0]?.content?.parts?.[0]?.text;
          if (chunk) {
            accumulatedText += chunk;
            const parsedChunk = parseThinkingAndContent(accumulatedText);
            const currentDurationMs = Math.round(performance.now() - startTime);
            const outputTokens =
              apiOutputTokens ?? Math.round(accumulatedText.length / 4);
            const contextTokens = apiContextTokens ?? fallbackContextTokens;
            const activeGenSec =
              ttftMs !== undefined && currentDurationMs > ttftMs
                ? (currentDurationMs - ttftMs) / 1000
                : currentDurationMs / 1000;
            const tokensPerSec =
              activeGenSec > 0.05 && outputTokens > 0
                ? Math.round((outputTokens / activeGenSec) * 10) / 10
                : 0;

            if (options.onChunk) {
              options.onChunk(chunk, {
                thinking: parsedChunk.thinking,
                content: parsedChunk.content,
                metrics: {
                  ttftMs,
                  totalTimeMs: currentDurationMs,
                  tokensPerSec,
                  contextTokens,
                  cachedTokens: apiCachedTokens,
                  outputTokens,
                  totalTokens: apiTotalTokens,
                },
              });
            }
          }
        } catch {
          // Ignore partial SSE lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const totalTimeMs = Math.round(performance.now() - startTime);
  const finalOutputTokens =
    apiOutputTokens ?? Math.round(accumulatedText.length / 4);
  const finalContextTokens = apiContextTokens ?? fallbackContextTokens;
  const activeGenSec =
    ttftMs !== undefined && totalTimeMs > ttftMs
      ? (totalTimeMs - ttftMs) / 1000
      : totalTimeMs / 1000;
  const finalTokensPerSec =
    activeGenSec > 0.05 && finalOutputTokens > 0
      ? Math.round((finalOutputTokens / activeGenSec) * 10) / 10
      : 0;

  const finalParsed = parseThinkingAndContent(accumulatedText);

  return {
    content: finalParsed.content || accumulatedText,
    thinking: finalParsed.thinking,
    metrics: {
      ttftMs: ttftMs ?? totalTimeMs,
      totalTimeMs,
      tokensPerSec: finalTokensPerSec,
      contextTokens: finalContextTokens,
      cachedTokens: apiCachedTokens,
      outputTokens: finalOutputTokens,
      totalTokens: apiTotalTokens ?? finalContextTokens + finalOutputTokens,
    },
  };
}

/**
 * Executes a function-calling enabled step with Google Gemini for the Agent Loop.
 */
export async function sendGeminiWithTools(
  options: SendGeminiWithToolsOptions,
): Promise<GeminiWithToolsResult> {
  const apiKey = options.apiKey || getGeminiApiKey();

  if (!apiKey) {
    throw new Error(
      'Gemini API key not found. Please configure GEMINI_API_KEY in your environment.',
    );
  }

  const rawModel = options.model || DEFAULT_MODEL;
  const model = rawModel === 'auto' ? DEFAULT_GEMINI_WIRE_MODEL : rawModel;

  // Build tools declaration
  const toolsPayload =
    options.tools && options.tools.length > 0
      ? [
          {
            function_declarations: options.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: t.parameters,
            })),
          },
        ]
      : undefined;

  // Use neutral baseline system prompt unless caller provided a custom instruction
  const systemText = options.systemInstruction || DEFAULT_GEMINI_SYSTEM_PROMPT;

  const effort = options.thinkingEffort || getStoredThinkingEffort();
  const generationConfig: Record<string, unknown> = {
    temperature: 0.6,
    maxOutputTokens: options.maxOutputTokens || 8192,
  };

  if (
    options.responseMimeType &&
    (!toolsPayload || toolsPayload.length === 0)
  ) {
    generationConfig.responseMimeType = options.responseMimeType;
  }

  // Configure thinkingLevel for Gemini 3+ models
  const thinkingLevelMap: Record<ThinkingEffort, string> = {
    off: 'MINIMAL',
    none: 'MINIMAL',
    minimal: 'MINIMAL',
    low: 'LOW',
    med: 'MEDIUM',
    medium: 'MEDIUM',
    high: 'HIGH',
    xhigh: 'HIGH',
  };
  generationConfig.thinkingConfig = {
    thinkingLevel: thinkingLevelMap[effort] || 'MEDIUM',
  };

  const payload: Record<string, unknown> = {
    system_instruction: {
      parts: [{ text: systemText }],
    },
    contents: options.messages,
    generationConfig,
  };

  if (toolsPayload) {
    payload.tools = toolsPayload;
  }

  agentLogger.api('geminiService', `Sending request to Gemini (${model})`, {
    messageCount: options.messages.length,
    toolsProvided: options.tools?.map((t) => t.name),
    thinkingEffort: effort,
  });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`;

  const startTime = performance.now();
  let response!: Response;
  const MAX_RATE_LIMIT_RETRIES = 2;

  for (
    let rateAttempt = 0;
    rateAttempt <= MAX_RATE_LIMIT_RETRIES;
    rateAttempt++
  ) {
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: options.signal,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        agentLogger.warn('geminiService', 'Request aborted by user');
        throw err;
      }
      const errMsg = `Network error calling Gemini: ${err instanceof Error ? err.message : String(err)}`;
      agentLogger.error('geminiService', errMsg);
      throw new Error(errMsg);
    }

    if (!response.ok) {
      let errorDetail = '';
      try {
        const errJson = await response.json();
        errorDetail = errJson.error?.message || response.statusText;
      } catch {
        errorDetail = response.statusText;
      }

      // Check for rate limit / 429 quota exhaustion with automated backoff
      if (response.status === 429 && rateAttempt < MAX_RATE_LIMIT_RETRIES) {
        const rateInfo = parseRateLimitDelay(errorDetail, rateAttempt);
        const delayMs = rateInfo.retryAfterMs || 15000;
        const delaySec = Math.round(delayMs / 1000);
        agentLogger.warn(
          'geminiService',
          `Gemini rate limit 429 encountered. Backing off for ${delaySec}s before automatic retry ${rateAttempt + 1}/${MAX_RATE_LIMIT_RETRIES}...`,
        );

        // Push visual thinking status to UI stream if onChunk is listening
        options.onChunk?.('', {
          thinking: `[Rate limit reached on Gemini API. Automatically pausing for ${delaySec}s before retrying request...]`,
          content: '',
          metrics: { totalTimeMs: Math.round(performance.now() - startTime) },
        });

        await sleepWithSignal(delayMs, options.signal);
        continue;
      }

      const errorMsg = `Gemini API Error (${response.status}): ${errorDetail}`;
      agentLogger.error('geminiService', errorMsg, {
        status: response.status,
        errorDetail,
      });
      throw new Error(errorMsg);
    }

    break;
  }

  if (!response.body) {
    throw new Error('No response body received from Gemini API');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let accumulatedText = '';
  let accumulatedThoughtText = '';
  let accumulatedContentText = '';
  let buffer = '';
  let ttftMs: number | undefined;
  let apiContextTokens: number | undefined;
  let apiCachedTokens: number | undefined;
  let apiOutputTokens: number | undefined;
  let apiTotalTokens: number | undefined;

  const fallbackContextTokens = Math.round(
    options.messages.reduce(
      (acc, m) =>
        acc +
        m.parts.reduce(
          (pAcc, p) =>
            pAcc +
            (p.text ? p.text.length : 0) +
            (p.functionResponse
              ? JSON.stringify(p.functionResponse).length
              : 0),
          0,
        ),
      0,
    ) / 4,
  );

  const toolCalls: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }> = [];
  const rawModelParts: GeminiContentPart[] = [];
  let finishReason: string | undefined;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      if (ttftMs === undefined) {
        ttftMs = Math.round(performance.now() - startTime);
      }

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;

        const dataStr = trimmed.replace(/^data:\s*/, '');
        if (dataStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(dataStr);

          if (parsed.usageMetadata) {
            if (typeof parsed.usageMetadata.promptTokenCount === 'number') {
              apiContextTokens = parsed.usageMetadata.promptTokenCount;
            }
            if (
              typeof parsed.usageMetadata.cachedContentTokenCount === 'number'
            ) {
              apiCachedTokens = parsed.usageMetadata.cachedContentTokenCount;
            }
            if (typeof parsed.usageMetadata.candidatesTokenCount === 'number') {
              apiOutputTokens = parsed.usageMetadata.candidatesTokenCount;
            }
            if (typeof parsed.usageMetadata.totalTokenCount === 'number') {
              apiTotalTokens = parsed.usageMetadata.totalTokenCount;
            }
          }

          const candidate = parsed.candidates?.[0];
          if (candidate?.finishReason) {
            finishReason = candidate.finishReason;
          }
          const parts: GeminiContentPart[] = candidate?.content?.parts || [];

          for (const part of parts) {
            if (part.functionCall) {
              toolCalls.push({
                id:
                  (part.functionCall.id as string) ||
                  `call-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                name: part.functionCall.name,
                args: (part.functionCall.args as Record<string, unknown>) || {},
              });
              rawModelParts.push(part);
            }

            if (part.text) {
              if (part.thought === true) {
                accumulatedThoughtText += part.text;
              } else {
                accumulatedContentText += part.text;
              }
              accumulatedText += part.text;

              const currentDurationMs = Math.round(
                performance.now() - startTime,
              );
              const outputTokens =
                apiOutputTokens ?? Math.round(accumulatedText.length / 4);
              const contextTokens = apiContextTokens ?? fallbackContextTokens;
              const activeGenSec =
                ttftMs !== undefined && currentDurationMs > ttftMs
                  ? (currentDurationMs - ttftMs) / 1000
                  : currentDurationMs / 1000;
              const tokensPerSec =
                activeGenSec > 0.05 && outputTokens > 0
                  ? Math.round((outputTokens / activeGenSec) * 10) / 10
                  : 0;

              const parsedChunk = parseThinkingAndContent(
                accumulatedContentText || accumulatedText,
              );
              const thinkingCombined =
                (
                  accumulatedThoughtText +
                  (parsedChunk.thinking
                    ? (accumulatedThoughtText ? '\n' : '') +
                      parsedChunk.thinking
                    : '')
                ).trim() || undefined;

              if (options.onChunk) {
                options.onChunk(part.text, {
                  thinking: thinkingCombined,
                  content: parsedChunk.content,
                  metrics: {
                    ttftMs,
                    totalTimeMs: currentDurationMs,
                    tokensPerSec,
                    contextTokens,
                    cachedTokens: apiCachedTokens,
                    outputTokens,
                    totalTokens: apiTotalTokens,
                  },
                });
              }
            }
          }
        } catch {
          // Ignore partial SSE lines
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  const totalTimeMs = Math.round(performance.now() - startTime);
  const finalOutputTokens =
    apiOutputTokens ?? Math.round(accumulatedText.length / 4);
  const finalContextTokens = apiContextTokens ?? fallbackContextTokens;
  const activeGenSec =
    ttftMs !== undefined && totalTimeMs > ttftMs
      ? (totalTimeMs - ttftMs) / 1000
      : totalTimeMs / 1000;
  const finalTokensPerSec =
    activeGenSec > 0.05 && finalOutputTokens > 0
      ? Math.round((finalOutputTokens / activeGenSec) * 10) / 10
      : 0;

  const finalParsed = parseThinkingAndContent(
    accumulatedContentText || accumulatedText,
  );
  const finalThinking =
    (
      accumulatedThoughtText +
      (finalParsed.thinking
        ? (accumulatedThoughtText ? '\n' : '') + finalParsed.thinking
        : '')
    ).trim() || undefined;

  // Ensure rawModelParts contains the accumulated text part if present
  if (accumulatedText.trim().length > 0) {
    rawModelParts.unshift({ text: finalParsed.content || accumulatedText });
  }

  agentLogger.api('geminiService', 'Received streaming response from Gemini', {
    hasText: Boolean(finalParsed.content),
    toolCallsCount: toolCalls.length,
    toolCallNames: toolCalls.map((tc) => tc.name),
    finishReason,
    tokensPerSec: finalTokensPerSec,
    totalTimeMs,
  });

  return {
    content: finalParsed.content,
    thinking: finalThinking,
    finishReason,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    rawModelParts: rawModelParts.length > 0 ? rawModelParts : undefined,
    metrics: {
      ttftMs: ttftMs ?? totalTimeMs,
      totalTimeMs,
      tokensPerSec: finalTokensPerSec,
      contextTokens: finalContextTokens,
      cachedTokens: apiCachedTokens,
      outputTokens: finalOutputTokens,
      totalTokens: apiTotalTokens ?? finalContextTokens + finalOutputTokens,
    },
  };
}
