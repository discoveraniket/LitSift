import type React from 'react';
import { Undo2, Redo2 } from 'lucide-react';
import { useGridHistory } from '../../hooks/useGridHistory';

interface GridHistoryControlsProps {
  className?: string;
  enableShortcuts?: boolean;
}

export const GridHistoryControls: React.FC<GridHistoryControlsProps> = ({
  className = '',
  enableShortcuts = true,
}) => {
  const { canUndo, canRedo, undoDescription, redoDescription, undo, redo } =
    useGridHistory({ enableShortcuts });

  const undoTitle = canUndo
    ? `Undo: ${undoDescription || 'action'} (Ctrl+Z)`
    : 'Nothing to undo (Ctrl+Z)';

  const redoTitle = canRedo
    ? `Redo: ${redoDescription || 'action'} (Ctrl+Y)`
    : 'Nothing to redo (Ctrl+Y)';

  return (
    <div className={`flex items-center space-x-0.5 ${className}`}>
      <button
        type="button"
        onClick={undo}
        disabled={!canUndo}
        title={undoTitle}
        className={`p-1 rounded transition-colors flex items-center justify-center cursor-pointer ${
          canUndo
            ? 'text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] active:bg-[var(--vs-bg-active)]'
            : 'text-[var(--vs-fg-muted)] cursor-not-allowed opacity-50'
        }`}
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={redo}
        disabled={!canRedo}
        title={redoTitle}
        className={`p-1 rounded transition-colors flex items-center justify-center cursor-pointer ${
          canRedo
            ? 'text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] active:bg-[var(--vs-bg-active)]'
            : 'text-[var(--vs-fg-muted)] cursor-not-allowed opacity-50'
        }`}
      >
        <Redo2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
