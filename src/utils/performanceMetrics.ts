import type { PerformanceMetrics } from '../types/chat';

/**
 * Computes pure active generation time (ms) for a single metrics snapshot.
 */
export function resolveActiveGenMs(
  metrics: PerformanceMetrics,
  fallbackElapsedMs = 0,
): number {
  if (metrics.activeGenMs !== undefined) return metrics.activeGenMs;
  if (metrics.totalTimeMs !== undefined && metrics.ttftMs !== undefined) {
    return Math.max(0, metrics.totalTimeMs - metrics.ttftMs);
  }
  return metrics.totalTimeMs || fallbackElapsedMs;
}

/**
 * Combines multiple LLM call PerformanceMetrics snapshots (e.g. retries or batch papers)
 * into a single aggregated telemetry summary.
 */
export function aggregatePerformanceMetrics(
  items: Array<PerformanceMetrics | undefined>,
): PerformanceMetrics | undefined {
  const valid = items.filter((m): m is PerformanceMetrics => Boolean(m));
  if (valid.length === 0) return undefined;
  if (valid.length === 1) return { ...valid[0] };

  let ttftMs: number | undefined;
  let totalTimeMs = 0;
  let hasTotalTime = false;
  let activeGenMs = 0;
  let hasActiveGen = false;
  let outputTokens = 0;
  let hasOutputTokens = false;
  let reasoningTokens = 0;
  let hasReasoningTokens = false;
  let contextTokens: number | undefined;
  let cachedTokens = 0;
  let hasCachedTokens = false;
  let totalTokens = 0;
  let hasTotalTokens = false;

  for (const m of valid) {
    if (ttftMs === undefined && m.ttftMs !== undefined) {
      ttftMs = m.ttftMs;
    }
    if (m.totalTimeMs !== undefined) {
      totalTimeMs += m.totalTimeMs;
      hasTotalTime = true;
    }
    const resolvedGen = resolveActiveGenMs(m, 0);
    if (m.activeGenMs !== undefined || m.totalTimeMs !== undefined) {
      activeGenMs += resolvedGen;
      hasActiveGen = true;
    }
    if (m.outputTokens !== undefined) {
      outputTokens += m.outputTokens;
      hasOutputTokens = true;
    }
    if (m.reasoningTokens !== undefined) {
      reasoningTokens += m.reasoningTokens;
      hasReasoningTokens = true;
    }
    if (m.contextTokens !== undefined) {
      contextTokens =
        contextTokens === undefined
          ? m.contextTokens
          : Math.max(contextTokens, m.contextTokens);
    }
    if (m.cachedTokens !== undefined) {
      cachedTokens += m.cachedTokens;
      hasCachedTokens = true;
    }
    if (m.totalTokens !== undefined) {
      totalTokens += m.totalTokens;
      hasTotalTokens = true;
    }
  }

  const tokensPerSec =
    hasOutputTokens && activeGenMs > 0
      ? Number(((outputTokens / activeGenMs) * 1000).toFixed(1))
      : undefined;

  return {
    ...(ttftMs !== undefined ? { ttftMs } : {}),
    ...(hasTotalTime ? { totalTimeMs } : {}),
    ...(hasActiveGen ? { activeGenMs } : {}),
    ...(tokensPerSec !== undefined ? { tokensPerSec } : {}),
    ...(hasOutputTokens ? { outputTokens } : {}),
    ...(hasReasoningTokens ? { reasoningTokens } : {}),
    ...(contextTokens !== undefined ? { contextTokens } : {}),
    ...(hasCachedTokens ? { cachedTokens } : {}),
    ...(hasTotalTokens ? { totalTokens } : {}),
  };
}
