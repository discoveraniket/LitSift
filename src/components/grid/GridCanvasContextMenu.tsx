import type React from 'react';
import { buildGridCanvasContextMenuEntries } from '../../shell/menus';
import { FloatingMenu } from '../layout/FloatingMenu';
import { MenuList } from '../layout/MenuList';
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
  onInsertRowAbove?: (rowId: string) => void;
  onInsertRowBelow?: (rowId: string) => void;
  onSplitRow?: (rowId: string) => void;
  onMergeRows?: (rowIds: string[]) => void;
  onDeleteRow?: (rowId: string) => void;
  onDeleteSelectedRows?: () => void;
  onCopyRowValues?: (rowId: string) => void;
  onTogglePinColumn?: (colId: string) => void;
  onStartRenameColumn?: (col: GridColumn) => void;
  onSortColumn?: (colId: string, desc: boolean) => void;
  onMoveColumnLeft?: (colId: string) => void;
  onMoveColumnRight?: (colId: string) => void;
  onDeleteColumn?: (colId: string) => void;
  onToggleColumnVisibility?: (colId: string) => void;
  onOpenMergeColumnsModal?: () => void;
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
  const { x, y, type, rowId, colId, cellValue } = position;

  const targetCol = colId ? columns.find((c) => c.id === colId) : null;
  const colIndex = colId ? columns.findIndex((c) => c.id === colId) : -1;
  const isPinned = colId ? pinnedColIds.has(colId) : false;
  const isFirstCol = colIndex === 0;
  const isLastCol = colIndex === columns.length - 1;
  const isEssentialCol = Boolean(
    targetCol &&
      (targetCol.isEssential ||
        targetCol.type === 'doi' ||
        targetCol.id === 'doi'),
  );

  const targetRowsCount =
    selectedRowIds.size > 0 && rowId && selectedRowIds.has(rowId)
      ? selectedRowIds.size
      : 1;

  const handleDeleteRowOrSelection =
    rowId &&
    ((selectedRowIds.size > 1 &&
      selectedRowIds.has(rowId) &&
      onDeleteSelectedRows) ||
      onDeleteRow)
      ? () => {
          if (
            selectedRowIds.size > 1 &&
            selectedRowIds.has(rowId) &&
            onDeleteSelectedRows
          ) {
            onDeleteSelectedRows();
          } else if (onDeleteRow) {
            onDeleteRow(rowId);
          }
        }
      : undefined;

  const entries = buildGridCanvasContextMenuEntries({
    type,
    hasRow: Boolean(rowId),
    hasColumn: Boolean(targetCol),
    targetRowsCount,
    selectedRowCount: selectedRowIds.size,
    selectedColCount: selectedColIds.size,
    isPinned,
    isFirstCol,
    isLastCol,
    isEssentialCol,
    onInsertRowAbove:
      rowId && onInsertRowAbove ? () => onInsertRowAbove(rowId) : undefined,
    onInsertRowBelow:
      rowId && onInsertRowBelow ? () => onInsertRowBelow(rowId) : undefined,
    onSplitRow: rowId && onSplitRow ? () => onSplitRow(rowId) : undefined,
    onMergeRows: onMergeRows
      ? () => onMergeRows(Array.from(selectedRowIds))
      : undefined,
    onCopyRowValues:
      rowId && onCopyRowValues ? () => onCopyRowValues(rowId) : undefined,
    onDeleteRowOrSelection: handleDeleteRowOrSelection,
    onTogglePinColumn:
      targetCol && onTogglePinColumn
        ? () => onTogglePinColumn(targetCol.id)
        : undefined,
    onStartRenameColumn:
      targetCol && onStartRenameColumn
        ? () => onStartRenameColumn(targetCol)
        : undefined,
    onSortAsc:
      targetCol && onSortColumn
        ? () => onSortColumn(targetCol.id, false)
        : undefined,
    onSortDesc:
      targetCol && onSortColumn
        ? () => onSortColumn(targetCol.id, true)
        : undefined,
    onMoveColumnLeft:
      targetCol && onMoveColumnLeft
        ? () => onMoveColumnLeft(targetCol.id)
        : undefined,
    onMoveColumnRight:
      targetCol && onMoveColumnRight
        ? () => onMoveColumnRight(targetCol.id)
        : undefined,
    onMergeColumns: onOpenMergeColumnsModal,
    onHideColumn:
      targetCol && onToggleColumnVisibility
        ? () => onToggleColumnVisibility(targetCol.id)
        : undefined,
    onDeleteColumn:
      targetCol && onDeleteColumn
        ? () => onDeleteColumn(targetCol.id)
        : undefined,
    onCopyCell: onCopyCell ? () => onCopyCell(cellValue ?? '') : undefined,
    onPasteCell:
      rowId && colId && onPasteCell
        ? () => onPasteCell(rowId, colId)
        : undefined,
    onDeleteSingleRow:
      rowId && onDeleteRow ? () => onDeleteRow(rowId) : undefined,
  });

  return (
    <FloatingMenu
      isOpen
      anchorPoint={{ x, y }}
      backdrop
      autoFocusFirst
      onClose={onClose}
      onClick={(e) => e.stopPropagation()}
      ariaLabel="grid context menu"
    >
      <MenuList entries={entries} onClose={onClose} />
    </FloatingMenu>
  );
};
