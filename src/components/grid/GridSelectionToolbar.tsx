import React, { useState, useRef, useEffect } from 'react';
import { Columns, Split, Trash2, X, Edit2, Merge, Check, RotateCcw, Copy, Compass, Pin } from 'lucide-react';
import { ProvenanceAnchor, provenanceService } from '../../services/provenanceService';

export interface ActiveCellInfo {
  rowId: string;
  colId: string;
  colName: string;
  value: string;
  provenance?: ProvenanceAnchor;
}

interface GridSelectionToolbarProps {
  selectedRowIds: Set<string>;
  selectedColIds: Set<string>;
  hasAgentDiff?: boolean;
  activeCell?: ActiveCellInfo | null;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onUpdateActiveCellValue?: (rowId: string, colId: string, value: string) => void;
  onClearActiveCell?: () => void;
  onAcceptAgentDiff?: () => void;
  onRejectAgentDiff?: () => void;
  onSplitRow?: (rowId: string) => void;
  onMergeRows?: () => void;
  onOpenMergeColumnsModal?: () => void;
  onDeleteSelectedRows?: () => void;
  onRenameColumn?: (colId: string) => void;
  onDeleteSelectedColumns?: (colIds: string[]) => void;
  onClearSelection: () => void;
}

export const GridSelectionToolbar: React.FC<GridSelectionToolbarProps> = ({
  selectedRowIds,
  selectedColIds,
  hasAgentDiff = false,
  activeCell,
  isPinned = false,
  onTogglePin,
  onUpdateActiveCellValue,
  onClearActiveCell,
  onAcceptAgentDiff,
  onRejectAgentDiff,
  onSplitRow,
  onMergeRows,
  onOpenMergeColumnsModal,
  onDeleteSelectedRows,
  onRenameColumn,
  onDeleteSelectedColumns,
  onClearSelection,
}) => {
  const [copied, setCopied] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const rowCount = selectedRowIds.size;
  const colCount = selectedColIds.size;
  const hasSelectionOrDiff = rowCount > 0 || colCount > 0 || hasAgentDiff;

  // Auto-resize textarea height as content changes
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      const scrollHeight = textareaRef.current.scrollHeight;
      // Cap max height to 160px (approx 7-8 lines), min height 24px (1 line)
      textareaRef.current.style.height = `${Math.min(Math.max(scrollHeight, 24), 160)}px`;
    }
  }, [activeCell?.value]);

  // Render if there is selection, active cell, or if pinned
  if (!hasSelectionOrDiff && !activeCell && !isPinned) return null;

  const firstSelectedRowId = rowCount === 1 ? Array.from(selectedRowIds)[0] : null;
  const firstSelectedColId = colCount === 1 ? Array.from(selectedColIds)[0] : null;

  const handleCopy = () => {
    if (!activeCell?.value) return;
    navigator.clipboard.writeText(activeCell.value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="absolute bottom-8 left-1/2 -translate-x-1/2 z-40 bg-[#181818] border border-[#2b2b2b] shadow-[0_8px_28px_rgba(0,0,0,0.7)] rounded-lg p-1.5 flex items-start text-xs text-[#cccccc] animate-in fade-in duration-150 select-none group max-w-[90vw]"
    >
      {/* CASE A: Active Cell Inspector / Pinned Idle state (Single Cell Focused & No Batch Selection) */}
      {!hasSelectionOrDiff && (activeCell || isPinned) && (
        <div className="relative flex items-start w-full min-w-[280px] max-w-[min(650px,75vw)]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={activeCell?.value ?? ''}
            disabled={!activeCell}
            onChange={(e) => {
              if (activeCell) {
                onUpdateActiveCellValue?.(activeCell.rowId, activeCell.colId, e.target.value);
              }
            }}
            onKeyDown={(e) => {
              // Enter commits and blurs; Shift+Enter creates a new line
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder={activeCell ? '(empty)' : '(select a cell to inspect)'}
            title={activeCell ? 'Edit cell content (Enter to confirm, Shift+Enter for new line)' : 'Click any cell to edit'}
            className="bg-transparent text-xs text-[#e1e1e1] outline-none w-full select-text placeholder-[#555555] font-sans pr-20 pl-1 py-0.5 resize-none leading-relaxed overflow-y-auto"
          />

          {/* Action buttons pinned at top-right corner, revealing on hover/focus */}
          <div className="absolute top-0 right-0 flex items-center space-x-0.5 bg-[#181818]/90 pl-1 rounded transition-opacity duration-150 opacity-40 group-hover:opacity-100 focus-within:opacity-100">
            {activeCell?.value ? (
              <button
                type="button"
                onClick={handleCopy}
                title="Copy cell value"
                className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            ) : null}

            {activeCell?.provenance && (
              <button
                type="button"
                onClick={() => provenanceService.dispatchNavigateToProvenance(activeCell.provenance!)}
                title="Jump to verbatim evidence quote"
                className="w-6 h-6 flex items-center justify-center rounded text-[#4ec9b0] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
              >
                <Compass className="w-3.5 h-3.5" />
              </button>
            )}

            {onTogglePin && (
              <button
                type="button"
                onClick={onTogglePin}
                title={isPinned ? 'Unpin bottom pill' : 'Pin bottom pill'}
                className={`w-6 h-6 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                  isPinned ? 'text-[#4ec9b0] bg-[#4ec9b0]/15' : 'text-[#888888] hover:text-white hover:bg-[#2a2d2e]'
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onClearActiveCell || onClearSelection}
              title="Dismiss inspector (Esc)"
              className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* CASE B: Batch Selection / Agent Diff Mode */}
      {hasSelectionOrDiff && (
        <div className="flex items-center space-x-1">
          {/* Agent Mutation Review: Minimalist Accept (✓) & Reject (↩) */}
          {hasAgentDiff && (
            <>
              {onAcceptAgentDiff && (
                <button
                  type="button"
                  onClick={onAcceptAgentDiff}
                  title="Accept Agent Changes"
                  className="w-6 h-6 flex items-center justify-center rounded text-[#4ec9b0] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              )}

              {onRejectAgentDiff && (
                <button
                  type="button"
                  onClick={onRejectAgentDiff}
                  title="Reject Agent Changes (Undo)"
                  className="w-6 h-6 flex items-center justify-center rounded text-[#f48771] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Row Selection info and actions */}
          {rowCount > 0 && (
            <>
              <span className="text-[11px] font-mono text-[#888888] px-1 select-none">
                {rowCount} row{rowCount > 1 ? 's' : ''}
              </span>

              {rowCount === 1 && firstSelectedRowId && onSplitRow && (
                <button
                  type="button"
                  onClick={() => onSplitRow(firstSelectedRowId)}
                  title="Split Row (sub-row with shared metadata)"
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Split className="w-3.5 h-3.5" />
                </button>
              )}

              {rowCount >= 2 && onMergeRows && (
                <button
                  type="button"
                  onClick={onMergeRows}
                  title={`Merge ${rowCount} selected rows (keep identical, bullet-separate differences)`}
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Merge className="w-3.5 h-3.5" />
                </button>
              )}

              {onDeleteSelectedRows && (
                <button
                  type="button"
                  onClick={onDeleteSelectedRows}
                  title={`Delete ${rowCount} selected row${rowCount > 1 ? 's' : ''}`}
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-[#f48771] hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Column Selection info and actions */}
          {colCount > 0 && (
            <>
              <span className="text-[11px] font-mono text-[#888888] px-1 select-none">
                {colCount} col{colCount > 1 ? 's' : ''}
              </span>

              {colCount === 1 && firstSelectedColId && onRenameColumn && (
                <button
                  type="button"
                  onClick={() => onRenameColumn(firstSelectedColId)}
                  title="Rename Column"
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              )}

              {colCount >= 2 && onOpenMergeColumnsModal && (
                <button
                  type="button"
                  onClick={onOpenMergeColumnsModal}
                  title="Merge Selected Columns"
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Columns className="w-3.5 h-3.5" />
                </button>
              )}

              {onDeleteSelectedColumns && (
                <button
                  type="button"
                  onClick={() => onDeleteSelectedColumns(Array.from(selectedColIds))}
                  title={`Delete ${colCount} selected column${colCount > 1 ? 's' : ''}`}
                  className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-[#f48771] hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              title={isPinned ? 'Unpin bottom pill' : 'Pin bottom pill'}
              className={`w-6 h-6 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                isPinned ? 'text-[#4ec9b0] bg-[#4ec9b0]/15' : 'text-[#888888] hover:text-white hover:bg-[#2a2d2e]'
              }`}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Clear selection or dismiss */}
          <button
            type="button"
            onClick={onClearSelection}
            title="Dismiss / Clear selection (Esc)"
            className="w-6 h-6 flex items-center justify-center rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default GridSelectionToolbar;
