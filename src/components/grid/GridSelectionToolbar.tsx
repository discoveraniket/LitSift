import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import {
  Columns,
  Split,
  Trash2,
  X,
  Edit2,
  Merge,
  Check,
  RotateCcw,
  Copy,
  Compass,
  Pin,
} from 'lucide-react';
import {
  type ProvenanceAnchor,
  provenanceService,
} from '../../services/provenanceService';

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
  onUpdateActiveCellValue?: (
    rowId: string,
    colId: string,
    value: string,
  ) => void;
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
  const [isOverflowing, setIsOverflowing] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const rowCount = selectedRowIds.size;
  const colCount = selectedColIds.size;
  const hasSelectionOrDiff = rowCount > 0 || colCount > 0 || hasAgentDiff;

  const firstSelectedRowId =
    rowCount === 1 ? Array.from(selectedRowIds)[0] : null;
  const firstSelectedColId =
    colCount === 1 ? Array.from(selectedColIds)[0] : null;

  const cellText =
    activeCell?.value !== undefined && activeCell?.value !== null
      ? String(activeCell.value)
      : '';

  // Check if content exceeds 160px max height; if not, force overflow-hidden so line 1 is never scrolled up
  // biome-ignore lint/correctness/useExhaustiveDependencies: cellText invalidates the textarea measurement.
  useEffect(() => {
    if (textareaRef.current) {
      const overflowing = textareaRef.current.scrollHeight > 164;
      setIsOverflowing(overflowing);
      if (!overflowing) {
        textareaRef.current.scrollTop = 0;
      }
    }
  }, [cellText]);

  // Render if there is selection, active cell, or if pinned
  if (!hasSelectionOrDiff && !activeCell && !isPinned) return null;

  const handleCopy = () => {
    if (!cellText) return;
    navigator.clipboard.writeText(cellText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      className="absolute bottom-5 left-1/2 -translate-x-1/2 z-40 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] shadow-[0_8px_28px_rgba(0,0,0,0.7)] rounded-lg px-2 py-1.5 flex items-center text-xs text-[var(--vs-fg-primary)] animate-in fade-in duration-150 select-none group max-w-[90vw]"
    >
      {/* CASE A: Active Cell Inspector / Pinned Idle state (Single Cell Focused & No Batch Selection) */}
      {!hasSelectionOrDiff && (activeCell || isPinned) && (
        <div className="relative inline-grid grid-cols-1 min-w-[70px] max-w-[min(560px,65vw)]">
          {/* Invisible auto-sizing mirror: sizes the container tightly around text with right-padding reserved for hover icons */}
          <div
            aria-hidden="true"
            className="col-start-1 row-start-1 invisible pointer-events-none whitespace-pre-wrap break-words text-xs font-sans pl-1.5 pr-14 py-1 leading-5 max-h-[160px] overflow-hidden select-none m-0 border-0 box-border"
          >
            {cellText
              ? cellText.endsWith('\n')
                ? `${cellText}\u200B`
                : cellText
              : '(select a cell to inspect)'}
          </div>

          {/* Real editable textarea layered directly on top of the mirror */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={cellText}
            disabled={!activeCell}
            onChange={(e) => {
              if (activeCell) {
                onUpdateActiveCellValue?.(
                  activeCell.rowId,
                  activeCell.colId,
                  e.target.value,
                );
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
            title={
              activeCell
                ? 'Edit cell content (Enter to confirm, Shift+Enter for new line)'
                : 'Click any cell to edit'
            }
            className={`col-start-1 row-start-1 w-full h-full bg-transparent text-xs text-[var(--vs-fg-muted)] outline-none select-text placeholder-[var(--vs-fg-muted)] font-sans pl-1.5 pr-14 py-1 resize-none leading-5 block z-10 m-0 border-0 box-border ${
              isOverflowing
                ? 'overflow-y-auto thin-scrollbar'
                : 'overflow-hidden'
            }`}
          />

          {/* Action buttons pinned at top-right corner, revealing strictly on mouse hover into reserved space */}
          <div className="absolute top-1 right-1 flex items-center space-x-0.5 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-150 z-20">
            {cellText ? (
              <button
                type="button"
                onClick={handleCopy}
                title="Copy cell value"
                className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
              >
                {copied ? (
                  <Check className="w-3 h-3 text-[var(--vs-fg-success)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            ) : null}

            {activeCell?.provenance && (
              <button
                type="button"
                onClick={() => {
                  const provenance = activeCell?.provenance;
                  if (provenance) {
                    provenanceService.dispatchNavigateToProvenance(provenance);
                  }
                }}
                title="Jump to verbatim evidence quote"
                className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-success)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
              >
                <Compass className="w-3 h-3" />
              </button>
            )}

            {onTogglePin && (
              <button
                type="button"
                onClick={onTogglePin}
                title={isPinned ? 'Unpin bottom pill' : 'Pin bottom pill'}
                className={`w-5 h-5 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                  isPinned
                    ? 'text-[var(--vs-fg-success)] bg-[var(--vs-fg-success)]/15'
                    : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
                }`}
              >
                <Pin className="w-3 h-3" />
              </button>
            )}

            <button
              type="button"
              onClick={onClearActiveCell || onClearSelection}
              title="Dismiss inspector (Esc)"
              className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* CASE B: Batch Selection / Agent Diff Mode */}
      {hasSelectionOrDiff && (
        <div className="flex items-center space-x-0.5">
          {/* Agent Mutation Review: Minimalist Accept (✓) & Reject (↩) */}
          {hasAgentDiff && (
            <>
              {onAcceptAgentDiff && (
                <button
                  type="button"
                  onClick={onAcceptAgentDiff}
                  title="Accept Agent Changes"
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-success)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Check className="w-3 h-3" />
                </button>
              )}

              {onRejectAgentDiff && (
                <button
                  type="button"
                  onClick={onRejectAgentDiff}
                  title="Reject Agent Changes (Undo)"
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-danger)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                </button>
              )}
            </>
          )}

          {/* Row Selection info and actions */}
          {rowCount > 0 && (
            <>
              <span className="text-[11px] font-mono text-[var(--vs-fg-muted)] px-1 select-none">
                {rowCount} row{rowCount > 1 ? 's' : ''}
              </span>

              {rowCount === 1 && firstSelectedRowId && onSplitRow && (
                <button
                  type="button"
                  onClick={() => onSplitRow(firstSelectedRowId)}
                  title="Split Row (sub-row with shared metadata)"
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Split className="w-3 h-3" />
                </button>
              )}

              {rowCount >= 2 && onMergeRows && (
                <button
                  type="button"
                  onClick={onMergeRows}
                  title={`Merge ${rowCount} selected rows (keep identical, bullet-separate differences)`}
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Merge className="w-3 h-3" />
                </button>
              )}

              {onDeleteSelectedRows && (
                <button
                  type="button"
                  onClick={onDeleteSelectedRows}
                  title={`Delete ${rowCount} selected row${rowCount > 1 ? 's' : ''}`}
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </>
          )}

          {/* Column Selection info and actions */}
          {colCount > 0 && (
            <>
              <span className="text-[11px] font-mono text-[var(--vs-fg-muted)] px-1 select-none">
                {colCount} col{colCount > 1 ? 's' : ''}
              </span>

              {colCount === 1 && firstSelectedColId && onRenameColumn && (
                <button
                  type="button"
                  onClick={() => onRenameColumn(firstSelectedColId)}
                  title="Rename Column"
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Edit2 className="w-3 h-3" />
                </button>
              )}

              {colCount >= 2 && onOpenMergeColumnsModal && (
                <button
                  type="button"
                  onClick={onOpenMergeColumnsModal}
                  title="Merge Selected Columns"
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Columns className="w-3 h-3" />
                </button>
              )}

              {onDeleteSelectedColumns && (
                <button
                  type="button"
                  onClick={() =>
                    onDeleteSelectedColumns(Array.from(selectedColIds))
                  }
                  title={`Delete ${colCount} selected column${colCount > 1 ? 's' : ''}`}
                  className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </>
          )}

          {onTogglePin && (
            <button
              type="button"
              onClick={onTogglePin}
              title={isPinned ? 'Unpin bottom pill' : 'Pin bottom pill'}
              className={`w-5 h-5 flex items-center justify-center rounded transition-colors cursor-pointer shrink-0 ${
                isPinned
                  ? 'text-[var(--vs-fg-success)] bg-[var(--vs-fg-success)]/15'
                  : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
              }`}
            >
              <Pin className="w-3 h-3" />
            </button>
          )}

          {/* Clear selection or dismiss */}
          <button
            type="button"
            onClick={onClearSelection}
            title="Dismiss / Clear selection (Esc)"
            className="w-5 h-5 flex items-center justify-center rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};

export default GridSelectionToolbar;
