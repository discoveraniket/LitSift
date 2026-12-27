import type React from 'react';
import { useState } from 'react';
import type { UserTurn } from '../../types/chat';
import {
  Copy,
  Check,
  Trash2,
  FileText,
  Tag,
  BookOpen,
  Table2,
} from 'lucide-react';

interface UserTurnItemProps {
  turn: UserTurn;
  onDelete?: (id: string) => void;
}

export const UserTurnItem: React.FC<UserTurnItemProps> = ({
  turn,
  onDelete,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(turn.prompt || turn.content || '');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const renderContextIcon = (icon?: string) => {
    switch (icon) {
      case 'paper':
        return <BookOpen className="w-3 h-3 text-[var(--vs-fg-info)]" />;
      case 'grid':
        return <Table2 className="w-3 h-3 text-[var(--vs-fg-success)]" />;
      case 'claim':
        return <Tag className="w-3 h-3 text-[var(--vs-fg-reasoning)]" />;
      default:
        return <FileText className="w-3 h-3 text-[var(--vs-fg-success)]" />;
    }
  };

  const textContent = turn.prompt || turn.content || '';

  return (
    <div className="group/turn flex flex-col py-2.5 transition-colors relative font-sans text-xs leading-relaxed border-b border-[var(--vs-border-subtle)] pb-3">
      {/* 1. Header: User Tag on Left, Actions on Right */}
      <div className="flex items-center justify-between text-[var(--vs-fg-muted)] select-none text-[11px] pb-1">
        <div className="flex items-center space-x-1.5 font-medium">
          <span className="text-[var(--vs-fg-primary)] font-semibold">You</span>
        </div>

        {/* Hover Action Controls: Copy & Delete */}
        <div className="opacity-0 group-hover/turn:opacity-100 flex items-center space-x-1 transition-opacity">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy prompt"
            className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer"
          >
            {copied ? (
              <Check className="w-3 h-3 text-green-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(turn.id)}
              title="Delete prompt"
              className="p-1 text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] rounded hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* 2. Prompt Text */}
      <div className="text-[var(--vs-fg-primary)] text-xs font-normal leading-relaxed whitespace-pre-wrap selection:bg-[var(--vs-accent)]/40 selection:text-[var(--vs-fg-active)] select-text">
        {textContent}
      </div>

      {/* 3. Context Mention Pills (@claims, @papers, @files) */}
      {turn.contextPills && turn.contextPills.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-2 select-none">
          {turn.contextPills.map((pill) => (
            <div
              key={pill.id}
              className="inline-flex items-center space-x-1 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded px-1.5 py-0.5 text-[11px] font-mono text-[var(--vs-fg-info)] shadow-sm"
            >
              {renderContextIcon(pill.icon)}
              <span>{pill.label}</span>
              {pill.tokensLabel && (
                <span className="text-[10px] text-[var(--vs-fg-muted)]">
                  · {pill.tokensLabel}
                </span>
              )}
              {pill.mode === 'reference' && (
                <span className="text-[10px] text-[var(--vs-fg-muted)]">
                  · ref
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default UserTurnItem;
