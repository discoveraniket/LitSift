import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Brain,
  Loader2,
  Copy,
  Check,
} from 'lucide-react';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import type { ThinkingSegment } from '../../types/chat';

interface ReasoningDisclosureProps {
  thinking: string;
  segments?: ThinkingSegment[];
  durationMs?: number;
  durationText?: string;
  isStreaming?: boolean;
}

function serializeSegmentsForCopy(segments: ThinkingSegment[]): string {
  return segments
    .map((seg) => {
      const body = seg.text.trim();
      if (seg.label && body) return `[${seg.label}]\n${body}`;
      if (seg.label) return `[${seg.label}]`;
      return body;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');
}

export const ReasoningDisclosure: React.FC<ReasoningDisclosureProps> = ({
  thinking,
  segments: providedSegments,
  durationMs,
  durationText,
  isStreaming = false,
}) => {
  const [isOpen, setIsOpen] = useState(isStreaming);
  const [copied, setCopied] = useState(false);
  const prevStreamingRef = useRef(isStreaming);

  useEffect(() => {
    if (isStreaming && !prevStreamingRef.current) {
      setIsOpen(true);
    } else if (!isStreaming && prevStreamingRef.current) {
      setIsOpen(false);
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming]);

  const resolvedSegments: ThinkingSegment[] =
    providedSegments && providedSegments.length > 0
      ? providedSegments
      : thinking
        ? [{ source: 'main', text: thinking }]
        : [];

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    const copyText = serializeSegmentsForCopy(resolvedSegments) || thinking;
    if (!copyText) return;
    navigator.clipboard.writeText(copyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (resolvedSegments.length === 0 && !thinking && !isStreaming) return null;

  const displayDuration = durationText
    ? durationText
    : durationMs
      ? `${(durationMs / 1000).toFixed(1)}s`
      : undefined;

  const segments: ThinkingSegment[] =
    resolvedSegments.length > 0
      ? resolvedSegments
      : [
          {
            source: 'main',
            text: 'Formulating epistemic problem decomposition...',
          },
        ];

  return (
    <div className="mb-2 text-xs">
      {/* Header Row with Toggle & Quick Copy */}
      <div className="flex items-center space-x-1.5 group/thinking select-none py-0.5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center space-x-1.5 text-[11px] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-colors cursor-pointer group"
        >
          {isStreaming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--vs-fg-info)]" />
          ) : (
            <Brain className="w-3.5 h-3.5 text-[var(--vs-fg-info)] group-hover:text-[var(--vs-fg-active)] transition-colors" />
          )}

          <span className="font-normal text-[11px]">
            {isStreaming
              ? 'Thinking & evaluating constraints...'
              : displayDuration
                ? `Thought for ${displayDuration}`
                : 'Epistemic Scrutiny'}
          </span>

          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-active)] transition-colors" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-active)] transition-colors" />
          )}
        </button>

        {(thinking || resolvedSegments.length > 0) && (
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? 'Copied thinking' : 'Copy thinking'}
            className="opacity-0 group-hover/thinking:opacity-100 p-0.5 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-opacity rounded hover:bg-[var(--vs-bg-surface)] cursor-pointer ml-0.5"
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        )}
      </div>

      {/* Expandable Thinking Drawer */}
      {isOpen && (
        <div className="mt-1.5 mb-2 pl-3.5 border-l border-[var(--vs-border-subtle)] text-[11.5px] leading-relaxed font-sans selection:bg-[var(--vs-accent)]/40 select-text space-y-2.5">
          {segments.map((seg) => (
            <div
              key={`${seg.source}-${seg.label || 'segment'}-${seg.text.slice(0, 32)}`}
              className={
                seg.source === 'subagent'
                  ? 'text-[var(--vs-fg-reasoning)] text-[11.5px] space-y-1.5 [&_*]:!text-[var(--vs-fg-reasoning)] [&_p]:leading-relaxed [&_strong]:!text-[var(--vs-fg-reasoning)] [&_code]:!text-[var(--vs-fg-reasoning)] [&_em]:!text-[var(--vs-fg-reasoning)] [&_span]:!text-[var(--vs-fg-reasoning)] [&_li]:!text-[var(--vs-fg-reasoning)] [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0.5'
                  : 'text-[var(--vs-fg-muted)] text-[11.5px] space-y-1.5 [&_*]:!text-[var(--vs-fg-muted)] [&_p]:leading-relaxed [&_strong]:!text-[var(--vs-fg-primary)] [&_code]:!text-[var(--vs-fg-primary)] [&_em]:!text-[var(--vs-fg-muted)] [&_span]:!text-[var(--vs-fg-muted)] [&_li]:!text-[var(--vs-fg-muted)] [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0.5'
              }
            >
              {seg.source === 'subagent' && (
                <div className="text-[10px] font-medium uppercase tracking-wider text-[var(--vs-fg-reasoning)] opacity-80">
                  {seg.label || 'Sub-agent'}
                </div>
              )}
              <MarkdownAndLatexRenderer
                content={
                  seg.text.trim() ||
                  (isStreaming ? 'Dispatching sub-agent...' : '')
                }
                className="space-y-1.5"
              />
            </div>
          ))}
          {isStreaming && (
            <span className="inline-block w-1.5 h-3 ml-1 bg-[var(--vs-fg-info)] animate-pulse align-middle" />
          )}
        </div>
      )}
    </div>
  );
};

export default ReasoningDisclosure;
