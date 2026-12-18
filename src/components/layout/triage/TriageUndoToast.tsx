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
    <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 flex items-center space-x-2 bg-[#252526] border border-[#3c3c3c] rounded shadow-xl px-3 py-1.5 text-xs text-[#cccccc] animate-in fade-in slide-in-from-top-2 duration-150">
      <span className="truncate max-w-[180px]">{message}</span>
      <button
        type="button"
        onClick={onUndo}
        className="flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#007acc] hover:bg-[#0062a3] text-white text-[11px] font-medium transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3 h-3" />
        <span>Undo</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        className="text-[#858585] hover:text-white p-0.5 rounded transition-colors"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
