import React, { useMemo, useState, useEffect, useCallback } from 'react';
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  flexRender,
  ColumnDef,
  SortingState,
  ColumnFiltersState,
} from '@tanstack/react-table';
import { 
  Plus, 
  Trash2, 
  MoreHorizontal, 
  ArrowUp, 
  ArrowDown, 
  ArrowLeft, 
  ArrowRight, 
  Edit2,
  Filter,
  GripVertical,
  Check,
  Columns
} from 'lucide-react';
import { GridColumn, GridRow } from './DataGridWorkspace';
import { GridCell } from './GridCell';
import { GridSelectionToolbar } from './GridSelectionToolbar';
import { MergeColumnsModal } from './MergeColumnsModal';
import { useAgentDiff } from '../../hooks/useAgentDiff';
import { MergeColumnsOptions } from '../../utils/gridOperations';

interface DataGridTableProps {
  columns: GridColumn[];
  rows: GridRow[];
  paperSuggestions?: Array<{ doi: string; title: string; authors?: string[] }>;
  onUpdateCell: (rowId: string, colId: string, value: string) => void;
  onAddRow: () => void;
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
}

export const DataGridTable: React.FC<DataGridTableProps> = ({
  columns,
  rows,
  paperSuggestions,
  onUpdateCell,
  onAddRow,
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
}) => {
  const [activeMenuColId, setActiveMenuColId] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Selection state
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [selectedColIds, setSelectedColIds] = useState<Set<string>>(new Set());
  const [lastSelectedRowIdx, setLastSelectedRowIdx] = useState<number | null>(null);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);

  // Drag and drop column reordering state
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);
  const { diffState, hasAgentChanges, acceptDiff, rejectDiff, dismissDiff } = useAgentDiff();

  // Keyboard shortcut: Escape clears selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRowIds(new Set());
        setSelectedColIds(new Set());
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
    [rows, lastSelectedRowIdx]
  );

  const [lastSelectedColIdx, setLastSelectedColIdx] = useState<number | null>(null);

  const handleToggleSelectCol = useCallback(
    (colId: string, isShift: boolean, isCtrl: boolean) => {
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
    [columns, lastSelectedColIdx]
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
      selectedRowIds.forEach((id) => onDeleteRow(id));
    }
    setSelectedRowIds(new Set());
  }, [selectedRowIds, onDeleteMultipleRows, onDeleteRow]);

  const handleStartRename = (col: GridColumn) => {
    setRenamingColId(col.id);
    setRenameDraft(col.name);
    setActiveMenuColId(null);
  };

  const handleStartRenameById = useCallback((colId: string) => {
    const targetCol = columns.find((c) => c.id === colId);
    if (targetCol) {
      handleStartRename(targetCol);
    }
  }, [columns]);

  const handleDeleteSelectedColumns = useCallback((colIds: string[]) => {
    colIds.forEach((id) => onDeleteColumn(id));
    setSelectedColIds(new Set());
  }, [onDeleteColumn]);

  const handleSaveRename = (colId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      onRenameColumn(colId, trimmed);
    }
    setRenamingColId(null);
  };

  // TanStack Column Definitions
  const tableColumns = useMemo<ColumnDef<GridRow>[]>(() => {
    const cols: ColumnDef<GridRow>[] = [
      {
        id: '__row_index__',
        header: () => (
          <div 
            onClick={handleToggleSelectAllRows}
            title={selectedRowIds.size === rows.length && rows.length > 0 ? "Deselect all rows" : "Select all rows"}
            className="w-full h-full flex items-center justify-center cursor-pointer hover:text-white"
          >
            {rows.length > 0 && selectedRowIds.size === rows.length ? (
              <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
            ) : (
              <span>#</span>
            )}
          </div>
        ),
        size: 44,
        enableSorting: false,
        cell: (info) => {
          const isRowSelected = selectedRowIds.has(info.row.original.id);
          return (
            <div 
              onClick={(e) => {
                e.stopPropagation();
                handleToggleSelectRow(info.row.original.id, e.shiftKey, e.ctrlKey || e.metaKey);
              }}
              title={isRowSelected ? "Row selected (Click to deselect)" : "Click to select row (Shift+Click range, Ctrl+Click multi)"}
              className={`flex items-center justify-center w-full h-[30px] font-mono text-[11px] select-none cursor-pointer transition-colors ${
                isRowSelected 
                  ? 'bg-[#2a2d2e] text-[#4ec9b0] font-semibold' 
                  : 'text-[#666666] hover:text-[#cccccc] hover:bg-[#252525]'
              }`}
            >
              {isRowSelected ? (
                <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
              ) : (
                <span>{info.row.index + 1}</span>
              )}
            </div>
          );
        },
      },
    ];

    columns.forEach((col, index) => {
      const isFirst = index === 0;
      const isLast = index === columns.length - 1;

      cols.push({
        id: col.id,
        accessorKey: col.id,
        header: ({ column }) => {
          const isSorted = column.getIsSorted();
          const filterVal = (column.getFilterValue() as string) ?? '';
          const isColSelected = selectedColIds.has(col.id);

          return (
            <div 
              onClick={(e) => {
                if (renamingColId === col.id) return;
                handleToggleSelectCol(col.id, e.shiftKey, e.ctrlKey || e.metaKey);
              }}
              title={
                isColSelected
                  ? `${col.name} (Selected. Click to deselect)`
                  : `${col.name} (Click to select column, Shift/Ctrl for multi)`
              }
              className={`flex items-center justify-between w-full group/header px-2 py-1.5 cursor-pointer transition-colors ${
                isColSelected
                  ? 'bg-[#2a2d2e] text-white border-b-2 border-b-[#007acc]'
                  : 'hover:bg-[#202020]'
              }`}
            >
              <div className="flex items-center space-x-1.5 overflow-hidden flex-1">
                <GripVertical className="w-3 h-3 text-[#555555] opacity-0 group-hover/header:opacity-100 cursor-grab flex-shrink-0 transition-opacity" />

                {renamingColId === col.id ? (
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveRename(col.id);
                      if (e.key === 'Escape') setRenamingColId(null);
                    }}
                    onBlur={() => handleSaveRename(col.id)}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    className="bg-[#2a2a2a] text-xs text-white border border-[#4ec9b0] rounded px-1 py-0.5 outline-none w-full"
                  />
                ) : (
                  <span 
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleStartRename(col);
                    }}
                    className="font-medium text-[#cccccc] truncate text-xs hover:text-white" 
                    title={`${col.name} (Double-click to rename, drag to reorder)`}
                  >
                    {col.name}
                  </span>
                )}

                {col.isMetadata && (
                  <span className="text-[10px] text-[#4ec9b0] font-mono bg-[#4ec9b0]/10 px-1 rounded flex-shrink-0">
                    PMC
                  </span>
                )}

                {diffState?.insertedColIds.has(col.id) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#4ec9b0] ml-1 shrink-0" title="Added by agent" />
                )}

                {isSorted === 'asc' && <ArrowUp className="w-3 h-3 text-[#4ec9b0] flex-shrink-0" />}
                {isSorted === 'desc' && <ArrowDown className="w-3 h-3 text-[#4ec9b0] flex-shrink-0" />}
                {filterVal && (
                  <span title={`Filtered by: "${filterVal}"`} className="flex-shrink-0 flex items-center">
                    <Filter className="w-3 h-3 text-[#4ec9b0]" />
                  </span>
                )}
              </div>
              
              <div className="relative flex-shrink-0 ml-1">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuColId(activeMenuColId === col.id ? null : col.id);
                  }}
                  className="opacity-0 group-hover/header:opacity-100 p-0.5 text-[#858585] hover:text-white rounded hover:bg-[#333333] transition-opacity cursor-pointer"
                  title="Column options"
                >
                  <MoreHorizontal className="w-3.5 h-3.5" />
                </button>

                {activeMenuColId === col.id && (
                  <div 
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-0 top-6 z-50 w-48 bg-[#252526] border border-[#3c3c3c] rounded shadow-xl py-1 text-xs select-none"
                  >
                    {/* Filter Input */}
                    <div className="px-3 py-2 border-b border-[#333333]">
                      <div className="flex items-center justify-between text-[11px] text-[#858585] mb-1">
                        <span className="flex items-center space-x-1">
                          <Filter className="w-3 h-3 text-[#4ec9b0]" />
                          <span>Filter Column</span>
                        </span>
                        {filterVal && (
                          <button
                            onClick={() => column.setFilterValue(undefined)}
                            className="text-[10px] text-[#f48771] hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        placeholder="Search column..."
                        value={filterVal}
                        onChange={(e) => column.setFilterValue(e.target.value)}
                        className="w-full bg-[#1e1e1e] border border-[#3c3c3c] rounded px-1.5 py-1 text-xs text-white outline-none focus:border-[#4ec9b0]"
                      />
                    </div>

                    <button
                      onClick={() => {
                        handleToggleSelectCol(col.id, false, true);
                        setActiveMenuColId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-[#cccccc] hover:bg-[#323233] flex items-center space-x-2 cursor-pointer"
                    >
                      <Columns className="w-3.5 h-3.5 text-[#4ec9b0]" />
                      <span>{isColSelected ? 'Deselect Column' : 'Select for Merge'}</span>
                    </button>

                    <button
                      onClick={() => handleStartRename(col)}
                      className="w-full text-left px-3 py-1.5 text-[#cccccc] hover:bg-[#323233] flex items-center space-x-2 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#858585]" />
                      <span>Rename Column</span>
                    </button>

                    <button
                      onClick={() => {
                        column.toggleSorting(false);
                        setActiveMenuColId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-[#cccccc] hover:bg-[#323233] flex items-center space-x-2 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5 text-[#858585]" />
                      <span>Sort Ascending</span>
                    </button>

                    <button
                      onClick={() => {
                        column.toggleSorting(true);
                        setActiveMenuColId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-[#cccccc] hover:bg-[#323233] flex items-center space-x-2 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5 text-[#858585]" />
                      <span>Sort Descending</span>
                    </button>

                    <div className="h-[1px] bg-[#333333] my-1" />

                    <button
                      disabled={isFirst}
                      onClick={() => {
                        onMoveColumnLeft(col.id);
                        setActiveMenuColId(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                        isFirst ? 'text-[#555555] cursor-not-allowed' : 'text-[#cccccc] hover:bg-[#323233] cursor-pointer'
                      }`}
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Move Left</span>
                    </button>

                    <button
                      disabled={isLast}
                      onClick={() => {
                        onMoveColumnRight(col.id);
                        setActiveMenuColId(null);
                      }}
                      className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                        isLast ? 'text-[#555555] cursor-not-allowed' : 'text-[#cccccc] hover:bg-[#323233] cursor-pointer'
                      }`}
                    >
                      <ArrowRight className="w-3.5 h-3.5" />
                      <span>Move Right</span>
                    </button>

                    <div className="h-[1px] bg-[#333333] my-1" />

                    <button
                      onClick={() => {
                        onDeleteColumn(col.id);
                        setActiveMenuColId(null);
                      }}
                      className="w-full text-left px-3 py-1.5 text-[#f48771] hover:bg-[#323233] flex items-center space-x-2 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Column</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        },
        cell: (info) => {
          const val = (info.getValue() as string) ?? '';
          const isDoi =
            col.type === 'doi' ||
            col.id.toLowerCase().includes('doi') ||
            col.name.toLowerCase().includes('doi');
          const rowOriginal = info.row.original;
          const cellProvenance = (rowOriginal._provenance as any)?.[col.id] || (rowOriginal._provenance as any)?._row;

          return (
            <GridCell
              initialValue={val}
              rowId={info.row.original.id}
              colId={col.id}
              isDoi={isDoi}
              diff={diffState?.updatedCells.get(`${info.row.original.id}:${col.id}`)}
              paperSuggestions={paperSuggestions}
              provenance={cellProvenance}
              onUpdateCell={onUpdateCell}
            />
          );
        },
      });
    });

    return cols;
  }, [
    columns,
    activeMenuColId,
    renamingColId,
    renameDraft,
    paperSuggestions,
    selectedRowIds,
    selectedColIds,
    rows.length,
    onDeleteRow,
    onDeleteColumn,
    onUpdateCell,
    onMoveColumnLeft,
    onMoveColumnRight,
    handleToggleSelectAllRows,
    handleToggleSelectRow,
    handleToggleSelectCol,
  ]);

  const table = useReactTable({
    data: rows,
    columns: tableColumns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div 
      onClick={() => {
        setActiveMenuColId(null);
        if (renamingColId) setRenamingColId(null);
      }}
      className="h-full w-full flex flex-col bg-[#1f1f1f] overflow-hidden select-none font-sans"
    >
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left border-spacing-0">
          <thead className="sticky top-0 z-20 bg-[#181818] border-b border-[#2b2b2b] shadow-sm">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="h-8">
                {headerGroup.headers.map((header) => {
                  const isIndex = header.id === '__row_index__';
                  const isDragTarget = dragOverColId === header.id && draggedColId !== header.id;

                  return (
                    <th
                      key={header.id}
                      draggable={!isIndex}
                      onDragStart={(e) => {
                        if (isIndex) return;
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
                        if (!draggedColId || draggedColId === header.id || isIndex) {
                          setDraggedColId(null);
                          setDragOverColId(null);
                          return;
                        }
                        const fromIdx = columns.findIndex((c) => c.id === draggedColId);
                        const toIdx = columns.findIndex((c) => c.id === header.id);
                        if (fromIdx !== -1 && toIdx !== -1) {
                          onReorderColumns(fromIdx, toIdx);
                        }
                        setDraggedColId(null);
                        setDragOverColId(null);
                      }}
                      style={{ width: isIndex ? 44 : undefined, minWidth: isIndex ? 44 : 160 }}
                      className={`border-r border-[#2b2b2b] font-normal text-xs text-[#858585] p-0 select-none transition-colors ${
                        isIndex ? 'text-center bg-[#181818] sticky left-0 z-30' : ''
                      } ${isDragTarget ? 'border-l-2 border-l-[#007acc] bg-[#232323]' : ''} ${
                        draggedColId === header.id ? 'opacity-40' : ''
                      }`}
                    >
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>

          <tbody className="divide-y divide-[#242424]">
            {table.getRowModel().rows.map((row) => {
              const isRowSelected = selectedRowIds.has(row.original.id);

              return (
                <tr 
                  key={row.id} 
                  className={`group min-h-[30px] transition-colors ${
                    isRowSelected ? 'bg-[#2a2d2e]/60 hover:bg-[#2a2d2e]' : 'hover:bg-[#232323]'
                  }`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const isIndex = cell.column.id === '__row_index__';
                    const isColSelected = selectedColIds.has(cell.column.id);
                    const isInsertedRow = isIndex && diffState?.insertedRowIds.has(row.original.id);

                    return (
                      <td
                        key={cell.id}
                        className={`border-r border-[#242424] p-0 min-h-[30px] align-top ${
                          isIndex ? 'sticky left-0 z-10' : ''
                        } ${isInsertedRow ? 'border-l-2 border-l-[#4ec9b0]' : ''} ${
                          isColSelected ? 'bg-[#ffffff]/[0.02]' : ''
                        }`}
                      >
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="p-2 border-t border-[#242424] flex items-center">
          <button
            onClick={onAddRow}
            className="flex items-center space-x-1.5 px-2.5 py-1 text-xs text-[#858585] hover:text-white hover:bg-[#282828] border border-dashed border-[#333333] hover:border-[#555555] rounded transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Row</span>
          </button>
        </div>
      </div>

      {/* Floating Multi-Selection Action Toolbar */}
      <GridSelectionToolbar
        selectedRowIds={selectedRowIds}
        selectedColIds={selectedColIds}
        hasAgentDiff={hasAgentChanges}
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
    </div>
  );
};

export default DataGridTable;
