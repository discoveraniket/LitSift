import type React from 'react';
import { useEffect, useRef } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  Split,
  Pin,
  PinOff,
  Pencil,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Columns,
  ClipboardPaste,
  EyeOff,
  Lock,
} from 'lucide-react';
import type { GridColumn, GridRow } from './DataGridWorkspace';

export interface GridCanvasContextMenuPosition {
  x: number;
  y: number;
  type: 'row' | 'column' | 'cell';
  rowId?: string;
  colId?: string;
  cellValue?: string;
}

interface GridCanvasContextMenuProps {
  position: GridCanvasContextMenuPosition;
  columns: GridColumn[];
  rows: GridRow[];
  selectedRowIds: Set<string>;
  selectedColIds: Set<string>;
  pinnedColIds: Set<string>;
  onClose: () => void;
  // Row actions
  onInsertRowAbove?: (rowId: string) => void;
  onInsertRowBelow?: (rowId: string) => void;
  onSplitRow?: (rowId: string) => void;
  onMergeRows?: (rowIds: string[]) => void;
  onDeleteRow?: (rowId: string) => void;
  onDeleteSelectedRows?: () => void;
  onCopyRowValues?: (rowId: string) => void;
  // Column actions
  onTogglePinColumn?: (colId: string) => void;
  onStartRenameColumn?: (col: GridColumn) => void;
  onSortColumn?: (colId: string, desc: boolean) => void;
  onMoveColumnLeft?: (colId: string) => void;
  onMoveColumnRight?: (colId: string) => void;
  onDeleteColumn?: (colId: string) => void;
  onToggleColumnVisibility?: (colId: string) => void;
  onOpenMergeColumnsModal?: () => void;
  // Cell actions
  onCopyCell?: (val: string) => void;
  onPasteCell?: (rowId: string, colId: string) => void;
}

export const GridCanvasContextMenu: React.FC<GridCanvasContextMenuProps> = ({
  position,
  columns,
  rows: _rows,
  selectedRowIds,
  selectedColIds,
  pinnedColIds,
  onClose,
  onInsertRowAbove,
  onInsertRowBelow,
  onSplitRow,
  onMergeRows,
  onDeleteRow,
  onDeleteSelectedRows,
  onCopyRowValues,
  onTogglePinColumn,
  onStartRenameColumn,
  onSortColumn,
  onMoveColumnLeft,
  onMoveColumnRight,
  onDeleteColumn,
  onToggleColumnVisibility,
  onOpenMergeColumnsModal,
  onCopyCell,
  onPasteCell,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { x, y, type, rowId, colId, cellValue } = position;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const safeX = Math.max(10, Math.min(x, window.innerWidth - 220));
  const safeY = Math.max(10, Math.min(y, window.innerHeight - 340));

  const targetCol = colId ? columns.find((c) => c.id === colId) : null;
  const colIndex = colId ? columns.findIndex((c) => c.id === colId) : -1;
  const isPinned = colId ? pinnedColIds.has(colId) : false;
  const isFirstCol = colIndex === 0;
  const isLastCol = colIndex === columns.length - 1;

  const targetRowsCount =
    selectedRowIds.size > 0 && rowId && selectedRowIds.has(rowId)
      ? selectedRowIds.size
      : 1;

  return (
    <>
      <div
        className="fixed inset-0 z-40 cursor-default"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
        role="button"
        tabIndex={0}
      />

      <div
        ref={menuRef}
        style={{ top: safeY, left: safeX }}
        className="fixed z-50 w-52 bg-[#252526] border border-[#454545] rounded-md shadow-2xl py-1 text-xs select-none text-[#cccccc] animate-in fade-in zoom-in-95 duration-75 font-sans"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* CASE A: ROW CONTEXT */}
        {type === 'row' && rowId && (
          <>
            {onInsertRowAbove && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInsertRowAbove(rowId);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Plus className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                <span>Insert Row Above</span>
              </button>
            )}

            {onInsertRowBelow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInsertRowBelow(rowId);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Plus className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                <span>Insert Row Below</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            {onSplitRow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSplitRow(rowId);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Split className="w-3.5 h-3.5 mr-2 text-[#38bdf8]" />
                <span>Split Row (Clone Meta)</span>
              </button>
            )}

            {selectedRowIds.size >= 2 && onMergeRows && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onMergeRows(Array.from(selectedRowIds));
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#4ec9b0]"
              >
                <Columns className="w-3.5 h-3.5 mr-2" />
                <span>Merge {selectedRowIds.size} Selected Rows</span>
              </button>
            )}

            {onCopyRowValues && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCopyRowValues(rowId);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center">
                  <Copy className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Copy Row</span>
                </div>
                <span className="text-[10px] text-[#858585]">Ctrl+C</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            <button
              type="button"
              onClick={() => {
                onClose();
                if (
                  selectedRowIds.size > 1 &&
                  selectedRowIds.has(rowId) &&
                  onDeleteSelectedRows
                ) {
                  onDeleteSelectedRows();
                } else if (onDeleteRow) {
                  onDeleteRow(rowId);
                }
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
            >
              <div className="flex items-center">
                <Trash2 className="w-3.5 h-3.5 mr-2" />
                <span>
                  Delete{' '}
                  {targetRowsCount > 1 ? `${targetRowsCount} Rows` : 'Row'}
                </span>
              </div>
              <span className="text-[10px] opacity-70">Del</span>
            </button>
          </>
        )}

        {/* CASE B: COLUMN CONTEXT */}
        {type === 'column' && targetCol && (
          <>
            {onTogglePinColumn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTogglePinColumn(targetCol.id);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                {isPinned ? (
                  <>
                    <PinOff className="w-3.5 h-3.5 mr-2 text-[#38bdf8]" />
                    <span>Unpin from Left</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                    <span>Pin to Left</span>
                  </>
                )}
              </button>
            )}

            {onStartRenameColumn && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onStartRenameColumn(targetCol);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center">
                  <Pencil className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Rename Column</span>
                </div>
                <span className="text-[10px] text-[#858585]">Enter</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            {onSortColumn && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSortColumn(targetCol.id, false);
                  }}
                  className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <ArrowUp className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Sort Ascending</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSortColumn(targetCol.id, true);
                  }}
                  className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <ArrowDown className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Sort Descending</span>
                </button>
              </>
            )}

            {(onMoveColumnLeft || onMoveColumnRight) && (
              <>
                <div className="h-[1px] bg-[#3c3c3c] my-1" />
                <button
                  type="button"
                  disabled={isFirstCol}
                  onClick={() => {
                    onClose();
                    onMoveColumnLeft?.(targetCol.id);
                  }}
                  className={`w-full flex items-center px-3 py-1.5 text-left transition-colors ${
                    isFirstCol
                      ? 'text-[#555555] cursor-not-allowed'
                      : 'hover:bg-[#007acc] hover:text-white cursor-pointer'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5 mr-2" />
                  <span>Move Left</span>
                </button>
                <button
                  type="button"
                  disabled={isLastCol}
                  onClick={() => {
                    onClose();
                    onMoveColumnRight?.(targetCol.id);
                  }}
                  className={`w-full flex items-center px-3 py-1.5 text-left transition-colors ${
                    isLastCol
                      ? 'text-[#555555] cursor-not-allowed'
                      : 'hover:bg-[#007acc] hover:text-white cursor-pointer'
                  }`}
                >
                  <ArrowRight className="w-3.5 h-3.5 mr-2" />
                  <span>Move Right</span>
                </button>
              </>
            )}

            {selectedColIds.size >= 2 && onOpenMergeColumnsModal && (
              <>
                <div className="h-[1px] bg-[#3c3c3c] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMergeColumnsModal();
                  }}
                  className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#4ec9b0]"
                >
                  <Columns className="w-3.5 h-3.5 mr-2" />
                  <span>Merge {selectedColIds.size} Selected Columns...</span>
                </button>
              </>
            )}

            {onToggleColumnVisibility && (
              <>
                <div className="h-[1px] bg-[#3c3c3c] my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleColumnVisibility(targetCol.id);
                  }}
                  className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
                >
                  <EyeOff className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Hide Column</span>
                </button>
              </>
            )}

            {onDeleteColumn && (
              <>
                <div className="h-[1px] bg-[#3c3c3c] my-1" />
                {targetCol.isEssential ||
                targetCol.type === 'doi' ||
                targetCol.id === 'doi' ? (
                  <div
                    title="Essential column cannot be deleted. Clear table to remove."
                    className="w-full flex items-center justify-between px-3 py-1.5 text-left text-[#666666] opacity-50 cursor-not-allowed select-none"
                  >
                    <div className="flex items-center">
                      <Trash2 className="w-3.5 h-3.5 mr-2" />
                      <span>Delete Column</span>
                    </div>
                    <Lock className="w-3 h-3 text-[#d29922]" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onDeleteColumn(targetCol.id);
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-2" />
                    <span>Delete Column</span>
                  </button>
                )}
              </>
            )}
          </>
        )}

        {/* CASE C: CELL CONTEXT */}
        {type === 'cell' && rowId && colId && (
          <>
            {onCopyCell && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCopyCell(cellValue ?? '');
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center">
                  <Copy className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Copy Cell</span>
                </div>
                <span className="text-[10px] text-[#858585]">Ctrl+C</span>
              </button>
            )}

            {onPasteCell && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPasteCell(rowId, colId);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center">
                  <ClipboardPaste className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Paste</span>
                </div>
                <span className="text-[10px] text-[#858585]">Ctrl+V</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            {onInsertRowBelow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInsertRowBelow(rowId);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Plus className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                <span>Insert Row Below</span>
              </button>
            )}

            {onDeleteRow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDeleteRow(rowId);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2" />
                <span>Delete Row</span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
};
