import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen } from 'lucide-react';
import type { WorkspaceRecord } from '../../services/db';
import type { WorkspaceSwitchError } from '../../hooks/useWorkspaceManager';
import { RecentWorkspaceList } from './RecentWorkspaceList';
import { WorkspaceSwitchErrorBanner } from './WorkspaceSwitchErrorBanner';

interface WorkspaceQuickPickProps {
  isOpen: boolean;
  activeWorkspaceId?: string;
  recentWorkspaces: WorkspaceRecord[];
  switchError?: WorkspaceSwitchError | null;
  onClose: () => void;
  onOpenFolder: () => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onRemoveRecent: (workspaceId: string) => void;
  onDismissError?: () => void;
}

export const WorkspaceQuickPick: React.FC<WorkspaceQuickPickProps> = ({
  isOpen,
  activeWorkspaceId,
  recentWorkspaces,
  switchError,
  onClose,
  onOpenFolder,
  onSelectWorkspace,
  onRemoveRecent,
  onDismissError,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filteredRecent = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return recentWorkspaces;
    return recentWorkspaces.filter(
      (record) =>
        record.name.toLowerCase().includes(trimmed) ||
        record.folderName.toLowerCase().includes(trimmed),
    );
  }, [query, recentWorkspaces]);

  const totalItems = 1 + filteredRecent.length;

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [isOpen]);

  useEffect(() => {
    if (activeIndex >= totalItems) {
      setActiveIndex(Math.max(0, totalItems - 1));
    }
  }, [activeIndex, totalItems]);

  if (!isOpen) return null;

  const selectRecent = (workspaceId: string) => {
    if (workspaceId === activeWorkspaceId) {
      onClose();
      return;
    }
    onSelectWorkspace(workspaceId);
  };

  const handleOpenFolder = () => {
    onClose();
    onOpenFolder();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % totalItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + totalItems) % totalItems);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex === 0) {
        handleOpenFolder();
      } else {
        const record = filteredRecent[activeIndex - 1];
        if (record) selectRecent(record.id);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-[var(--vs-bg-backdrop)]/40 flex items-start justify-center pt-10 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <dialog
        open
        aria-label="Open Recent Workspace"
        onKeyDown={handleKeyDown}
        className="static m-0 p-0 w-full max-w-[580px] rounded-md border border-[var(--vs-border-separator)] bg-[var(--vs-bg-menu)] shadow-2xl overflow-hidden text-xs text-[var(--vs-fg-primary)] select-none font-sans"
      >
        {/* Command Input */}
        <div className="p-2 border-b border-[var(--vs-border-separator)] bg-[var(--vs-bg-menu)]">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Select a recent workspace to open (type to filter)"
            aria-label="Filter recent workspaces"
            className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] focus:border-[var(--vs-accent)] rounded px-2.5 py-1.5 text-xs text-[var(--vs-fg-active)] placeholder-[var(--vs-fg-muted)] focus:outline-none"
          />
        </div>

        {/* Inline Switch Error */}
        {switchError && (
          <WorkspaceSwitchErrorBanner
            error={switchError}
            onRemoveRecent={onRemoveRecent}
            onOpenFolder={() => {
              onDismissError?.();
              handleOpenFolder();
            }}
            onDismiss={onDismissError}
            className="mx-2 mt-2"
          />
        )}

        {/* Results */}
        <div className="max-h-[340px] overflow-y-auto py-1">
          <button
            type="button"
            onMouseEnter={() => setActiveIndex(0)}
            onClick={handleOpenFolder}
            className={`w-full px-3 py-1.5 flex items-center gap-2 text-left transition-colors cursor-pointer ${
              activeIndex === 0
                ? 'bg-[var(--vs-accent)]/30 text-[var(--vs-fg-active)]'
                : 'hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-primary)]'
            }`}
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--vs-fg-info)] flex-shrink-0" />
            <span className="font-medium">Open Folder…</span>
          </button>

          <div className="mt-1 border-t border-[var(--vs-border-separator)] pt-1">
            <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--vs-fg-muted)]">
              Recently Opened
            </div>
            {filteredRecent.length === 0 ? (
              <div className="px-3 py-3 text-[11px] text-[var(--vs-fg-muted)]">
                {recentWorkspaces.length === 0
                  ? 'No recent workspaces yet.'
                  : 'No matching recent workspaces.'}
              </div>
            ) : (
              <RecentWorkspaceList
                workspaces={filteredRecent}
                variant="picker"
                activeWorkspaceId={activeWorkspaceId}
                selectedIndex={activeIndex}
                indexOffset={1}
                onHoverIndex={setActiveIndex}
                onSelect={selectRecent}
                onRemove={onRemoveRecent}
              />
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
};
