import React from 'react';
import { Columns, Split, Trash2, X, Edit2, Merge, Check, RotateCcw, Copy, Compass } from 'lucide-react';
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
  const rowCount = selectedRowIds.size;
  const colCount = selectedColIds.size;
  const hasSelectionOrDiff = rowCount > 0 || colCount > 0 || hasAgentDiff;

  if (!hasSelectionOrDiff && !activeCell) return null;

  const firstSelectedRowId = rowCount === 1 ? Array.from(selectedRowIds)[0] : null;
  const firstSelectedColId = colCount === 1 ? Array.from(selectedColIds)[0] : null;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-40 bg-[#1e1e1e]/95 border border-[#007acc]/40 shadow-[0_6px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(0,122,204,0.3)] backdrop-blur-md rounded-md px-2 py-1 flex items-center space-x-1 text-xs text-[#cccccc] animate-in fade-in duration-150 select-none max-w-[90vw]">
      {/* CASE A: Active Cell Inspector (Single Cell Focused & No Batch Selection) */}
      {!hasSelectionOrDiff && activeCell && (
        <>
          <span 
            className="text-[11px] font-mono text-[#4ec9b0] font-medium max-w-[130px] truncate shrink-0" 
            title={activeCell.colName}
          >
            {activeCell.colName}
          </span>

          <div className="w-[1px] h-3.5 bg-[#333333] mx-1 shrink-0" />

          <input
            type="text"
            value={activeCell.value}
            onChange={(e) => onUpdateActiveCellValue?.(activeCell.rowId, activeCell.colId, e.target.value)}
            placeholder="(empty)"
            title="Edit full cell content"
            className="bg-transparent text-xs text-[#e1e1e1] outline-none min-w-[200px] max-w-[420px] select-text placeholder-[#555555] font-sans"
          />

          <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5 shrink-0" />

          {activeCell.value && (
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(activeCell.value)}
              title="Copy full cell value"
              className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          )}

          {activeCell.provenance && (
            <button
              type="button"
              onClick={() => provenanceService.dispatchNavigateToProvenance(activeCell.provenance!)}
              title="Jump to verbatim evidence quote"
              className="p-1 rounded text-[#4ec9b0] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
            >
              <Compass className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClearActiveCell || onClearSelection}
            title="Dismiss inspector (Esc)"
            className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      )}

      {/* CASE B: Batch Selection / Agent Diff Mode */}
      {hasSelectionOrDiff && (
        <>
          {/* Agent Mutation Review: Minimalist Accept (✓) & Reject (↩) */}
          {hasAgentDiff && (
            <>
              {onAcceptAgentDiff && (
                <button
                  type="button"
                  onClick={onAcceptAgentDiff}
                  title="Accept Agent Changes"
                  className="p-1 rounded text-[#4ec9b0] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              )}

              {onRejectAgentDiff && (
                <button
                  type="button"
                  onClick={onRejectAgentDiff}
                  title="Reject Agent Changes (Undo)"
                  className="p-1 rounded text-[#f48771] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Divider if both agent diff and selection active */}
          {hasAgentDiff && (rowCount > 0 || colCount > 0) && (
            <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />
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
                  className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Split className="w-3.5 h-3.5" />
                </button>
              )}

              {rowCount >= 2 && onMergeRows && (
                <button
                  type="button"
                  onClick={onMergeRows}
                  title={`Merge ${rowCount} selected rows (keep identical, bullet-separate differences)`}
                  className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Merge className="w-3.5 h-3.5" />
                </button>
              )}

              {onDeleteSelectedRows && (
                <button
                  type="button"
                  onClick={onDeleteSelectedRows}
                  title={`Delete ${rowCount} selected row${rowCount > 1 ? 's' : ''}`}
                  className="p-1 rounded text-[#888888] hover:text-[#f48771] hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Divider if both row and col active */}
          {rowCount > 0 && colCount > 0 && (
            <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />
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
                  className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
              )}

              {colCount >= 2 && onOpenMergeColumnsModal && (
                <button
                  type="button"
                  onClick={onOpenMergeColumnsModal}
                  title="Merge Selected Columns"
                  className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Columns className="w-3.5 h-3.5" />
                </button>
              )}

              {onDeleteSelectedColumns && (
                <button
                  type="button"
                  onClick={() => onDeleteSelectedColumns(Array.from(selectedColIds))}
                  title={`Delete ${colCount} selected column${colCount > 1 ? 's' : ''}`}
                  className="p-1 rounded text-[#888888] hover:text-[#f48771] hover:bg-[#2a2d2e] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {/* Divider before close */}
          <div className="w-[1px] h-3.5 bg-[#333333] mx-0.5" />

          {/* Clear selection or dismiss */}
          <button
            type="button"
            onClick={onClearSelection}
            title="Dismiss / Clear selection (Esc)"
            className="p-1 rounded text-[#888888] hover:text-white hover:bg-[#2a2d2e] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
};

export default GridSelectionToolbar;
