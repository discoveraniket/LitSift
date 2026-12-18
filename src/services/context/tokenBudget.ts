/**
 * Token Estimation, Context Budgeting, and History Compaction Helpers.
 */

import type { ResolvedModelTarget } from '../../types/agent';
import type { GeminiContentMessage } from '../geminiService';

export interface SafeContextBudget {
  contextWindow: number;
  maxHistoryTokens: number;
  maxAttachmentTokens: number;
  maxExtractionInputTokens: number;
  maxLoopWorkingTokens: number;
}

export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function estimatePdfTokens(sizeBytes: number): number {
  if (!sizeBytes || sizeBytes <= 0) return 0;
  return Math.max(1000, Math.ceil(sizeBytes / 180));
}

export function formatTokensShort(tokens: number): string {
  if (tokens >= 1000) {
    return `${(tokens / 1000).toFixed(1)}k`;
  }
  return `${tokens}`;
}

export function estimateMessageTokens(msg: GeminiContentMessage): number {
  let total = 8; // role/framing overhead
  for (const part of msg.parts || []) {
    if (part.text) {
      total += estimateTextTokens(part.text);
    }
    if (part.inlineData?.data) {
      // Base64 string is ~4/3 of raw byte length
      const approxBytes = Math.floor((part.inlineData.data.length * 3) / 4);
      total += estimatePdfTokens(approxBytes);
    }
    if (part.functionCall) {
      total += estimateTextTokens(JSON.stringify(part.functionCall));
    }
    if (part.functionResponse) {
      total += estimateTextTokens(JSON.stringify(part.functionResponse));
    }
  }
  return total;
}

export function computeSafeContextBudget(
  target: ResolvedModelTarget,
): SafeContextBudget {
  const contextWindow =
    target.contextWindow ?? (target.tier === 'frontier' ? 1_000_000 : 32_768);
  const isFrontier = target.tier === 'frontier';

  return {
    contextWindow,
    maxHistoryTokens: Math.min(
      Math.floor(contextWindow * 0.25),
      isFrontier ? 120_000 : 12_000,
    ),
    maxAttachmentTokens: Math.min(
      Math.floor(contextWindow * 0.45),
      isFrontier ? 200_000 : 16_000,
    ),
    maxExtractionInputTokens: Math.floor(contextWindow * 0.72),
    maxLoopWorkingTokens: Math.min(
      Math.floor(contextWindow * 0.7),
      isFrontier ? 400_000 : 24_000,
    ),
  };
}

/**
 * Keeps the newest conversation turns verbatim within `maxTokens` and collapses
 * older omitted turns into a single compact summary marker.
 */
export function compactHistoryToBudget(
  history: GeminiContentMessage[],
  maxTokens: number,
): { messages: GeminiContentMessage[]; droppedTurns: number } {
  if (history.length === 0) {
    return { messages: [], droppedTurns: 0 };
  }

  const keptReversed: GeminiContentMessage[] = [];
  let runningTokens = 0;

  for (let i = history.length - 1; i >= 0; i--) {
    const msg = history[i];
    const msgTokens = estimateMessageTokens(msg);
    if (keptReversed.length > 0 && runningTokens + msgTokens > maxTokens) {
      break;
    }
    keptReversed.push(msg);
    runningTokens += msgTokens;
  }

  const droppedTurns = history.length - keptReversed.length;
  const kept = keptReversed.reverse();

  if (droppedTurns > 0) {
    kept.unshift({
      role: 'user',
      parts: [
        {
          text: `[Earlier Session Summary: ${droppedTurns} earlier message(s) omitted to stay within the ${formatTokensShort(maxTokens)}-token history budget.]`,
        },
      ],
    });
  }

  return { messages: kept, droppedTurns };
}

/**
 * Prunes verbose `functionResponse` payloads from older iterations inside an active
 * ReAct loop when total working messages exceed `maxLoopTokens`.
 */
export function pruneWorkingLoopMessages(
  messages: GeminiContentMessage[],
  maxLoopTokens: number,
): GeminiContentMessage[] {
  const totalTokens = messages.reduce(
    (sum, m) => sum + estimateMessageTokens(m),
    0,
  );
  if (totalTokens <= maxLoopTokens) {
    return messages;
  }

  let currentTokens = totalTokens;
  // Never prune the last 2 messages (latest model call + latest tool response)
  const pruneLimit = Math.max(0, messages.length - 2);

  return messages.map((msg, idx) => {
    if (idx >= pruneLimit || currentTokens <= maxLoopTokens) {
      return msg;
    }

    const hasFnResponse = msg.parts.some((p) => p.functionResponse);
    if (!hasFnResponse) {
      return msg;
    }

    const updatedParts = msg.parts.map((part) => {
      if (!part.functionResponse) return part;
      const serialized = JSON.stringify(part.functionResponse.response ?? {});
      const origTokens = estimateTextTokens(serialized);
      if (origTokens <= 250) return part;

      currentTokens -= origTokens - 30;
      return {
        functionResponse: {
          ...part.functionResponse,
          response: {
            pruned: true,
            note: `Earlier tool output from "${part.functionResponse.name}" (${formatTokensShort(origTokens)} tokens) pruned from working memory; re-run tool if needed.`,
          },
        },
      };
    });

    return { ...msg, parts: updatedParts };
  });
}
