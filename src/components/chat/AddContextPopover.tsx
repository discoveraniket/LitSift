import type React from 'react';
import { useState } from 'react';
import { FileText, File, Search, Table2 } from 'lucide-react';
import type { ManualContextItem, StagedContextItem } from '../../types/context';
import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface AddContextPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  stagedItems: StagedContextItem[];
  availableItems: ManualContextItem[];
  onReenableExcluded: (itemId: string) => void;
  onAddManualItem: (item: ManualContextItem) => void;
  onClose: () => void;
}

export const AddContextPopover: React.FC<AddContextPopoverProps> = ({
  isOpen,
  anchorRef,
  stagedItems,
  availableItems,
  onReenableExcluded,
  onAddManualItem,
  onClose,
}) => {
  const [query, setQuery] = useState('');

  const normalizedQuery = query.trim().toLowerCase();
  const excludedAuto = stagedItems.filter(
    (s) =>
      s.excluded &&
      (!normalizedQuery || s.label.toLowerCase().includes(normalizedQuery)),
  );
  const activeIds = new Set(
    stagedItems.filter((s) => !s.excluded).map((s) => s.id),
  );
  const addable = availableItems.filter(
    (item) =>
      !activeIds.has(item.id) &&
      (!normalizedQuery || item.label.toLowerCase().includes(normalizedQuery)),
  );

  return (
    <FloatingSurface
      isOpen={isOpen}
      anchorRef={anchorRef}
      placement="top-start"
      offset={6}
      onClose={onClose}
      ariaLabel="Add Context"
      className="w-72 max-w-[calc(100vw-16px)] max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain p-2 text-[11px] text-[var(--vs-fg-primary)] space-y-2"
    >
      <div className="flex items-center space-x-1.5 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded px-2 py-1">
        <Search className="w-3 h-3 text-[var(--vs-fg-muted)] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Attach paper or workspace file..."
          className="w-full bg-transparent text-[11px] text-[var(--vs-fg-primary)] placeholder-[var(--vs-fg-muted)] focus:outline-none"
        />
      </div>

      <div className="max-h-52 overflow-y-auto space-y-1">
        {excludedAuto.map((item) => (
          <button
            key={`excluded-${item.id}`}
            type="button"
            onClick={() => {
              onReenableExcluded(item.id);
              onClose();
            }}
            className="w-full text-left px-2 py-1 rounded hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer text-[var(--vs-fg-primary)]"
          >
            {item.kind === 'grid' ? (
              <Table2 className="w-3.5 h-3.5 text-[var(--vs-fg-success)] shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[var(--vs-fg-info)] shrink-0" />
            )}
            <span className="truncate flex-1">{item.label}</span>
            <span className="text-[9.5px] text-[var(--vs-fg-info)] font-mono">
              Re-attach
            </span>
          </button>
        ))}

        {addable.slice(0, 30).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onAddManualItem(item);
              onClose();
            }}
            className="w-full text-left px-2 py-1 rounded hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer text-[var(--vs-fg-primary)]"
          >
            {item.kind === 'paper' ? (
              <FileText className="w-3.5 h-3.5 text-[var(--vs-fg-info)] shrink-0" />
            ) : (
              <File className="w-3.5 h-3.5 text-[var(--vs-fg-muted)] shrink-0" />
            )}
            <span className="truncate flex-1">{item.label}</span>
            <span className="text-[9.5px] text-[var(--vs-fg-muted)] font-mono">
              {item.kind === 'paper' ? 'Paper' : 'File'}
            </span>
          </button>
        ))}

        {excludedAuto.length === 0 && addable.length === 0 && (
          <div className="px-2 py-2 text-center text-[var(--vs-fg-muted)] text-[10.5px]">
            No matching workspace items available.
          </div>
        )}
      </div>
    </FloatingSurface>
  );
};
