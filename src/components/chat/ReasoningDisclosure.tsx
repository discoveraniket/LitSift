import React, { useState, useEffect, useRef } from 'react';
import { ChevronDown, ChevronRight, Brain, Loader2, Copy, Check } from 'lucide-react';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';

interface ReasoningDisclosureProps {
  thinking: string;
  durationMs?: number;
  durationText?: string;
  isStreaming?: boolean;
}

interface ThinkingSegment {
  type: 'main' | 'subagent';
  content: string;
}

function parseThinkingSegments(rawText: string): ThinkingSegment[] {
  if (!rawText.includes(':::subagent')) {
    return [{ type: 'main', content: rawText }];
  }

  const segments: ThinkingSegment[] = [];
  const parts = rawText.split(':::subagent');

  if (parts[0] && parts[0].trim()) {
    segments.push({ type: 'main', content: parts[0].trim() });
  }

  for (let idx = 1; idx < parts.length; idx++) {
    const part = parts[idx];
    const endIdx = part.indexOf(':::');
    if (endIdx !== -1) {
      const subContent = part.slice(0, endIdx).trim();
      if (subContent) {
        segments.push({ type: 'subagent', content: subContent });
      }
      const remainder = part.slice(endIdx + 3).trim();
      if (remainder) {
        segments.push({ type: 'main', content: remainder });
      }
    } else {
      // Unclosed block while actively streaming
      const subContent = part.trim();
      if (subContent) {
        segments.push({ type: 'subagent', content: subContent });
      }
    }
  }

  return segments.length > 0 ? segments : [{ type: 'main', content: rawText }];
}

export const ReasoningDisclosure: React.FC<ReasoningDisclosureProps> = ({
  thinking,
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

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!thinking) return;
    const cleanForCopy = thinking
      .replace(/:::subagent\n?/g, '')
      .replace(/:::\n?/g, '')
      .trim();
    navigator.clipboard.writeText(cleanForCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!thinking && !isStreaming) return null;

  const displayDuration = durationText
    ? durationText
    : durationMs
    ? `${(durationMs / 1000).toFixed(1)}s`
    : undefined;

  const segments = parseThinkingSegments(thinking || 'Formulating epistemic problem decomposition...');

  return (
    <div className="mb-2 text-xs">
      {/* Header Row with Toggle & Quick Copy */}
      <div className="flex items-center space-x-1.5 group/thinking select-none py-0.5">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="flex items-center space-x-1.5 text-[11px] text-[#777777] hover:text-[#cccccc] transition-colors cursor-pointer group"
        >
          {isStreaming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38bdf8]" />
          ) : (
            <Brain className="w-3.5 h-3.5 text-[#38bdf8] group-hover:text-white transition-colors" />
          )}

          <span className="font-normal text-[11px]">
            {isStreaming
              ? 'Thinking & evaluating constraints...'
              : displayDuration
              ? `Thought for ${displayDuration}`
              : 'Epistemic Scrutiny'}
          </span>

          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-[#777777] group-hover:text-white transition-colors" />
          ) : (
            <ChevronRight className="w-3 h-3 text-[#777777] group-hover:text-white transition-colors" />
          )}
        </button>

        {thinking && (
          <button
            type="button"
            onClick={handleCopy}
            title={copied ? 'Copied thinking' : 'Copy thinking'}
            className="opacity-0 group-hover/thinking:opacity-100 p-0.5 text-[#666666] hover:text-[#cccccc] transition-opacity rounded hover:bg-[#252525] cursor-pointer ml-0.5"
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
        <div className="mt-1.5 mb-2 pl-3.5 border-l border-[#2e2e2e] text-[11.5px] leading-relaxed font-sans selection:bg-[#264f78] select-text space-y-2.5">
          {segments.map((seg, sIdx) => (
            <div
              key={sIdx}
              className={
                seg.type === 'subagent'
                  ? 'text-[#a899cf] text-[11.5px] space-y-1.5 [&_*]:!text-[#a899cf] [&_p]:leading-relaxed [&_strong]:!text-[#d4c8f0] [&_code]:!text-[#d4c8f0] [&_em]:!text-[#c4b5e8] [&_span]:!text-[#a899cf] [&_li]:!text-[#a899cf] [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0.5'
                  : 'text-[#8e8e93] text-[11.5px] space-y-1.5 [&_*]:!text-[#8e8e93] [&_p]:leading-relaxed [&_strong]:!text-[#cccccc] [&_code]:!text-[#bbbbbb] [&_em]:!text-[#a8a8ad] [&_span]:!text-[#8e8e93] [&_li]:!text-[#8e8e93] [&_ul]:my-1.5 [&_ol]:my-1.5 [&_li]:my-0.5'
              }
            >
              <MarkdownAndLatexRenderer
                content={seg.content}
                className="space-y-1.5"
              />
            </div>
          ))}
          {isStreaming && (
            <span className="inline-block w-1.5 h-3 ml-1 bg-[#38bdf8] animate-pulse align-middle" />
          )}
        </div>
      )}
    </div>
  );
};

export default ReasoningDisclosure;
