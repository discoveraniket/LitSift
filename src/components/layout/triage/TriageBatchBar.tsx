import type React from 'react';
import type { PaperTriageStatus } from '../../../services/paperTriageService';
import { buildTriageBatchActions } from '../../../shell/badges';
import type { ShellTone } from '../../../types/contributions';
import { SHELL_TONE_TEXT_CLASS, ShellIcon } from '../ShellIcon';

interface TriageBatchBarProps {
  selectedCount: number;
  isDeletedView?: boolean;
  onMoveToStatus: (status: PaperTriageStatus) => void;
  onClear: () => void;
}

const HOVER_BG_CLASS: Record<ShellTone, string> = {
  default: 'hover:bg-[#333333]',
  muted: 'hover:bg-[#333333]',
  accent: 'hover:bg-[var(--vs-bg-hover)]',
  success: 'hover:bg-[#2e7d32]/40',
  warning: 'hover:bg-[#f59e0b]/30',
  danger: 'hover:bg-[#ef4444]/30',
  info: 'hover:bg-[#0284c7]/30',
};

export const TriageBatchBar: React.FC<TriageBatchBarProps> = ({
  selectedCount,
  isDeletedView = false,
  onMoveToStatus,
  onClear,
}) => {
  if (selectedCount < 2) return null;

  const actions = buildTriageBatchActions({ isDeletedView, onMoveToStatus });

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-1 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded-full shadow-2xl px-2.5 py-1 text-xs text-[var(--vs-fg-primary)] animate-in fade-in slide-in-from-bottom-2 duration-150">
      <span className="font-mono text-[11px] text-[var(--vs-fg-muted)] pr-1 border-r border-[var(--vs-border-separator)]">
        {selectedCount}
      </span>

      {actions.map((action) => {
        const tone = action.tone || 'default';
        return (
          <button
            key={action.id}
            type="button"
            onClick={action.onClick}
            title={action.label}
            className={`p-1 rounded ${HOVER_BG_CLASS[tone]} ${SHELL_TONE_TEXT_CLASS[tone]} hover:text-white transition-colors cursor-pointer`}
          >
            <ShellIcon name={action.icon} className="w-3.5 h-3.5" />
          </button>
        );
      })}

      <div className="w-[1px] h-3 bg-[#333333] mx-0.5" />

      <button
        type="button"
        onClick={onClear}
        title="Clear Selection"
        className="p-1 rounded hover:bg-[#333333] text-[var(--vs-fg-muted)] hover:text-white transition-colors cursor-pointer"
      >
        <ShellIcon name="x" className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
