import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import { FileText, File, Search, Table2 } from 'lucide-react';
import type { ManualContextItem, StagedContextItem } from '../../types/context';

interface AddContextPopoverProps {
  stagedItems: StagedContextItem[];
  availableItems: ManualContextItem[];
  onReenableExcluded: (itemId: string) => void;
  onAddManualItem: (item: ManualContextItem) => void;
  onClose: () => void;
}

export const AddContextPopover: React.FC<AddContextPopoverProps> = ({
  stagedItems,
  availableItems,
  onReenableExcluded,
  onAddManualItem,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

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
    <div
      ref={panelRef}
      className="absolute bottom-full left-0 mb-2 w-72 rounded-md bg-[#1f1f1f] border border-[#333333] shadow-2xl p-2 z-50 text-[11px] font-sans text-[#cccccc] space-y-2"
    >
      <div className="flex items-center space-x-1.5 bg-[#141414] border border-[#303030] rounded px-2 py-1">
        <Search className="w-3 h-3 text-[#666666] shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Attach paper or workspace file..."
          className="w-full bg-transparent text-[11px] text-[#e0e0e0] placeholder-[#666666] focus:outline-none"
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
            className="w-full text-left px-2 py-1 rounded hover:bg-[#2a2d2e] flex items-center space-x-2 cursor-pointer text-[#d4d4d4]"
          >
            {item.kind === 'grid' ? (
              <Table2 className="w-3.5 h-3.5 text-[#4ec9b0] shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#58a6ff] shrink-0" />
            )}
            <span className="truncate flex-1">{item.label}</span>
            <span className="text-[9.5px] text-[#58a6ff] font-mono">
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
            className="w-full text-left px-2 py-1 rounded hover:bg-[#2a2d2e] flex items-center space-x-2 cursor-pointer text-[#cccccc]"
          >
            {item.kind === 'paper' ? (
              <FileText className="w-3.5 h-3.5 text-[#58a6ff] shrink-0" />
            ) : (
              <File className="w-3.5 h-3.5 text-[#9aa0a6] shrink-0" />
            )}
            <span className="truncate flex-1">{item.label}</span>
            <span className="text-[9.5px] text-[#6e7681] font-mono">
              {item.kind === 'paper' ? 'Paper' : 'File'}
            </span>
          </button>
        ))}

        {excludedAuto.length === 0 && addable.length === 0 && (
          <div className="px-2 py-2 text-center text-[#666666] text-[10.5px]">
            No matching workspace items available.
          </div>
        )}
      </div>
    </div>
  );
};
