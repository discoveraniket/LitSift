import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { type ProvenanceAnchor } from '../../services/provenanceService';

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
  const quoteText = typeof evidence.quote === 'string' 
    ? evidence.quote 
    : (evidence.quote?.exact || '');

  // Dismiss on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!quoteText) return null;

  // Stacks cleanly above the PDF pill (bottom-16) when PDF controls are visible,
  // or docks at bottom-5 when reading in markdown mode.
  const positionClass = isPdfActive ? 'bottom-16' : 'bottom-5';

  return (
    <div 
      className={`absolute ${positionClass} left-1/2 -translate-x-1/2 z-30 max-w-xl w-[90%] flex justify-center pointer-events-none transition-[bottom] duration-200`}
      aria-live="polite"
    >
      <div className="pointer-events-auto relative flex items-center gap-2.5 rounded-2xl sm:rounded-full bg-[#1e1e20]/90 hover:bg-[#1e1e20]/98 backdrop-blur-md border border-[#38383a]/90 shadow-[0_8px_30px_rgb(0,0,0,0.6),0_0_16px_rgba(78,201,176,0.12)] ring-1 ring-[#4ec9b0]/25 px-3.5 py-1.5 text-xs text-[#cccccc] transition-all duration-200 select-none animate-in fade-in slide-in-from-bottom-2">
        {/* Verbatim quote text */}
        <blockquote className="flex-1 max-h-[4.5em] overflow-y-auto leading-relaxed select-text evidence-scrollbar font-sans pl-1 pr-1 text-zinc-200">
          &ldquo;{quoteText}&rdquo;
        </blockquote>

        {/* Minimal hairline divider matching PDF pill */}
        <div className="h-3.5 w-[1px] bg-[#38383a] flex-shrink-0" />

        {/* Close button matching PDF pill icon buttons */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss evidence quote (Esc)"
          title="Dismiss (Esc)"
          className="p-1 rounded-full text-[#8b949e] hover:text-[#f0f6fc] hover:bg-[#333336] transition-colors cursor-pointer flex-shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
