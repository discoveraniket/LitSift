import React from 'react';
import { PerformanceMetrics } from '../../types/chat';

interface PerformanceMetricsBarProps {
  metrics?: PerformanceMetrics;
  className?: string;
}

export const PerformanceMetricsBar: React.FC<PerformanceMetricsBarProps> = ({ metrics, className = '' }) => {
  if (!metrics || (!metrics.ttftMs && !metrics.totalTimeMs && !metrics.tokensPerSec && !metrics.contextTokens)) {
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

  const parts: string[] = [];

  // 1. Generation Speed (t/s)
  if (metrics.tokensPerSec !== undefined && metrics.tokensPerSec > 0) {
    parts.push(`${metrics.tokensPerSec} t/s`);
  }

  // 2. Time To First Token (ttft)
  if (metrics.ttftMs !== undefined) {
    parts.push(`${metrics.ttftMs}ms ttft`);
  }

  // 3. Overall Time Taken
  if (metrics.totalTimeMs !== undefined) {
    const formattedTime = formatDuration(metrics.totalTimeMs);
    if (formattedTime) parts.push(formattedTime);
  }

  // 4. Context Size (ctx)
  if (metrics.contextTokens !== undefined) {
    parts.push(`${formatTokens(metrics.contextTokens)} ctx`);
  }

  if (parts.length === 0) return null;

  const tooltipParts = [
    metrics.tokensPerSec !== undefined ? `Speed: ${metrics.tokensPerSec} tokens/sec` : null,
    metrics.ttftMs !== undefined ? `TTFT: ${metrics.ttftMs}ms` : null,
    metrics.totalTimeMs !== undefined ? `Total time: ${(metrics.totalTimeMs / 1000).toFixed(2)}s` : null,
    metrics.contextTokens !== undefined ? `Context: ${metrics.contextTokens.toLocaleString()} tokens` : null,
    metrics.outputTokens !== undefined ? `Output: ${metrics.outputTokens.toLocaleString()} tokens` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div
      className={`font-mono text-[10.5px] text-[#666666] tracking-tight select-none flex items-center space-x-1.5 ${className}`}
      title={tooltipParts}
    >
      {parts.map((part, index) => (
        <React.Fragment key={index}>
          {index > 0 && <span className="text-[#444444] select-none">·</span>}
          <span>{part}</span>
        </React.Fragment>
      ))}
    </div>
  );
};

export default PerformanceMetricsBar;
