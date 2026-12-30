import type { ResolvedModelTarget } from '../../types/agent';
import type { PerformanceMetrics } from '../../types/chat';
import {
  sendGeminiWithTools,
  type GeminiContentMessage,
  type GeminiContentPart,
} from '../../services/geminiService';
import { sendOpenAiCompatibleWithTools } from '../../services/openAiCompatibleService';

// ---------------------------------------------------------------------------
// Single LLM Call (no tools, pure JSON output)
// ---------------------------------------------------------------------------

export async function callLlmForJson(
  prompt: string,
  options: {
    target: ResolvedModelTarget;
    pdfBase64?: string;
    signal?: AbortSignal;
    onThinking?: (delta: string) => void;
  },
): Promise<{
  content: string;
  finishReason?: string;
  metrics?: PerformanceMetrics;
}> {
  const { target } = options;

  const parts: GeminiContentPart[] = [];
  if (options.pdfBase64 && target.provider === 'gemini') {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: options.pdfBase64,
      },
    });
  }
  parts.push({ text: prompt });

  const userMessage: GeminiContentMessage = {
    role: 'user',
    parts,
  };

  let lastDispatchedThinkingLength = 0;
  const handleChunk = (_delta: string, parsed: { thinking?: string }) => {
    if (
      parsed.thinking &&
      parsed.thinking.length > lastDispatchedThinkingLength
    ) {
      const delta = parsed.thinking.slice(lastDispatchedThinkingLength);
      lastDispatchedThinkingLength = parsed.thinking.length;
      options.onThinking?.(delta);
    }
  };

  if (target.provider === 'gemini') {
    const result = await sendGeminiWithTools({
      messages: [userMessage],
      tools: [], // No tools — pure generation
      systemInstruction:
        'You are a structured data extraction engine. Output only valid JSON.',
      apiKey: target.apiKey,
      model: target.modelId,
      signal: options.signal,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      onChunk: handleChunk,
    });
    return {
      content: result.content,
      finishReason: result.finishReason,
      metrics: result.metrics,
    };
  }
  const result = await sendOpenAiCompatibleWithTools({
    target,
    messages: [
      {
        role: 'system' as const,
        content:
          'You are a structured data extraction engine. Output only valid JSON.',
      },
      {
        role: 'user' as const,
        content: prompt,
      },
    ],
    tools: [], // No tools — pure generation
    systemInstruction: undefined,
    signal: options.signal,
    responseFormat: { type: 'json_object' },
    onChunk: handleChunk,
  });
  return {
    content: result.content,
    finishReason: result.finishReason,
    metrics: result.metrics,
  };
}
