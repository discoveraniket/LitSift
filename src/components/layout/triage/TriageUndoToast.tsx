import type React from 'react';
import { RotateCcw, X } from 'lucide-react';

interface TriageUndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export const TriageUndoToast: React.FC<TriageUndoToastProps> = ({
  message,
  onUndo,
  onDismiss,
}) => {
  return (
    <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 flex items-center space-x-2 bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] rounded shadow-xl px-3 py-1.5 text-xs text-[var(--vs-fg-primary)] animate-in fade-in slide-in-from-top-2 duration-150">
      <span className="truncate max-w-[180px]">{message}</span>
      <button
        type="button"
        onClick={onUndo}
        className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] text-[var(--vs-fg-on-accent)] text-[11px] font-medium transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Undo</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] p-0.5 rounded transition-colors"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
