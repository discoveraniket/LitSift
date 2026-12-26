import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Minus } from 'lucide-react';
import type { ProvenanceAnchor } from '../../services/provenanceService';

export interface CellEvidenceViewerProps {
  evidence: ProvenanceAnchor;
  onClose: () => void;
  isPdfActive?: boolean;
}

export const CellEvidenceViewer: React.FC<CellEvidenceViewerProps> = ({
  evidence,
  onClose,
  isPdfActive = false,
}) => {
  const pillRef = useRef<HTMLDivElement>(null);
  const expandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [wide, setWide] = useState(false);
  const [copied, setCopied] = useState(false);
  const quoteText =
    typeof evidence.quote === 'string'
      ? evidence.quote
      : evidence.quote?.exact || '';

  // Dismiss on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const handleOutsidePointer = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !pillRef.current?.contains(event.target)
      )
        onClose();
    };
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () =>
      document.removeEventListener('pointerdown', handleOutsidePointer);
  }, [onClose]);

  useEffect(
    () => () => {
      if (expandTimerRef.current) clearTimeout(expandTimerRef.current);
    },
    [],
  );

  const expand = () => {
    if (expanded) return;
    setWide(true);
    expandTimerRef.current = setTimeout(() => setExpanded(true), 180);
  };

  const minimize = () => {
    setExpanded(false);
    setWide(false);
  };

  const copyQuote = async () => {
    try {
      await navigator.clipboard.writeText(quoteText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch (error) {
      console.warn('Could not copy evidence quote:', error);
    }
  };

  if (!quoteText) return null;

  // Stacks cleanly above the PDF pill (bottom-16) when PDF controls are visible,
  // or docks at bottom-5 when reading in markdown mode.
  const positionClass = isPdfActive ? 'bottom-16' : 'bottom-5';

  return (
    <div
      className={`absolute ${positionClass} left-1/2 -translate-x-1/2 z-30 max-w-xl w-[90%] flex justify-center pointer-events-none transition-[bottom] duration-200`}
      aria-live="polite"
    >
      <div
        ref={pillRef}
        className={`group pointer-events-auto relative flex w-fit max-w-[min(88vw,36rem)] items-center gap-2.5 rounded-full bg-[var(--vs-bg-surface)]/95 hover:bg-[var(--vs-bg-menu)] backdrop-blur-md border border-[var(--vs-border-separator)]/90 shadow-[0_8px_30px_rgb(0,0,0,0.6),0_0_16px_rgba(78,201,176,0.12)] ring-1 ring-[var(--vs-fg-success)]/25 px-3.5 py-1.5 text-xs text-[var(--vs-fg-primary)] transition-[width,border-radius] duration-200 select-none animate-in fade-in slide-in-from-bottom-2 cursor-pointer ${wide ? 'max-w-[min(90vw,48rem)]' : ''} ${expanded ? 'rounded-2xl' : ''}`}
      >
        {/* Verbatim quote text */}
        {expanded ? (
          <blockquote className="min-w-0 overflow-y-auto leading-relaxed select-text evidence-scrollbar font-sans pl-1 pr-1 text-zinc-200 w-[min(76vw,42rem)] max-h-[45vh] whitespace-pre-wrap">
            &ldquo;{quoteText}&rdquo;
          </blockquote>
        ) : (
          <button
            type="button"
            onClick={expand}
            aria-expanded={false}
            aria-label="Expand evidence quote"
            className="min-w-0 max-w-[min(70vw,30rem)] h-5 truncate whitespace-nowrap bg-transparent text-left text-zinc-200"
          >
            &ldquo;{quoteText}&rdquo;
          </button>
        )}

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            void copyQuote();
          }}
          aria-label="Copy evidence quote"
          title="Copy quote"
          className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-full text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-all flex-shrink-0"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Minimize control shown only while expanded */}
        {expanded && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              minimize();
            }}
            aria-label="Minimize evidence quote"
            title="Minimize"
            className="p-1 rounded-full text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer flex-shrink-0"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
