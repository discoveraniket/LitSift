import type React from 'react';
import { useMemo, useState, useEffect, useCallback } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
  type ColumnFiltersState,
} from '@tanstack/react-table';
import {
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Edit2,
  Filter,
  Check,
  Columns,
  Pin,
  PinOff,
  EyeOff,
  Lock,
} from 'lucide-react';
import type { GridColumn, GridRow } from './DataGridWorkspace';
import { GridCell } from './GridCell';
import {
  GridSelectionToolbar,
  type ActiveCellInfo,
} from './GridSelectionToolbar';
import { MergeColumnsModal } from './MergeColumnsModal';
import {
  GridCanvasContextMenu,
  type GridCanvasContextMenuPosition,
} from './GridCanvasContextMenu';
import { useAgentDiff } from '../../hooks/useAgentDiff';
import type { MergeColumnsOptions } from '../../utils/gridOperations';

interface DataGridTableProps {
  columns: GridColumn[];
  rows: GridRow[];
  paperSuggestions?: Array<{ doi: string; title: string; authors?: string[] }>;
  onUpdateCell: (rowId: string, colId: string, value: string) => void;
  onAddRow: () => void;
  addRowLabel?: string;
  onDeleteRow: (rowId: string) => void;
  onDeleteColumn: (colId: string) => void;
  onRenameColumn: (colId: string, newName: string) => void;
  onMoveColumnLeft: (colId: string) => void;
  onMoveColumnRight: (colId: string) => void;
  onReorderColumns: (fromIndex: number, toIndex: number) => void;
  onSplitRow?: (rowId: string) => void;
  onMergeRows?: (rowIds: string[]) => void;
  onMergeColumns?: (options: MergeColumnsOptions) => void;
  onDeleteMultipleRows?: (rowIds: string[]) => void;
  onAddColumn?: () => void;
  onInsertRowAbove?: (rowId: string) => void;
  onInsertRowBelow?: (rowId: string) => void;
  globalFilter?: string;
  onGlobalFilterChange?: (filter: string) => void;
  columnVisibility?: Record<string, boolean>;
  onToggleColumnVisibility?: (colId: string) => void;
}

interface DataGridTableMeta {
  selectedRowIds?: Set<string>;
  selectedColIds?: Set<string>;
  pinnedColIds?: Set<string>;
  renamingColId?: string | null;
  renameDraft?: string;
  paperSuggestions?: DataGridTableProps['paperSuggestions'];
  diffState?: {
    updatedCells?: Map<string, { oldValue?: string; newValue: string }>;
    insertedColIds?: Set<string>;
  };
  setFocusedColId?: (id: string | null) => void;
  setRenamingColId?: (id: string | null) => void;
  setRenameDraft?: (value: string) => void;
  handleToggleSelectAllRows?: () => void;
  handleToggleSelectRow?: (
    rowId: string,
    isShift: boolean,
    isCtrl: boolean,
  ) => void;
  handleToggleSelectCol?: (
    colId: string,
    isShift: boolean,
    isCtrl: boolean,
  ) => void;
  handleSelectCell?: (cellInfo: ActiveCellInfo) => void;
  handleStartRename?: (column: GridColumn) => void;
  handleSaveRename?: (colId: string) => void;
  onUpdateCell: DataGridTableProps['onUpdateCell'];
}

export const DataGridTable: React.FC<DataGridTableProps> = ({
  columns,
  rows,
  paperSuggestions,
  onUpdateCell,
  onAddRow,
  addRowLabel,
  onDeleteRow,
  onDeleteColumn,
  onRenameColumn,
  onMoveColumnLeft,
  onMoveColumnRight,
  onReorderColumns,
  onSplitRow,
  onMergeRows,
  onMergeColumns,
  onDeleteMultipleRows,
  onAddColumn,
  onInsertRowAbove,
  onInsertRowBelow,
  globalFilter,
  onGlobalFilterChange,
  columnVisibility = {},
  onToggleColumnVisibility,
}) => {
  const [activeMenuColId, setActiveMenuColId] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Selection state
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [selectedColIds, setSelectedColIds] = useState<Set<string>>(new Set());
  const [pinnedColIds, setPinnedColIds] = useState<Set<string>>(new Set());
  const [focusedColId, setFocusedColId] = useState<string | null>(null);
  const [lastSelectedRowIdx, setLastSelectedRowIdx] = useState<number | null>(
    null,
  );
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);

  // Drag and drop column reordering state
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const { diffState, hasAgentChanges, acceptDiff, rejectDiff, dismissDiff } =
    useAgentDiff();

  // Column header dropdown popover position
  const [colMenuPos, setColMenuPos] = useState<{
    top: number;
    left: number;
  } | null>(null);
  // Grid canvas context menu state
  const [canvasContextMenuPos, setCanvasContextMenuPos] =
    useState<GridCanvasContextMenuPosition | null>(null);

  // Active Cell Inspector state (for Excel-style bottom inspector overlay)
  const [activeCell, setActiveCell] = useState<ActiveCellInfo | null>(null);

  // Bottom Pill Pinned state (persisted across sessions)
  const [isPillPinned, setIsPillPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem('litsift_grid_pill_pinned') === 'true';
    } catch {
      return false;
    }
  });

  const handleTogglePinPill = useCallback(() => {
    setIsPillPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('litsift_grid_pill_pinned', String(next));
      } catch {}
      return next;
    });
  }, []);

  // Column width & Row height resizing state (persisted across sessions)
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(
    () => {
      try {
        const saved = localStorage.getItem('litsift_grid_col_widths');
        return saved ? JSON.parse(saved) : {};
      } catch {
        return {};
      }
    },
  );

  const [rowHeights, setRowHeights] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('litsift_grid_row_heights');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const handleColResizeStart = useCallback(
    (colId: string, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startWidth = columnWidths[colId] || 150;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = moveEvent.clientX - startX;
        const newWidth = Math.max(60, Math.min(800, startWidth + delta));
        setColumnWidths((prev) => {
          const next = { ...prev, [colId]: newWidth };
          try {
            localStorage.setItem(
              'litsift_grid_col_widths',
              JSON.stringify(next),
            );
          } catch {}
          return next;
        });
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [columnWidths],
  );

  const handleRowResizeStart = useCallback(
    (rowId: string, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const startY = e.clientY;
      const startHeight = rowHeights[rowId] || 30;

      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = moveEvent.clientY - startY;
        const newHeight = Math.max(24, Math.min(400, startHeight + delta));
        setRowHeights((prev) => {
          const next = { ...prev, [rowId]: newHeight };
          try {
            localStorage.setItem(
              'litsift_grid_row_heights',
              JSON.stringify(next),
            );
          } catch {}
          return next;
        });
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    },
    [rowHeights],
  );

  // Listen for reset dimensions event from page [...] menu
  useEffect(() => {
    const handleGridAction = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail?.action === 'reset_dimensions') {
        setColumnWidths({});
        setRowHeights({});
        try {
          localStorage.removeItem('litsift_grid_col_widths');
          localStorage.removeItem('litsift_grid_row_heights');
        } catch {}
      }
    };
    window.addEventListener('litsift-grid-action', handleGridAction);
    return () =>
      window.removeEventListener('litsift-grid-action', handleGridAction);
  }, []);

  const handleUpdateActiveCellValue = useCallback(
    (rowId: string, colId: string, value: string) => {
      setActiveCell((prev) =>
        prev && prev.rowId === rowId && prev.colId === colId
          ? { ...prev, value }
          : prev,
      );
      onUpdateCell(rowId, colId, value);
    },
    [onUpdateCell],
  );

  const handleSelectCell = useCallback((cellInfo: ActiveCellInfo) => {
    // Mutual exclusivity: selecting a specific cell clears column and row batch selections
    setSelectedColIds(new Set());
    setSelectedRowIds(new Set());
    setActiveCell(cellInfo);
  }, []);

  // Keyboard shortcut: Escape clears selection & active cell
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRowIds(new Set());
        setSelectedColIds(new Set());
        setFocusedColId(null);
        setActiveCell(null);
        setIsMergeModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleToggleSelectRow = useCallback(
    (rowId: string, isShift: boolean, isCtrl: boolean) => {
      const rowIdx = rows.findIndex((r) => r.id === rowId);
      if (rowIdx === -1) return;

      if (isShift && lastSelectedRowIdx !== null) {
        const start = Math.min(lastSelectedRowIdx, rowIdx);
        const end = Math.max(lastSelectedRowIdx, rowIdx);
        const rangeIds = rows.slice(start, end + 1).map((r) => r.id);
        setSelectedRowIds(new Set(rangeIds));
      } else if (isCtrl) {
        setSelectedRowIds((prev) => {
          const next = new Set(prev);
          if (next.has(rowId)) next.delete(rowId);
          else next.add(rowId);
          return next;
        });
        setLastSelectedRowIdx(rowIdx);
      } else {
        setSelectedRowIds((prev) => {
          if (prev.size === 1 && prev.has(rowId)) {
            return new Set();
          }
          return new Set([rowId]);
        });
        setLastSelectedRowIdx(rowIdx);
      }
    },
    [rows, lastSelectedRowIdx],
  );

  const [lastSelectedColIdx, setLastSelectedColIdx] = useState<number | null>(
    null,
  );

  const handleToggleSelectCol = useCallback(
    (colId: string, isShift: boolean, isCtrl: boolean) => {
      // Selecting a column clears active single-cell inspector if not pinned
      if (!isPillPinned) {
        setActiveCell(null);
      }
      const colIdx = columns.findIndex((c) => c.id === colId);
      if (colIdx === -1) return;

      if (isShift && lastSelectedColIdx !== null) {
        const start = Math.min(lastSelectedColIdx, colIdx);
        const end = Math.max(lastSelectedColIdx, colIdx);
        const rangeIds = columns.slice(start, end + 1).map((c) => c.id);
        setSelectedColIds(new Set(rangeIds));
      } else if (isCtrl) {
        setSelectedColIds((prev) => {
          const next = new Set(prev);
          if (next.has(colId)) next.delete(colId);
          else next.add(colId);
          return next;
        });
        setLastSelectedColIdx(colIdx);
      } else {
        setSelectedColIds((prev) => {
          if (prev.size === 1 && prev.has(colId)) {
            return new Set();
          }
          return new Set([colId]);
        });
        setLastSelectedColIdx(colIdx);
      }
    },
    [columns, isPillPinned, lastSelectedColIdx],
  );

  const handleToggleSelectAllRows = useCallback(() => {
    if (rows.length === 0) return;
    if (selectedRowIds.size === rows.length) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(rows.map((r) => r.id)));
    }
  }, [rows, selectedRowIds]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedRowIds.size === 0) return;
    if (onDeleteMultipleRows) {
      onDeleteMultipleRows(Array.from(selectedRowIds));
    } else {
      for (const id of selectedRowIds) onDeleteRow(id);
    }
    setSelectedRowIds(new Set());
  }, [selectedRowIds, onDeleteMultipleRows, onDeleteRow]);

  const handleStartRename = useCallback((col: GridColumn) => {
    setRenamingColId(col.id);
    setRenameDraft(col.name);
    setActiveMenuColId(null);
  }, []);

  const handleStartRenameById = useCallback(
    (colId: string) => {
      const targetCol = columns.find((c) => c.id === colId);
      if (targetCol) {
        handleStartRename(targetCol);
      }
    },
    [columns, handleStartRename],
  );

  const handleDeleteSelectedColumns = useCallback(
    (colIds: string[]) => {
      for (const id of colIds) onDeleteColumn(id);
      setSelectedColIds(new Set());
    },
    [onDeleteColumn],
  );

  const handleTogglePinColumn = (colId: string) => {
    setPinnedColIds((prev) => {
      const next = new Set(prev);
      if (next.has(colId)) {
        next.delete(colId);
      } else {
        next.add(colId);
      }
      return next;
    });
    setActiveMenuColId(null);
  };

  const handleSaveRename = (colId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameColumn(colId, trimmed);
    }
    setRenamingColId(null);
  };

  // TanStack Column Definitions (Stable: strictly cached by columns schema)
  const tableColumns = useMemo<ColumnDef<GridRow>[]>(() => {
    const cols: ColumnDef<GridRow>[] = [
      {
        id: '__row_index__',
        enableGlobalFilter: false,
        header: (info) => {
          const meta = (info.table.options.meta as DataGridTableMeta) || {};
          const rowCount = info.table.getRowCount();
          const isAllSelected =
            meta.selectedRowIds?.size === rowCount && rowCount > 0;
          return (
            <button
              type="button"
              onClick={meta.handleToggleSelectAllRows}
              title={isAllSelected ? 'Deselect all rows' : 'Select all rows'}
              aria-label={
                isAllSelected ? 'Deselect all rows' : 'Select all rows'
              }
              className="w-full h-[26px] flex items-center justify-center cursor-pointer text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-colors"
            >
              {isAllSelected ? (
                <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
              ) : (
                <span className="font-mono text-[11px]">#</span>
              )}
            </button>
          );
        },
        size: 44,
        enableSorting: false,
        cell: (info) => {
          const meta = (info.table.options.meta as DataGridTableMeta) || {};
          const isRowSelected = meta.selectedRowIds?.has(info.row.original.id);
          return (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                meta.handleToggleSelectRow?.(
                  info.row.original.id,
                  e.shiftKey,
                  e.ctrlKey || e.metaKey,
                );
              }}
              title={
                isRowSelected
                  ? 'Row selected (Click to deselect)'
                  : 'Click to select row (Shift+Click range, Ctrl+Click multi)'
              }
              className={`flex items-center justify-center w-full h-full font-mono text-[11px] select-none cursor-pointer transition-colors ${
                isRowSelected
                  ? 'bg-[var(--vs-bg-hover)] text-[var(--vs-fg-success)] font-semibold'
                  : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-surface)]'
              }`}
            >
              {isRowSelected ? (
                <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
              ) : (
                <span>{info.row.index + 1}</span>
              )}
            </button>
          );
        },
      },
    ];

    for (const col of columns) {
      cols.push({
        id: col.id,
        accessorKey: col.id,
        header: ({ column, table }) => {
          const meta = (table.options.meta as DataGridTableMeta) || {};
          const isSorted = column.getIsSorted();
          const filterVal = (column.getFilterValue() as string) ?? '';
          const isColSelected = meta.selectedColIds?.has(col.id);
          const isPinned = meta.pinnedColIds?.has(col.id);
          const isRenaming = meta.renamingColId === col.id;

          return (
            <div className="w-full">
              {isRenaming ? (
                <input
                  type="text"
                  value={meta.renameDraft}
                  onChange={(e) => meta.setRenameDraft?.(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') meta.handleSaveRename?.(col.id);
                    if (e.key === 'Escape') meta.setRenamingColId?.(null);
                  }}
                  onBlur={() => meta.handleSaveRename?.(col.id)}
                  className="bg-[var(--vs-bg-surface)] text-[11px] text-[var(--vs-fg-active)] border border-[var(--vs-fg-success)] rounded px-1 py-0.5 outline-none w-full"
                />
              ) : (
                <button
                  type="button"
                  onClick={(e) =>
                    meta.handleToggleSelectCol?.(
                      col.id,
                      e.shiftKey,
                      e.ctrlKey || e.metaKey,
                    )
                  }
                  onDoubleClick={() => meta.handleStartRename?.(col)}
                  title={
                    isColSelected
                      ? `${col.name} (Selected. Click to deselect)`
                      : `${col.name} (Click to select column, double-click to rename, right-click for options)`
                  }
                  className={`flex items-center w-full h-[26px] px-1.5 group/header text-left cursor-pointer transition-colors ${
                    isColSelected
                      ? 'text-[var(--vs-fg-success)]'
                      : 'hover:bg-[var(--vs-bg-menu)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                  }`}
                >
                  <span className="flex items-center space-x-1 overflow-hidden w-full min-w-0">
                    <span className="font-medium text-[11px] leading-none overflow-hidden whitespace-nowrap select-none">
                      {col.name}
                    </span>
                    {isPinned && (
                      <Pin className="w-3 h-3 text-[var(--vs-fg-info)] flex-shrink-0" />
                    )}
                    {meta.diffState?.insertedColIds?.has(col.id) && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[var(--vs-fg-success)] ml-1 shrink-0"
                        title="Added by agent"
                      />
                    )}
                    {isSorted === 'asc' && (
                      <ArrowUp className="w-3 h-3 text-[var(--vs-fg-success)] flex-shrink-0" />
                    )}
                    {isSorted === 'desc' && (
                      <ArrowDown className="w-3 h-3 text-[var(--vs-fg-success)] flex-shrink-0" />
                    )}
                    {filterVal && (
                      <span
                        title={`Filtered by: "${filterVal}"`}
                        className="flex-shrink-0 flex items-center"
                      >
                        <Filter className="w-3 h-3 text-[var(--vs-fg-success)]" />
                      </span>
                    )}
                  </span>
                </button>
              )}
            </div>
          );
        },
        cell: (info) => {
          const meta = (info.table.options.meta as DataGridTableMeta) || {};
          const val = (info.getValue() as string) ?? '';
          const isDoi =
            col.type === 'doi' ||
            col.id.toLowerCase().includes('doi') ||
            col.name.toLowerCase().includes('doi');
          const rowOriginal = info.row.original;
          const cellProvenance = rowOriginal._provenance?.[col.id];

          return (
            <GridCell
              initialValue={val}
              rowId={info.row.original.id}
              colId={col.id}
              colName={col.name}
              isDoi={isDoi}
              onFocusCell={meta.setFocusedColId}
              onSelectCell={meta.handleSelectCell}
              diff={meta.diffState?.updatedCells?.get(
                `${info.row.original.id}:${col.id}`,
              )}
              paperSuggestions={meta.paperSuggestions}
              provenance={cellProvenance}
              onUpdateCell={meta.onUpdateCell}
            />
          );
        },
      });
    }

    return cols;
  }, [columns]);

  const table = useReactTable({
    data: rows,
    columns: tableColumns,
    getRowId: (row) => row.id,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      globalFilter: globalFilter ?? '',
    },
    meta: {
      activeCell,
      setActiveCell,
      handleSelectCell,
      focusedColId,
      setFocusedColId,
      selectedColIds,
      selectedRowIds,
      pinnedColIds,
      activeMenuColId,
      setActiveMenuColId,
      renamingColId,
      setRenamingColId,
      renameDraft,
      setRenameDraft,
      colMenuPos,
      setColMenuPos,
      paperSuggestions,
      diffState,
      onUpdateCell,
      onDeleteRow,
      onDeleteColumn,
      onMoveColumnLeft,
      onMoveColumnRight,
      handleToggleSelectAllRows,
      handleToggleSelectRow,
      handleToggleSelectCol,
      handleStartRename,
      handleSaveRename,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: onGlobalFilterChange,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div
      onClick={() => {
        setActiveMenuColId(null);
        if (renamingColId) setRenamingColId(null);
        setFocusedColId(null);
        if (!isPillPinned) {
          setActiveCell(null);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setActiveMenuColId(null);
          setRenamingColId(null);
          setFocusedColId(null);
        }
      }}
      className="h-full w-full flex flex-col bg-[var(--vs-bg-editor)] overflow-hidden select-none font-sans"
    >
      <div className="flex-1 overflow-auto">
        <table
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setActiveMenuColId(null);
              setRenamingColId(null);
              setFocusedColId(null);
            }
          }}
          className="w-max min-w-full border-collapse text-left border-spacing-0 table-fixed"
        >
          <thead className="sticky top-0 z-20 bg-[var(--vs-bg-editor)] border-b border-[var(--vs-border-subtle)] shadow-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="h-[26px]">
                {headerGroup.headers.map((header) => {
                  const isIndex = header.id === '__row_index__';
                  const isPinned = pinnedColIds.has(header.id);
                  const isDragTarget =
                    dragOverColId === header.id && draggedColId !== header.id;
                  const colWidth = isIndex
                    ? 44
                    : columnWidths[header.id] || 150;

                  // Compute left sticky offset: index is at left: 0 (44px wide). Pinned columns stack after index.
                  let stickyLeft: number | undefined = undefined;
                  if (isIndex) {
                    stickyLeft = 0;
                  } else if (isPinned) {
                    let currentOffset = 44;
                    for (const pId of Array.from(pinnedColIds)) {
                      if (pId === header.id) break;
                      currentOffset += columnWidths[pId] || 150;
                    }
                    stickyLeft = currentOffset;
                  }

                  return (
                    <th
                      key={header.id}
                      onContextMenu={(e) => {
                        if (isIndex) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setCanvasContextMenuPos({
                          x: e.clientX,
                          y: e.clientY,
                          type: 'column',
                          colId: header.id,
                        });
                      }}
                      draggable={!isIndex && !isPinned}
                      onDragStart={(e) => {
                        if (isIndex || isPinned) return;
                        e.dataTransfer.setData('text/plain', header.id);
                        setDraggedColId(header.id);
                      }}
                      onDragOver={(e) => {
                        if (isIndex) return;
                        e.preventDefault();
                        setDragOverColId(header.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverColId === header.id) setDragOverColId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (
                          !draggedColId ||
                          draggedColId === header.id ||
                          isIndex
                        ) {
                          setDraggedColId(null);
                          setDragOverColId(null);
                          return;
                        }
                        const fromIdx = columns.findIndex(
                          (c) => c.id === draggedColId,
                        );
                        const toIdx = columns.findIndex(
                          (c) => c.id === header.id,
                        );
                        if (fromIdx !== -1 && toIdx !== -1) {
                          onReorderColumns(fromIdx, toIdx);
                        }
                        setDraggedColId(null);
                        setDragOverColId(null);
                      }}
                      style={{
                        width: colWidth,
                        minWidth: colWidth,
                        maxWidth: colWidth,
                        left:
                          stickyLeft !== undefined
                            ? `${stickyLeft}px`
                            : undefined,
                      }}
                      className={`relative border-r border-[var(--vs-border-subtle)] font-normal text-xs text-[var(--vs-fg-muted)] p-0 select-none h-[26px] ${
                        isIndex
                          ? 'text-center bg-[var(--vs-bg-editor)] sticky z-30'
                          : isPinned
                            ? 'text-left bg-[var(--vs-bg-editor)] sticky z-20 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.5)]'
                            : 'text-left bg-[var(--vs-bg-editor)]'
                      } ${isDragTarget ? 'border-l-2 border-l-[var(--vs-accent)] bg-[var(--vs-bg-surface)]' : ''} ${
                        draggedColId === header.id ? 'opacity-40' : ''
                      }`}
                    >
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext(),
                      )}
                      {!isIndex && (
                        <div
                          onMouseDown={(e) =>
                            handleColResizeStart(header.id, e)
                          }
                          role="separator"
                          tabIndex={0}
                          aria-label="Resize column"
                          onKeyDown={(event) => {
                            if (
                              event.key === 'ArrowLeft' ||
                              event.key === 'ArrowRight'
                            ) {
                              event.preventDefault();
                              const delta =
                                event.key === 'ArrowLeft' ? -10 : 10;
                              setColumnWidths((prev) => ({
                                ...prev,
                                [header.id]: Math.max(
                                  60,
                                  Math.min(
                                    800,
                                    (prev[header.id] || 150) + delta,
                                  ),
                                ),
                              }));
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                          }}
                          draggable={false}
                          className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-20"
                        />
                      )}
                    </th>
                  );
                })}
                {/* Minimalist In-Grid + Column Header */}
                {onAddColumn && (
                  <th
                    style={{ width: 40, minWidth: 40 }}
                    className="border-r border-[var(--vs-border-subtle)] p-0 text-center bg-[var(--vs-bg-editor)] select-none h-[26px]"
                  >
                    <button
                      type="button"
                      onClick={onAddColumn}
                      title="Add a new column"
                      className="w-full h-[26px] min-h-[26px] flex items-center justify-center text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-info)] hover:bg-[var(--vs-bg-menu)] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </th>
                )}
              </tr>
            ))}
          </thead>

          <tbody className="divide-y divide-[var(--vs-border-subtle)]">
            {table.getRowModel().rows.map((row) => {
              const isRowSelected = selectedRowIds.has(row.original.id);
              const explicitRowHeight = rowHeights[row.original.id];
              const rowHeight = explicitRowHeight ?? 30;

              return (
                <tr
                  key={row.id}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setCanvasContextMenuPos({
                      x: e.clientX,
                      y: e.clientY,
                      type: 'row',
                      rowId: row.original.id,
                    });
                  }}
                  style={
                    explicitRowHeight !== undefined
                      ? { height: `${explicitRowHeight}px` }
                      : { minHeight: `${rowHeight}px` }
                  }
                  className={`group transition-colors ${
                    isRowSelected
                      ? 'bg-[var(--vs-bg-hover)]/60 hover:bg-[var(--vs-bg-hover)]'
                      : 'hover:bg-[var(--vs-bg-surface)]'
                  }`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const isIndex = cell.column.id === '__row_index__';
                    const isPinned = pinnedColIds.has(cell.column.id);
                    const isColSelected = selectedColIds.has(cell.column.id);
                    const isCellActive =
                      !isIndex &&
                      activeCell?.rowId === row.original.id &&
                      activeCell?.colId === cell.column.id;
                    const isInsertedRow =
                      isIndex && diffState?.insertedRowIds.has(row.original.id);
                    const colWidth = isIndex
                      ? 44
                      : columnWidths[cell.column.id] || 150;

                    let stickyLeft: number | undefined = undefined;
                    if (isIndex) {
                      stickyLeft = 0;
                    } else if (isPinned) {
                      let currentOffset = 44;
                      for (const pId of Array.from(pinnedColIds)) {
                        if (pId === cell.column.id) break;
                        currentOffset += columnWidths[pId] || 150;
                      }
                      stickyLeft = currentOffset;
                    }

                    return (
                      <td
                        key={cell.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (isIndex) {
                            setCanvasContextMenuPos({
                              x: e.clientX,
                              y: e.clientY,
                              type: 'row',
                              rowId: row.original.id,
                            });
                          } else {
                            setCanvasContextMenuPos({
                              x: e.clientX,
                              y: e.clientY,
                              type: 'cell',
                              rowId: row.original.id,
                              colId: cell.column.id,
                              cellValue: String(cell.getValue() ?? ''),
                            });
                          }
                        }}
                        style={{
                          width: colWidth,
                          minWidth: colWidth,
                          maxWidth: colWidth,
                          ...(explicitRowHeight !== undefined
                            ? { height: `${explicitRowHeight}px` }
                            : { minHeight: `${rowHeight}px` }),
                          left:
                            stickyLeft !== undefined
                              ? `${stickyLeft}px`
                              : undefined,
                        }}
                        className={`relative border-r border-[var(--vs-border-subtle)] p-0 align-top select-text ${
                          isIndex
                            ? 'sticky z-10 bg-[var(--vs-bg-editor)]'
                            : isPinned
                              ? 'sticky z-10 bg-[var(--vs-bg-editor)] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.5)]'
                              : ''
                        } ${isInsertedRow ? 'border-l-2 border-l-[var(--vs-fg-success)]' : ''} ${
                          isColSelected ? 'bg-[var(--vs-fg-active)]/[0.02]' : ''
                        } ${isCellActive ? 'ring-1 ring-[var(--vs-accent)] ring-inset bg-[var(--vs-accent)]/10 z-10' : ''}`}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                        {isIndex && (
                          <div
                            onMouseDown={(e) =>
                              handleRowResizeStart(row.original.id, e)
                            }
                            role="separator"
                            tabIndex={0}
                            aria-label="Resize row"
                            onKeyDown={(event) => {
                              if (
                                event.key === 'ArrowUp' ||
                                event.key === 'ArrowDown'
                              ) {
                                event.preventDefault();
                                const delta = event.key === 'ArrowUp' ? -5 : 5;
                                setRowHeights((prev) => ({
                                  ...prev,
                                  [row.original.id]: Math.max(
                                    24,
                                    Math.min(
                                      400,
                                      (prev[row.original.id] || 30) + delta,
                                    ),
                                  ),
                                }));
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                            }}
                            draggable={false}
                            className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize z-20"
                          />
                        )}
                      </td>
                    );
                  })}
                  {onAddColumn && (
                    <td className="border-r border-[var(--vs-border-subtle)] p-0 bg-[var(--vs-bg-editor)]/40" />
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="p-2 border-t border-[var(--vs-border-subtle)]">
          <button
            type="button"
            onClick={onAddRow}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-xs text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-menu)] border border-dashed border-[var(--vs-border-separator)] hover:border-[var(--vs-border-subtle)] rounded transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{addRowLabel || 'Add Row'}</span>
          </button>
        </div>
      </div>

      {/* Floating Multi-Selection Action Toolbar */}
      <GridSelectionToolbar
        selectedRowIds={selectedRowIds}
        selectedColIds={selectedColIds}
        hasAgentDiff={hasAgentChanges}
        activeCell={activeCell}
        isPinned={isPillPinned}
        onTogglePin={handleTogglePinPill}
        onUpdateActiveCellValue={handleUpdateActiveCellValue}
        onClearActiveCell={() => setActiveCell(null)}
        onAcceptAgentDiff={acceptDiff}
        onRejectAgentDiff={rejectDiff}
        onSplitRow={
          onSplitRow
            ? (rowId) => {
                onSplitRow(rowId);
                setSelectedRowIds(new Set());
              }
            : undefined
        }
        onMergeRows={
          onMergeRows
            ? () => {
                onMergeRows(Array.from(selectedRowIds));
                setSelectedRowIds(new Set());
              }
            : undefined
        }
        onOpenMergeColumnsModal={() => setIsMergeModalOpen(true)}
        onDeleteSelectedRows={handleDeleteSelected}
        onRenameColumn={handleStartRenameById}
        onDeleteSelectedColumns={handleDeleteSelectedColumns}
        onClearSelection={() => {
          setSelectedRowIds(new Set());
          setSelectedColIds(new Set());
          setActiveCell(null);
          dismissDiff();
        }}
      />

      {/* Merge Columns Modal */}
      <MergeColumnsModal
        isOpen={isMergeModalOpen}
        selectedColumnIds={Array.from(selectedColIds)}
        columns={columns}
        rows={rows}
        onClose={() => setIsMergeModalOpen(false)}
        onConfirm={(options) => {
          if (onMergeColumns) onMergeColumns(options);
          setSelectedColIds(new Set());
        }}
      />

      {/* Fixed Contextual Column Options Popover (Never clipped by table/container boundaries) */}
      {activeMenuColId &&
        colMenuPos &&
        (() => {
          const targetCol = columns.find((c) => c.id === activeMenuColId);
          if (!targetCol) return null;
          const targetColumnInstance = table.getColumn(activeMenuColId);
          const isPinned = pinnedColIds.has(activeMenuColId);
          const isColSelected = selectedColIds.has(activeMenuColId);
          const filterVal =
            (targetColumnInstance?.getFilterValue() as string) ?? '';
          const colIndex = columns.findIndex((c) => c.id === activeMenuColId);
          const isFirst = colIndex === 0;
          const isLast = colIndex === columns.length - 1;

          return (
            <div
              style={{
                position: 'fixed',
                top: `${colMenuPos.top}px`,
                left: `${colMenuPos.left}px`,
                zIndex: 9999,
              }}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="w-48 bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] rounded shadow-2xl py-1 text-xs select-none animate-in fade-in zoom-in-95 duration-100"
            >
              {/* Filter Input */}
              <div className="px-3 py-2 border-b border-[var(--vs-border-separator)]">
                <div className="flex items-center justify-between text-[11px] text-[var(--vs-fg-muted)] mb-1">
                  <span className="flex items-center space-x-1">
                    <Filter className="w-3 h-3 text-[var(--vs-fg-success)]" />
                    <span>Filter Column</span>
                  </span>
                  {filterVal && (
                    <button
                      type="button"
                      onClick={() =>
                        targetColumnInstance?.setFilterValue(undefined)
                      }
                      className="text-[10px] text-[var(--vs-fg-danger)] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  placeholder="Search column..."
                  value={filterVal}
                  onChange={(e) =>
                    targetColumnInstance?.setFilterValue(e.target.value)
                  }
                  className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded px-1.5 py-1 text-xs text-[var(--vs-fg-active)] outline-none focus:border-[var(--vs-fg-success)]"
                />
              </div>

              <button
                type="button"
                onClick={() => handleTogglePinColumn(targetCol.id)}
                className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
              >
                {isPinned ? (
                  <>
                    <PinOff className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
                    <span>Unpin from Left</span>
                  </>
                ) : (
                  <>
                    <Pin className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
                    <span>Pin to Left</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  handleToggleSelectCol(targetCol.id, false, true);
                  setActiveMenuColId(null);
                  setColMenuPos(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
              >
                <Columns className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
                <span>
                  {isColSelected ? 'Deselect Column' : 'Select for Merge'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleStartRename(targetCol);
                  setColMenuPos(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
                <span>Rename Column</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  targetColumnInstance?.toggleSorting(false);
                  setActiveMenuColId(null);
                  setColMenuPos(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
              >
                <ArrowUp className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
                <span>Sort Ascending</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  targetColumnInstance?.toggleSorting(true);
                  setActiveMenuColId(null);
                  setColMenuPos(null);
                }}
                className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
              >
                <ArrowDown className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
                <span>Sort Descending</span>
              </button>

              <div className="h-[1px] bg-[var(--vs-border-separator)] my-1" />

              <button
                type="button"
                disabled={isFirst}
                onClick={() => {
                  onMoveColumnLeft(targetCol.id);
                  setActiveMenuColId(null);
                  setColMenuPos(null);
                }}
                className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                  isFirst
                    ? 'text-[var(--vs-fg-muted)] cursor-not-allowed'
                    : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] cursor-pointer'
                }`}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Move Left</span>
              </button>

              <button
                type="button"
                disabled={isLast}
                onClick={() => {
                  onMoveColumnRight(targetCol.id);
                  setActiveMenuColId(null);
                  setColMenuPos(null);
                }}
                className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                  isLast
                    ? 'text-[var(--vs-fg-muted)] cursor-not-allowed'
                    : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] cursor-pointer'
                }`}
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Move Right</span>
              </button>

              <div className="h-[1px] bg-[var(--vs-border-separator)] my-1" />

              {onToggleColumnVisibility && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleColumnVisibility(targetCol.id);
                    setActiveMenuColId(null);
                    setColMenuPos(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5 text-[var(--vs-fg-muted)]" />
                  <span>Hide Column</span>
                </button>
              )}

              {targetCol.isEssential ||
              targetCol.type === 'doi' ||
              targetCol.id === 'doi' ? (
                <div
                  title="Essential column cannot be deleted. Clear table to remove."
                  className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-muted)] flex items-center justify-between cursor-not-allowed opacity-50 select-none"
                >
                  <div className="flex items-center space-x-2">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Column</span>
                  </div>
                  <Lock className="w-3 h-3 text-[var(--vs-fg-warning)]" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteColumn(targetCol.id);
                    setActiveMenuColId(null);
                    setColMenuPos(null);
                  }}
                  className="w-full text-left px-3 py-1.5 text-[var(--vs-fg-danger)] hover:bg-[var(--vs-bg-hover)] flex items-center space-x-2 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Column</span>
                </button>
              )}
            </div>
          );
        })()}

      {/* Grid Canvas Context Menu */}
      {canvasContextMenuPos && (
        <GridCanvasContextMenu
          position={canvasContextMenuPos}
          columns={columns}
          rows={rows}
          selectedRowIds={selectedRowIds}
          selectedColIds={selectedColIds}
          pinnedColIds={pinnedColIds}
          onClose={() => setCanvasContextMenuPos(null)}
          onInsertRowAbove={(rId) =>
            onInsertRowAbove ? onInsertRowAbove(rId) : onAddRow()
          }
          onInsertRowBelow={(rId) =>
            onInsertRowBelow ? onInsertRowBelow(rId) : onAddRow()
          }
          onSplitRow={onSplitRow}
          onMergeRows={onMergeRows}
          onDeleteRow={onDeleteRow}
          onDeleteSelectedRows={handleDeleteSelected}
          onCopyRowValues={(rId) => {
            const target = rows.find((r) => r.id === rId);
            if (target) {
              const vals = columns.map((c) => target[c.id] ?? '').join('\t');
              navigator.clipboard.writeText(vals);
            }
          }}
          onTogglePinColumn={handleTogglePinColumn}
          onStartRenameColumn={(col) => handleStartRename(col)}
          onSortColumn={(cId, desc) => {
            const colInst = table.getColumn(cId);
            colInst?.toggleSorting(desc);
          }}
          onMoveColumnLeft={onMoveColumnLeft}
          onMoveColumnRight={onMoveColumnRight}
          onDeleteColumn={onDeleteColumn}
          onToggleColumnVisibility={onToggleColumnVisibility}
          onOpenMergeColumnsModal={() => setIsMergeModalOpen(true)}
          onCopyCell={(val) => {
            navigator.clipboard.writeText(val);
          }}
          onPasteCell={async (rId, cId) => {
            try {
              const text = await navigator.clipboard.readText();
              onUpdateCell(rId, cId, text);
            } catch (err) {
              console.error('Failed to paste from clipboard:', err);
            }
          }}
        />
      )}
    </div>
  );
};

export default DataGridTable;
