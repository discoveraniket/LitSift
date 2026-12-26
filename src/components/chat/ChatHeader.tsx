import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActionButton, PaneHeader } from '@discoveraniket/workbench-ui';
import { Check, History, Pencil, Plus } from 'lucide-react';
import { buildChatHeaderMenuEntries } from '../../shell/menus';
import { toWorkbenchMenuEntries } from '../layout/workbenchUiAdapters';

interface ChatHeaderProps {
  sessionTitle?: string;
  isHistoryOpen?: boolean;
  onToggleHistory?: () => void;
  onCloseHistory?: () => void;
  historyButtonRef?: React.RefObject<HTMLButtonElement | null>;
  historyDrawer?: React.ReactNode;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onClose: () => void;
  onNewChat?: () => void;
  onRenameTitle?: (newTitle: string) => void;
  onClearThread?: () => void;
  onExportMarkdown?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  sessionTitle = 'New Session',
  isHistoryOpen = false,
  onToggleHistory,
  historyButtonRef,
  historyDrawer,
  isMaximized = false,
  onToggleMaximize,
  onClose,
  onNewChat,
  onRenameTitle,
  onClearThread,
  onExportMarkdown,
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(sessionTitle);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditTitle(sessionTitle);
  }, [sessionTitle]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleCommitRename = () => {
    const trimmed = editTitle.trim();
    if (trimmed && trimmed !== sessionTitle) {
      onRenameTitle?.(trimmed);
    } else {
      setEditTitle(sessionTitle);
    }
    setIsEditing(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleCommitRename();
    } else if (e.key === 'Escape') {
      setEditTitle(sessionTitle);
      setIsEditing(false);
    }
  };

  const titleNode = isEditing ? (
    <div className="flex items-center space-x-1 min-w-0 flex-1">
      <input
        ref={inputRef}
        type="text"
        value={editTitle}
        onChange={(e) => setEditTitle(e.target.value)}
        onBlur={handleCommitRename}
        onKeyDown={handleKeyDown}
        className="bg-[var(--vs-bg-menu)] border border-[var(--vs-accent)] rounded px-1.5 py-0.5 text-xs text-[var(--vs-fg-active)] focus:outline-none w-full max-w-[170px]"
      />
      <ActionButton
        label="Save Title"
        size="sm"
        icon={<Check className="w-3 h-3 text-[var(--vs-fg-success)]" />}
        onClick={handleCommitRename}
      />
    </div>
  ) : (
    <div className="flex items-center space-x-1 min-w-0 group/title">
      <h2
        onDoubleClick={() => setIsEditing(true)}
        title={`${sessionTitle} (Double-click to rename)`}
        className="text-xs font-normal text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] truncate max-w-[190px] cursor-pointer transition-colors tracking-tight"
      >
        {sessionTitle}
      </h2>
      <ActionButton
        label="Rename Thread"
        size="sm"
        icon={<Pencil className="w-2.5 h-2.5" />}
        onClick={() => setIsEditing(true)}
        className="opacity-0 group-hover/title:opacity-100 transition-opacity flex-shrink-0"
      />
    </div>
  );

  const actionsNode = (
    <>
      <ActionButton
        label="New Chat / Thread"
        size="sm"
        icon={<Plus className="w-3.5 h-3.5" />}
        onClick={onNewChat}
      />
      <button
        ref={historyButtonRef}
        type="button"
        onClick={onToggleHistory}
        title="Chat History & Sessions"
        aria-label="Chat History & Sessions"
        aria-expanded={isHistoryOpen}
        aria-pressed={isHistoryOpen || undefined}
        className={`inline-flex items-center justify-center w-[22px] h-[22px] rounded-[var(--vs-radius-sm)] transition-colors cursor-pointer ${
          isHistoryOpen
            ? 'text-[var(--vs-fg-active)] bg-[var(--vs-bg-active)]'
            : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
        }`}
      >
        <History className="w-3.5 h-3.5" />
      </button>
      {historyDrawer}
    </>
  );

  return (
    <PaneHeader
      title={titleNode}
      actions={actionsNode}
      menuItems={toWorkbenchMenuEntries(
        buildChatHeaderMenuEntries({
          onRenameThread: () => setIsEditing(true),
          onExportMarkdown,
          onClearThread,
        }),
      )}
      menuLabel="More Actions"
      isMaximized={isMaximized}
      onToggleMaximize={onToggleMaximize}
      onClose={onClose}
    />
  );
};

export default ChatHeader;
