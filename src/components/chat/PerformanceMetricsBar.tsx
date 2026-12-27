import React from 'react';
import type { PerformanceMetrics } from '../../types/chat';

interface PerformanceMetricsBarProps {
  metrics?: PerformanceMetrics;
  className?: string;
}

interface MetricItem {
  id: string;
  label: string;
  tooltip?: string;
}

export const PerformanceMetricsBar: React.FC<PerformanceMetricsBarProps> = ({
  metrics,
  className = '',
}) => {
  if (
    !metrics ||
    (!metrics.ttftMs &&
      !metrics.totalTimeMs &&
      !metrics.tokensPerSec &&
      metrics.contextTokens === undefined)
  ) {
    return null;
  }

  const formatTokens = (tokens?: number) => {
    if (!tokens) return '0';
    if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}k`;
    return `${tokens}`;
  };

  const formatDuration = (ms?: number) => {
    if (ms === undefined) return undefined;
    if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
    return `${ms}ms`;
  };

  const items: MetricItem[] = [];

  // 1. Generation Speed (t/s)
  if (metrics.tokensPerSec !== undefined && metrics.tokensPerSec > 0) {
    items.push({
      id: 'speed',
      label: `${metrics.tokensPerSec} t/s`,
      tooltip: `Speed: ${metrics.tokensPerSec} tokens/sec`,
    });
  }

  // 2. Time To First Token (ttft)
  if (metrics.ttftMs !== undefined) {
    items.push({
      id: 'ttft',
      label: `${metrics.ttftMs}ms ttft`,
      tooltip: `TTFT: ${metrics.ttftMs}ms`,
    });
  }

  // 3. Overall Time Taken
  if (metrics.totalTimeMs !== undefined) {
    const formattedTime = formatDuration(metrics.totalTimeMs);
    if (formattedTime) {
      items.push({
        id: 'time',
        label: formattedTime,
        tooltip: `Total time: ${(metrics.totalTimeMs / 1000).toFixed(2)}s`,
      });
    }
  }

  // 4. Context Size (New_token / total_ctx)
  if (metrics.contextTokens !== undefined) {
    const totalCtx = metrics.contextTokens;
    const cached = metrics.cachedTokens ?? 0;
    const newTokens = Math.max(0, totalCtx - cached);

    items.push({
      id: 'context',
      label: `${formatTokens(newTokens)} / ${formatTokens(totalCtx)} ctx`,
      tooltip: `${cached.toLocaleString()} cached`,
    });
  }

  if (items.length === 0) return null;

  const overallTooltip = [
    metrics.tokensPerSec !== undefined
      ? `Speed: ${metrics.tokensPerSec} tokens/sec`
      : null,
    metrics.ttftMs !== undefined ? `TTFT: ${metrics.ttftMs}ms` : null,
    metrics.totalTimeMs !== undefined
      ? `Total time: ${(metrics.totalTimeMs / 1000).toFixed(2)}s`
      : null,
    metrics.contextTokens !== undefined
      ? `${(metrics.cachedTokens ?? 0).toLocaleString()} cached`
      : null,
    metrics.outputTokens !== undefined
      ? `Output: ${metrics.outputTokens.toLocaleString()} tokens${metrics.reasoningTokens ? ` (${metrics.reasoningTokens} reasoning)` : ''}`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div
      className={`font-mono text-[10.5px] text-[var(--vs-fg-muted)] tracking-tight select-none flex items-center space-x-1.5 ${className}`}
      title={overallTooltip}
    >
      {items.map((item, index) => (
        <React.Fragment key={item.id}>
          {index > 0 && (
            <span className="text-[var(--vs-fg-muted)] select-none">·</span>
          )}
          <span title={item.tooltip}>{item.label}</span>
        </React.Fragment>
      ))}
    </div>
  );
};

export default PerformanceMetricsBar;
