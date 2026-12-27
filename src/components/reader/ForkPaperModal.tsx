import type React from 'react';
import { useEffect, useState } from 'react';
import { AlertTriangle, FileEdit, Loader2, X } from 'lucide-react';
import type { ForkPreparation } from '../../services/markdownForkService';

export interface ForkPaperModalProps {
  isOpen: boolean;
  preparation: ForkPreparation | null;
  skipNoticeAlreadySet: boolean;
  onClose: () => void;
  onConfirm: (options: {
    copyAssets: boolean;
    dontShowAgain: boolean;
  }) => Promise<void>;
}

export const ForkPaperModal: React.FC<ForkPaperModalProps> = ({
  isOpen,
  preparation,
  skipNoticeAlreadySet,
  onClose,
  onConfirm,
}) => {
  const [copyAssets, setCopyAssets] = useState(true);
  const [dontShowAgain, setDontShowAgain] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCopyAssets(true);
      setDontShowAgain(false);
      setError(null);
      setIsSubmitting(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !preparation) return null;

  const hasAssets = preparation.relativeAssets.length > 0;
  const destinationLabel = preparation.targetDir || 'Workspace root';

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm({
        copyAssets: hasAssets ? copyAssets : false,
        dontShowAgain,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Failed to create editable copy.',
      );
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[var(--vs-bg-backdrop)]/70 backdrop-blur-[2px] flex items-center justify-center z-50 p-4 select-none animate-in fade-in duration-150">
      <dialog
        open
        aria-modal="true"
        aria-labelledby="fork-paper-modal-title"
        className="m-0 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded-xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--vs-border-subtle)] bg-[var(--vs-bg-tabbar)]">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-[var(--vs-accent)]/10 text-[var(--vs-fg-info)]">
              <FileEdit className="w-4 h-4" />
            </div>
            <h3
              id="fork-paper-modal-title"
              className="text-sm font-semibold text-[var(--vs-fg-active)]"
            >
              Create Editable Copy
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-[var(--vs-fg-primary)]">
          <p className="text-[var(--vs-fg-muted)] leading-relaxed">
            The original PDF and its companion Markdown are read-only. Editing
            creates a new standalone paper in your workspace (with its own ID
            and <code className="font-mono">sourceDoi</code> reference).
          </p>

          <div className="p-3 bg-[var(--vs-bg-editor)] border border-[var(--vs-border-subtle)] rounded-lg space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--vs-fg-muted)]">New file</span>
              <span className="font-mono text-[var(--vs-fg-active)] truncate">
                {preparation.suggestedFileName}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--vs-fg-muted)]">Folder</span>
              <span className="font-mono text-[var(--vs-fg-primary)] truncate">
                {destinationLabel}
              </span>
            </div>
          </div>

          {preparation.usedRootFallback && preparation.fallbackReason && (
            <div className="flex items-start space-x-2 p-2.5 rounded-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] text-[var(--vs-fg-primary)]">
              <AlertTriangle className="w-4 h-4 text-[var(--vs-fg-warning)] flex-shrink-0 mt-0.5" />
              <span className="text-[11px] leading-relaxed">
                {preparation.fallbackReason}
              </span>
            </div>
          )}

          {hasAssets && (
            <fieldset className="p-3 border border-[var(--vs-border-subtle)] rounded-lg space-y-2.5">
              <legend className="px-1 text-[11px] font-medium text-[var(--vs-fg-muted)]">
                Related images ({preparation.relativeAssets.length})
              </legend>
              <label className="flex items-start space-x-2 cursor-pointer">
                <input
                  type="radio"
                  name="fork-assets-mode"
                  checked={copyAssets}
                  onChange={() => setCopyAssets(true)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-[var(--vs-fg-active)]">
                    Copy related files into{' '}
                    <code className="font-mono">
                      {preparation.suggestedAssetsDirName}/
                    </code>
                  </span>
                  <span className="text-[11px] text-[var(--vs-fg-muted)]">
                    Rewrites image links so previews work independently.
                  </span>
                </span>
              </label>
              <label className="flex items-start space-x-2 cursor-pointer">
                <input
                  type="radio"
                  name="fork-assets-mode"
                  checked={!copyAssets}
                  onChange={() => setCopyAssets(false)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-[var(--vs-fg-active)]">
                    Copy Markdown file only
                  </span>
                  <span className="text-[11px] text-[var(--vs-fg-muted)]">
                    Relative image links may not render in the copy.
                  </span>
                </span>
              </label>
            </fieldset>
          )}

          {!skipNoticeAlreadySet && (
            <label className="flex items-center space-x-2 cursor-pointer text-[var(--vs-fg-muted)]">
              <input
                type="checkbox"
                checked={dontShowAgain}
                onChange={(e) => setDontShowAgain(e.target.checked)}
              />
              <span>Don't show this notice again</span>
            </label>
          )}

          {error && (
            <div className="p-2.5 rounded border border-[var(--vs-border-separator)] text-[var(--vs-fg-danger)] text-xs">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end space-x-2 px-5 py-3.5 border-t border-[var(--vs-border-subtle)] bg-[var(--vs-bg-tabbar)]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-1.5 text-xs text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] rounded transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={isSubmitting}
            className="flex items-center space-x-1.5 px-4 py-1.5 text-xs font-medium text-[var(--vs-fg-on-accent)] bg-[var(--vs-accent)] hover:opacity-90 disabled:opacity-50 rounded transition-opacity shadow-sm cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Creating...</span>
              </>
            ) : (
              <span>Create Copy</span>
            )}
          </button>
        </div>
      </dialog>
    </div>
  );
};

export default ForkPaperModal;
