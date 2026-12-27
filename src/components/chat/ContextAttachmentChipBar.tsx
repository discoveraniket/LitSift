import type React from 'react';
import { FileText, Table2, File, X, RotateCcw } from 'lucide-react';
import type {
  ContextAttachmentMode,
  StagedContextItem,
} from '../../types/context';
import { formatTokensShort } from '../../services/context/tokenBudget';

interface ContextAttachmentChipBarProps {
  items: StagedContextItem[];
  hasOverrides: boolean;
  onToggleMode: (itemId: string, nextMode: ContextAttachmentMode) => void;
  onExcludeItem: (itemId: string) => void;
  onResetOverrides: () => void;
}

export const ContextAttachmentChipBar: React.FC<
  ContextAttachmentChipBarProps
> = ({
  items,
  hasOverrides,
  onToggleMode,
  onExcludeItem,
  onResetOverrides,
}) => {
  const visibleItems = items.filter((item) => !item.excluded);
  if (visibleItems.length === 0 && !hasOverrides) return null;

  const renderIcon = (kind: StagedContextItem['kind']) => {
    switch (kind) {
      case 'paper':
        return (
          <FileText className="w-3 h-3 text-[var(--vs-fg-info)] shrink-0" />
        );
      case 'grid':
        return (
          <Table2 className="w-3 h-3 text-[var(--vs-fg-success)] shrink-0" />
        );
      default:
        return <File className="w-3 h-3 text-[var(--vs-fg-muted)] shrink-0" />;
    }
  };

  return (
    <div className="thin-scrollbar flex h-8 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden border-b border-[var(--vs-border-subtle)]">
      {visibleItems.map((item) => {
        const isFull = item.mode === 'full';
        const nextMode: ContextAttachmentMode = isFull ? 'reference' : 'full';
        return (
          <div
            key={item.id}
            className={`inline-flex h-6 max-w-[230px] min-w-0 flex-none items-center gap-1.5 rounded border px-1.5 text-[10.5px] transition-colors ${
              isFull
                ? 'bg-[var(--vs-fg-info)]/15 border-[var(--vs-fg-info)]/40 text-[var(--vs-fg-active)]'
                : 'bg-[var(--vs-bg-surface)] border-[var(--vs-border-separator)] text-[var(--vs-fg-muted)]'
            }`}
          >
            {renderIcon(item.kind)}
            <span className="min-w-0 flex-1 truncate" title={item.label}>
              {item.label}
            </span>
            <button
              type="button"
              onClick={() => onToggleMode(item.id, nextMode)}
              title={`Click to switch to ${nextMode === 'full' ? 'Full content' : 'Reference pointer only'}`}
              className={`inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded px-1 text-[9.5px] font-mono leading-none cursor-pointer transition-colors ${
                isFull
                  ? 'bg-[var(--vs-fg-info)]/20 text-[var(--vs-fg-info)] hover:bg-[var(--vs-fg-info)]/30'
                  : 'bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
              }`}
            >
              {isFull
                ? item.estimatedTokens > 0
                  ? `Full · ${formatTokensShort(item.estimatedTokens)}`
                  : 'Full'
                : 'Ref'}
            </button>
            <button
              type="button"
              onClick={() => onExcludeItem(item.id)}
              title="Exclude from prompt context"
              aria-label={`Remove ${item.label} from prompt context`}
              className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[var(--vs-fg-muted)] hover:bg-[var(--vs-bg-hover)] hover:text-[var(--vs-fg-active)] cursor-pointer"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </div>
        );
      })}

      {hasOverrides && (
        <button
          type="button"
          onClick={onResetOverrides}
          title="Restore default model-tier context staging"
          className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 text-[10px] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
};
