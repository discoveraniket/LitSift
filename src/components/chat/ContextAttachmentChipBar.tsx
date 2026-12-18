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
        return <FileText className="w-3 h-3 text-[#58a6ff] shrink-0" />;
      case 'grid':
        return <Table2 className="w-3 h-3 text-[#4ec9b0] shrink-0" />;
      default:
        return <File className="w-3 h-3 text-[#9aa0a6] shrink-0" />;
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-1 border-b border-[#323232]/70">
      {visibleItems.map((item) => {
        const isFull = item.mode === 'full';
        const nextMode: ContextAttachmentMode = isFull ? 'reference' : 'full';
        return (
          <div
            key={item.id}
            className={`inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10.5px] border transition-colors max-w-[230px] ${
              isFull
                ? 'bg-[#1c2632] border-[#38bdf8]/40 text-[#d8e6f3]'
                : 'bg-[#1b1b1b] border-[#343434] text-[#9aa0a6]'
            }`}
          >
            {renderIcon(item.kind)}
            <span className="truncate" title={item.label}>
              {item.label}
            </span>
            <button
              type="button"
              onClick={() => onToggleMode(item.id, nextMode)}
              title={`Click to switch to ${nextMode === 'full' ? 'Full content' : 'Reference pointer only'}`}
              className={`px-1 rounded text-[9.5px] font-mono cursor-pointer transition-colors ${
                isFull
                  ? 'bg-[#38bdf8]/20 text-[#7dd3fc] hover:bg-[#38bdf8]/30'
                  : 'bg-[#2a2a2a] text-[#888888] hover:text-[#cccccc]'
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
              className="text-[#777777] hover:text-[#e5e7eb] cursor-pointer ml-0.5"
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
          className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-[10px] text-[#888888] hover:text-[#e0e0e0] hover:bg-[#2b2b2b] cursor-pointer"
        >
          <RotateCcw className="w-2.5 h-2.5" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
};
