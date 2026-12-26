import type React from 'react';
import { useState } from 'react';
import { CollapsibleSection } from '@discoveraniket/workbench-ui';
import { Search } from 'lucide-react';
import { getItemTriageKey } from '../../../hooks/usePaperTriage';
import type { PaperTriageStatus } from '../../../services/paperTriageService';
import type { UnifiedPaperItem } from '../../../utils/paperReaderUtils';
import type { TocItem } from '../../../utils/tocParser';
import { TriageEmptyDropZone } from './TriageEmptyDropZone';
import { TriagePaperRow } from './TriagePaperRow';

interface TriageAccordionSectionProps {
  status: PaperTriageStatus;
  label: string;
  items: UnifiedPaperItem[];
  filteredItems: UnifiedPaperItem[];
  isOpen: boolean;
  onToggle: () => void;
  onDrop: (e: React.DragEvent) => void;
  selectedIds: Set<string>;
  onItemSelect: (
    e: React.MouseEvent,
    item: UnifiedPaperItem,
    list: UnifiedPaperItem[],
  ) => void;
  onItemClick?: (item: UnifiedPaperItem) => void;
  onItemDoubleClick?: (item: UnifiedPaperItem) => void;
  onContextMenu: (e: React.MouseEvent, item: UnifiedPaperItem) => void;
  onDragStart: (e: React.DragEvent, item: UnifiedPaperItem) => void;
  onMoveToStatus: (item: UnifiedPaperItem, status: PaperTriageStatus) => void;
  onPermanentDelete?: (item: UnifiedPaperItem) => void;
  expandedFile: string | null;
  onToggleExpandChevron: (e: React.MouseEvent, item: UnifiedPaperItem) => void;
  tocMap: Record<string, TocItem[]>;
  activeSectionId: string | null;
  onTocItemClick: (item: TocItem) => void;
  editingFileKey: string | null;
  fileRenameDraft: string;
  onRenameDraftChange: (val: string) => void;
  onSaveRename: (item: UnifiedPaperItem) => void;
  onCancelRename: () => void;
  renderItemIcon: (item: UnifiedPaperItem) => React.ReactNode;
  searchQuery: string;
  onSearchChange: (val: string) => void;
}

export const TriageAccordionSection: React.FC<TriageAccordionSectionProps> = ({
  status,
  label,
  items,
  filteredItems,
  isOpen,
  onToggle,
  onDrop,
  selectedIds,
  onItemSelect,
  onItemClick,
  onItemDoubleClick,
  onContextMenu,
  onDragStart,
  onMoveToStatus,
  onPermanentDelete,
  expandedFile,
  onToggleExpandChevron,
  tocMap,
  activeSectionId,
  onTocItemClick,
  editingFileKey,
  fileRenameDraft,
  onRenameDraftChange,
  onSaveRename,
  onCancelRename,
  renderItemIcon,
  searchQuery,
  onSearchChange,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        setIsDragOver(false);
        onDrop(e);
      }}
      className={`flex flex-col border-b border-[var(--vs-border-subtle)] last:border-b-0 transition-colors ${
        isOpen ? 'flex-1 min-h-0 overflow-hidden' : 'shrink-0'
      } ${isDragOver ? 'bg-[var(--vs-accent)]/15 ring-1 ring-inset ring-[var(--vs-accent)]' : ''}`}
    >
      <CollapsibleSection
        title={label}
        badge={items.length}
        open={isOpen}
        onToggle={() => onToggle()}
        bordered={false}
        className={isOpen ? 'flex-1 min-h-0 overflow-hidden' : undefined}
      >
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {(items.length > 3 || searchQuery) && (
            <div className="pb-1.5 shrink-0">
              <div className="flex items-center bg-[var(--vs-bg-editor)] border border-[var(--vs-border-separator)] focus-within:border-[var(--vs-accent)] rounded px-2 py-0.5 text-xs text-[var(--vs-fg-primary)]">
                <Search className="w-3 h-3 text-[var(--vs-fg-muted)] mr-1.5 shrink-0" />
                <input
                  type="text"
                  placeholder={`Filter ${label.toLowerCase()} (title, PMID)...`}
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="bg-transparent border-none text-[11px] text-[var(--vs-fg-active)] focus:outline-none w-full"
                />
              </div>
            </div>
          )}

          <div className="flex-1 min-h-0 overflow-y-auto py-0.5">
            {filteredItems.length === 0 ? (
              <TriageEmptyDropZone status={status} onDrop={onDrop} />
            ) : (
              <div className="space-y-0.5">
                {filteredItems.map((item) => {
                  const isExpanded = expandedFile === item.fileBase;
                  const isSelected = selectedIds.has(getItemTriageKey(item));
                  const isEditing = editingFileKey === item.fileBase;
                  const currentToc = tocMap[item.fileBase] || [];

                  return (
                    <div key={item.id} className="flex flex-col">
                      <div onDoubleClick={() => onItemDoubleClick?.(item)}>
                        <TriagePaperRow
                          item={item}
                          status={status}
                          isSelected={isSelected}
                          isExpanded={isExpanded}
                          isEditing={isEditing}
                          renameDraft={fileRenameDraft}
                          onRenameDraftChange={onRenameDraftChange}
                          onSaveRename={() => onSaveRename(item)}
                          onCancelRename={onCancelRename}
                          onSelect={(e) => {
                            onItemSelect(e, item, filteredItems);
                            if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
                              onItemClick?.(item);
                            }
                          }}
                          onContextMenu={(e) => onContextMenu(e, item)}
                          onToggleExpandChevron={(e) =>
                            onToggleExpandChevron(e, item)
                          }
                          onDragStart={(e) => onDragStart(e, item)}
                          onMoveToStatus={(newStatus) =>
                            onMoveToStatus(item, newStatus)
                          }
                          onPermanentDelete={
                            onPermanentDelete
                              ? () => onPermanentDelete(item)
                              : undefined
                          }
                          renderItemIcon={renderItemIcon}
                        />
                      </div>

                      {isExpanded && currentToc.length > 0 && (
                        <div className="pl-6 pr-2 py-1 space-y-0.5 border-l border-[var(--vs-border-subtle)] ml-3 my-0.5">
                          {currentToc.map((tocItem) => (
                            <button
                              type="button"
                              key={tocItem.id}
                              aria-current={
                                activeSectionId === tocItem.id
                                  ? 'location'
                                  : undefined
                              }
                              onClick={() => onTocItemClick(tocItem)}
                              className={`block w-full text-left bg-transparent py-0.5 px-1.5 rounded cursor-pointer truncate text-[10.5px] transition-colors ${
                                activeSectionId === tocItem.id
                                  ? 'text-[var(--vs-fg-info)] bg-[var(--vs-accent)]/20 font-medium'
                                  : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
                              } ${tocItem.level === 3 ? 'pl-3' : ''}`}
                              title={tocItem.title}
                            >
                              {tocItem.pageNumber !== undefined && (
                                <span className="text-[9px] font-mono opacity-70 mr-1">
                                  p.{tocItem.pageNumber}
                                </span>
                              )}
                              {tocItem.title}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
};
