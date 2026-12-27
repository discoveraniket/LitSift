import type React from 'react';
import { useState } from 'react';
import { Folder, FolderPlus, X } from 'lucide-react';

interface FolderModalProps {
  mode: 'open' | 'create';
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (folderName: string) => void;
}

export const FolderModal: React.FC<FolderModalProps> = ({
  mode,
  isOpen,
  onClose,
  onSubmit,
}) => {
  const [folderName, setFolderName] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (folderName.trim()) {
      onSubmit(folderName.trim());
      setFolderName('');
      onClose();
    }
  };

  const isCreate = mode === 'create';

  return (
    <div className="fixed inset-0 z-50 bg-[var(--vs-bg-backdrop)]/60 flex items-center justify-center p-4">
      <div className="bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] rounded-lg shadow-2xl max-w-md w-full overflow-hidden select-none">
        {/* Modal Header */}
        <div className="h-10 px-4 bg-[var(--vs-bg-surface)] border-b border-[var(--vs-border-separator)] flex items-center justify-between text-xs font-semibold text-[var(--vs-fg-active)]">
          <div className="flex items-center space-x-2">
            {isCreate ? (
              <FolderPlus className="w-4 h-4 text-[var(--vs-fg-success)]" />
            ) : (
              <Folder className="w-4 h-4 text-[var(--vs-accent)]" />
            )}
            <span>{isCreate ? 'Create New Folder' : 'Open Folder'}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] p-1 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="folder-name"
              className="text-xs text-[var(--vs-fg-primary)]"
            >
              {isCreate
                ? 'Folder / Workspace Name:'
                : 'Select or Enter Folder Path:'}
            </label>
            <input
              id="folder-name"
              type="text"
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder={
                isCreate
                  ? 'e.g. my-research-project'
                  : 'e.g. literature-review-2025'
              }
              className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-accent)] rounded px-3 py-2 text-xs text-[var(--vs-fg-active)] placeholder-[var(--vs-fg-muted)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end space-x-2 pt-2 border-t border-[var(--vs-border-separator)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!folderName.trim()}
              className={`px-4 py-1.5 text-xs font-semibold text-[var(--vs-fg-active)] rounded transition-colors ${
                isCreate
                  ? 'bg-[var(--vs-fg-success)] hover:opacity-90 disabled:opacity-50'
                  : 'bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] disabled:opacity-50'
              }`}
            >
              {isCreate ? 'Create & Open' : 'Open Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
