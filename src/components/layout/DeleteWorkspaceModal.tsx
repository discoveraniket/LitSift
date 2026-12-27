import type React from 'react';
import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';
import type { WorkspaceDeleteMode } from '../../services/workspaceDeletionService';

interface DeleteWorkspaceModalProps {
  isOpen: boolean;
  workspaceName: string;
  folderName: string;
  onClose: () => void;
  onConfirmDelete: (mode: WorkspaceDeleteMode) => Promise<void>;
}

export const DeleteWorkspaceModal: React.FC<DeleteWorkspaceModalProps> = ({
  isOpen,
  workspaceName,
  folderName,
  onClose,
  onConfirmDelete,
}) => {
  const [mode, setMode] = useState<WorkspaceDeleteMode>('data_only');
  const [confirmName, setConfirmName] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode('data_only');
      setConfirmName('');
      setError(null);
      setIsDeleting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const expectedName = workspaceName.trim();
  const requiresTypedConfirm = mode === 'all_contents';
  const canConfirm =
    !isDeleting &&
    (!requiresTypedConfirm || confirmName.trim() === expectedName);

  const handleConfirm = async () => {
    if (!canConfirm) return;
    setIsDeleting(true);
    setError(null);
    try {
      await onConfirmDelete(mode);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[var(--vs-bg-backdrop)]/70 backdrop-blur-[2px] flex items-center justify-center p-4 select-none animate-in fade-in duration-150">
      <section
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-workspace-title"
        className="w-full max-w-lg rounded-xl border border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)]">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400">
              <AlertTriangle className="w-5 h-5 text-rose-500" />
            </div>
            <h2
              id="delete-workspace-title"
              className="text-sm font-semibold text-[var(--vs-fg-active)]"
            >
              Delete Workspace
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded hover:bg-[var(--vs-bg-surface)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <div className="p-5 space-y-4 text-xs text-[var(--vs-fg-primary)]">
          <p className="text-[var(--vs-fg-muted)] leading-relaxed">
            Choose what to delete for{' '}
            <span className="text-[var(--vs-fg-active)] font-medium">
              {workspaceName}
            </span>{' '}
            (
            <span className="font-mono text-[var(--vs-fg-primary)]">
              {folderName}
            </span>
            ). This action cannot be undone.
          </p>

          <div className="space-y-2.5">
            <label
              className={`flex items-start space-x-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                mode === 'data_only'
                  ? 'border-[var(--vs-accent)] bg-[var(--vs-accent)]/10'
                  : 'border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)] hover:border-[var(--vs-border-separator)]'
              }`}
            >
              <input
                type="radio"
                name="delete-workspace-mode"
                value="data_only"
                checked={mode === 'data_only'}
                disabled={isDeleting}
                onChange={() => {
                  setMode('data_only');
                  setError(null);
                }}
                className="mt-0.5 cursor-pointer"
              />
              <div className="space-y-1">
                <div className="text-[var(--vs-fg-active)] font-medium">
                  Remove LitSift Data Only (Recommended)
                </div>
                <div className="text-[11px] text-[var(--vs-fg-muted)] leading-relaxed">
                  Deletes <span className="font-mono">litsift.json</span>, the
                  hidden <span className="font-mono">.litsift/</span> folder
                  (chat, triage, backups, caches), browser records, and removes
                  from Recent.{' '}
                  <span className="text-emerald-400">
                    Your PDFs, Markdown, and CSV files stay intact.
                  </span>
                </div>
              </div>
            </label>

            <label
              className={`flex items-start space-x-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                mode === 'all_contents'
                  ? 'border-rose-500/80 bg-rose-950/30'
                  : 'border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)] hover:border-[var(--vs-border-separator)]'
              }`}
            >
              <input
                type="radio"
                name="delete-workspace-mode"
                value="all_contents"
                checked={mode === 'all_contents'}
                disabled={isDeleting}
                onChange={() => {
                  setMode('all_contents');
                  setError(null);
                }}
                className="mt-0.5 cursor-pointer"
              />
              <div className="space-y-1">
                <div className="text-rose-300 font-medium">
                  Permanently Delete All Contents
                </div>
                <div className="text-[11px] text-[var(--vs-fg-muted)] leading-relaxed">
                  Permanently deletes{' '}
                  <strong className="text-rose-300">
                    every file and subfolder
                  </strong>{' '}
                  inside <span className="font-mono">{folderName}</span> (no OS
                  Trash), plus all LitSift data and Recent entry. Due to browser
                  permissions, the empty root folder itself remains on disk.
                </div>
              </div>
            </label>
          </div>

          {requiresTypedConfirm && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="delete-workspace-confirm-input"
                className="block text-[11px] text-[var(--vs-fg-primary)]"
              >
                Type{' '}
                <span className="font-mono text-[var(--vs-fg-active)] select-text">
                  {expectedName}
                </span>{' '}
                to confirm permanent deletion:
              </label>
              <input
                id="delete-workspace-confirm-input"
                type="text"
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
                disabled={isDeleting}
                placeholder={expectedName}
                className="w-full rounded bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-rose-500 px-2.5 py-1.5 text-xs text-[var(--vs-fg-active)] outline-none"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-2.5 rounded bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs"
            >
              {error}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end space-x-2 px-5 py-3.5 border-t border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)]">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-3.5 py-1.5 text-xs text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] rounded transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={!canConfirm}
            className={`flex items-center space-x-1.5 px-4 py-1.5 text-xs font-medium text-[var(--vs-fg-active)] rounded transition-colors shadow-sm ${
              canConfirm
                ? 'bg-rose-600 hover:bg-rose-500 active:bg-rose-700 cursor-pointer'
                : 'bg-rose-900/50 opacity-50 cursor-not-allowed'
            }`}
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {mode === 'all_contents'
                    ? 'Delete All Contents'
                    : 'Remove LitSift Data'}
                </span>
              </>
            )}
          </button>
        </footer>
      </section>
    </div>
  );
};
