import type React from 'react';
import { Search } from 'lucide-react';
import type { UnifiedPaperItem } from '../../../utils/paperReaderUtils';
import type { PaperTriageStatus } from '../../../services/paperTriageService';
import { TriageAccordionHeader } from './TriageAccordionHeader';
import { TriagePaperRow } from './TriagePaperRow';
import { TriageEmptyDropZone } from './TriageEmptyDropZone';
import type { TocItem } from '../../../utils/tocParser';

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
  return (
    <div
      className={`flex flex-col border-b border-[#242424] last:border-b-0 ${isOpen ? 'flex-1 min-h-0' : 'shrink-0'}`}
    >
      <TriageAccordionHeader
        status={status}
        label={label}
        count={items.length}
        isOpen={isOpen}
        onToggle={onToggle}
        onDrop={onDrop}
      />

      {isOpen && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#141414]/40">
          {/* Title / PMID Filter Input (shows when more than 3 items exist or when searching) */}
          {(items.length > 3 || searchQuery) && (
            <div className="px-2 pb-1.5 pt-1 shrink-0">
              <div className="flex items-center bg-[#1e1e1e] border border-[#333333] focus-within:border-[#007acc] rounded px-2 py-0.5 text-xs text-[#cccccc]">
                <Search className="w-3 h-3 text-[#666666] mr-1.5 shrink-0" />
                <input
                  type="text"
                  placeholder={`Filter ${label.toLowerCase()} (title, PMID)...`}
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="bg-transparent border-none text-[11px] text-white focus:outline-none w-full"
                />
              </div>
            </div>
          )}

          {/* Section Items */}
          <div className="flex-1 min-h-0 overflow-y-auto px-1 py-1">
            {filteredItems.length === 0 ? (
              <TriageEmptyDropZone status={status} onDrop={onDrop} />
            ) : (
              <div className="space-y-0.5">
                {filteredItems.map((item) => {
                  const isExpanded = expandedFile === item.fileBase;
                  const isSelected = selectedIds.has(item.fileBase);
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

                      {/* Inline TOC Sections */}
                      {isExpanded && currentToc.length > 0 && (
                        <div className="pl-6 pr-2 py-1 space-y-0.5 border-l border-[#2e2e2e] ml-3 my-0.5">
                          {currentToc.map((tocItem) => (
                            <div
                              key={tocItem.id}
                              role="button"
                              tabIndex={0}
                              onClick={() => onTocItemClick(tocItem)}
                              onKeyDown={(event) => {
                                if (
                                  event.key === 'Enter' ||
                                  event.key === ' '
                                ) {
                                  event.preventDefault();
                                  onTocItemClick(tocItem);
                                }
                              }}
                              className={`py-0.5 px-1.5 rounded cursor-pointer truncate text-[10.5px] transition-colors ${
                                activeSectionId === tocItem.id
                                  ? 'text-[#58a6ff] bg-[#007acc]/20 font-medium'
                                  : 'text-[#858585] hover:text-white hover:bg-[#252526]'
                              } ${tocItem.level === 3 ? 'pl-3' : ''}`}
                              title={tocItem.title}
                            >
                              {tocItem.pageNumber !== undefined && (
                                <span className="text-[9px] font-mono text-[#666666] mr-1">
                                  p.{tocItem.pageNumber}
                                </span>
                              )}
                              {tocItem.title}
                            </div>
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
      )}
    </div>
  );
};
