import type React from 'react';
import { useState } from 'react';
import {
  AlertTriangle,
  Trash2,
  X,
  Loader2,
  FileText,
  FileCode,
  Database,
} from 'lucide-react';

interface DeletePaperModalProps {
  isOpen: boolean;
  paperTitle: string;
  paperFileBase: string;
  onClose: () => void;
  onConfirmDelete: (options: { removeFromGrid: boolean }) => Promise<void>;
}

export const DeletePaperModal: React.FC<DeletePaperModalProps> = ({
  isOpen,
  paperTitle,
  paperFileBase,
  onClose,
  onConfirmDelete,
}) => {
  const [removeFromGrid, setRemoveFromGrid] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setIsDeleting(true);
    setError(null);
    try {
      await onConfirmDelete({ removeFromGrid });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 backdrop-blur-[2px] flex items-center justify-center z-50 p-4 select-none animate-in fade-in duration-150">
      <div
        className="bg-[#181818] border border-[#2b2b2b] rounded-xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2b2b2b] bg-[#1c1c1c]">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
              <AlertTriangle className="w-5 h-5 text-rose-500" />
            </div>
            <h3 className="text-sm font-semibold text-white">
              Delete Paper from Workspace
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="p-1 text-[#858585] hover:text-white rounded hover:bg-[#2b2b2b] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 space-y-4 text-xs text-[#cccccc]">
          <p className="text-[#a0a0a0] leading-relaxed">
            Are you sure you want to completely remove this paper? This will
            delete the paper and its companion files from your workspace folder:
          </p>

          {/* Paper Details Card */}
          <div className="p-3 bg-[#202020] border border-[#2d2d2d] rounded-lg space-y-2">
            <div
              className="font-medium text-white truncate text-sm"
              title={paperTitle}
            >
              {paperTitle}
            </div>

            <div className="space-y-1 text-[11px] text-[#888888]">
              <div className="flex items-center space-x-2">
                <FileText className="w-3.5 h-3.5 text-rose-400/80 flex-shrink-0" />
                <span className="truncate font-mono">/{paperFileBase}.pdf</span>
              </div>
              <div className="flex items-center space-x-2">
                <FileCode className="w-3.5 h-3.5 text-blue-400/80 flex-shrink-0" />
                <span className="truncate font-mono">
                  markdown/{paperFileBase}.md
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <Database className="w-3.5 h-3.5 text-emerald-400/80 flex-shrink-0" />
                <span className="truncate font-mono">
                  .litsift/data/ & .litsift/llm/
                </span>
              </div>
            </div>
          </div>

          {/* Grid Checkbox */}
          <label className="flex items-start space-x-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={removeFromGrid}
              onChange={(e) => setRemoveFromGrid(e.target.checked)}
              disabled={isDeleting}
              className="mt-0.5 rounded bg-[#2b2b2b] border-[#444444] text-rose-500 focus:ring-0 focus:ring-offset-0 cursor-pointer"
            />
            <span className="text-[#b0b0b0]">
              Also remove any matching rows for this paper from the Data Grid
            </span>
          </label>

          {error && (
            <div className="p-2.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 px-5 py-3.5 border-t border-[#2b2b2b] bg-[#1a1a1a]">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-3.5 py-1.5 text-xs text-[#b0b0b0] hover:text-white hover:bg-[#2b2b2b] rounded transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDeleting}
            className="flex items-center space-x-1.5 px-4 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-500 active:bg-rose-700 disabled:opacity-50 rounded transition-colors shadow-sm cursor-pointer"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Paper</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
