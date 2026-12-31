import type React from 'react';
import { useEffect, useState } from 'react';
import type { ChatSession } from '../../types/chat';
import { Check, MessageSquare, Trash2, X, Pencil } from 'lucide-react';
import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface ChatHistoryDrawerProps {
  isOpen: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  sessions: ChatSession[];
  activeSessionId: string;
  onSelectSession: (id: string) => void;
  onDeleteSession?: (id: string) => void;
  onRenameSession?: (id: string, newTitle: string) => void;
}

export const ChatHistoryDrawer: React.FC<ChatHistoryDrawerProps> = ({
  isOpen,
  anchorRef,
  onClose,
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
  onRenameSession,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        if (editingId) {
          setEditingId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, editingId]);

  if (!isOpen) return null;

  const handleStartRename = (e: React.MouseEvent, session: ChatSession) => {
    e.stopPropagation();
    setEditingId(session.id);
    setEditTitle(session.title);
  };

  const handleSaveRename = (id: string) => {
    const trimmed = editTitle.trim();
    if (trimmed) {
      onRenameSession?.(id, trimmed);
    }
    setEditingId(null);
  };

  return (
    <FloatingSurface
      isOpen={isOpen}
      anchorRef={anchorRef}
      placement="bottom-end"
      closeOnEscape={false}
      onClose={onClose}
      ariaLabel="Chat History"
      className="w-64 max-w-[calc(100vw-16px)] max-h-[min(340px,calc(100vh-20px))] overflow-hidden flex flex-col text-xs text-[var(--vs-fg-primary)]"
    >
      <div className="px-3 py-2 flex items-center justify-between border-b border-[var(--vs-border-subtle)] bg-[var(--vs-bg-tabbar)]">
        <span className="text-[11px] font-semibold text-[var(--vs-fg-primary)] tracking-tight uppercase">
          Chat History
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer p-0.5"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
        {sessions.map((session) => {
          const isActive = session.id === activeSessionId;
          const isEditing = editingId === session.id;

          return (
            <div
              key={session.id}
              onClick={() => {
                if (!isEditing) {
                  onSelectSession(session.id);
                  onClose();
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isEditing) {
                  e.preventDefault();
                  onSelectSession(session.id);
                  onClose();
                }
              }}
              // biome-ignore lint/a11y/useSemanticElements: this row contains nested rename/delete controls
              role="button"
              tabIndex={isEditing ? -1 : 0}
              className={`flex items-center justify-between p-2 rounded-md cursor-pointer transition-colors text-xs group ${
                isActive
                  ? 'bg-[var(--vs-bg-active)] text-[var(--vs-fg-active)]'
                  : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-tabbar)] hover:text-[var(--vs-fg-active)]'
              }`}
            >
              <div className="flex items-center space-x-2 min-w-0 pr-2 flex-1">
                <MessageSquare className="w-3.5 h-3.5 text-[var(--vs-accent)] flex-shrink-0" />
                {isEditing ? (
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    onBlur={() => handleSaveRename(session.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(session.id);
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    // biome-ignore lint/a11y/noAutofocus: rename begins from an explicit user action
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    className="bg-[var(--vs-bg-surface)] border border-[var(--vs-accent)] rounded px-1.5 py-0.5 text-xs text-[var(--vs-fg-active)] focus:outline-none w-full"
                  />
                ) : (
                  <span className="truncate font-medium text-[11px]">
                    {session.title}
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-1 flex-shrink-0">
                {!isEditing && onRenameSession && (
                  <button
                    type="button"
                    onClick={(e) => handleStartRename(e, session)}
                    title="Rename thread"
                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-[var(--vs-fg-active)] text-[var(--vs-fg-muted)] transition-opacity cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
                {isActive && <Check className="w-3.5 h-3.5 text-sky-400" />}
                {onDeleteSession && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteSession(session.id);
                    }}
                    title="Delete thread"
                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 text-[var(--vs-fg-muted)] transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </FloatingSurface>
  );
};

export default ChatHistoryDrawer;
