import React, { useMemo, useState } from 'react';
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
  GripVertical
} from 'lucide-react';
import { GridColumn, GridRow } from './DataGridWorkspace';
import { GridCell } from './GridCell';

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
}) => {
  const [activeMenuColId, setActiveMenuColId] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Drag and drop column reordering state
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  const handleStartRename = (col: GridColumn) => {
    setRenamingColId(col.id);
    setRenameDraft(col.name);
    setActiveMenuColId(null);
  };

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
        header: '#',
        size: 44,
        enableSorting: false,
        cell: (info) => (
          <div className="flex items-center justify-between px-1.5 text-[#666666] font-mono text-[11px] select-none group-hover:text-[#999999]">
            <span>{info.row.index + 1}</span>
            <button
              onClick={() => onDeleteRow(info.row.original.id)}
              className="opacity-0 group-hover:opacity-100 hover:text-[#f48771] p-0.5 rounded cursor-pointer transition-opacity"
              title="Delete row"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        ),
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

          return (
            <div 
              onClick={() => {
                if (renamingColId !== col.id) {
                  column.toggleSorting();
                }
              }}
              className="flex items-center justify-between w-full group/header px-2 py-1.5 cursor-pointer hover:bg-[#202020] transition-colors"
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

          return (
            <GridCell
              initialValue={val}
              rowId={info.row.original.id}
              colId={col.id}
              isDoi={isDoi}
              paperSuggestions={paperSuggestions}
              onUpdateCell={onUpdateCell}
            />
          );
        },
      });
    });

    return cols;
  }, [columns, activeMenuColId, renamingColId, renameDraft, paperSuggestions, onDeleteRow, onDeleteColumn, onUpdateCell, onMoveColumnLeft, onMoveColumnRight]);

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
            {table.getRowModel().rows.map((row) => (
              <tr 
                key={row.id} 
                className="group h-[30px] hover:bg-[#232323] transition-colors"
              >
                {row.getVisibleCells().map((cell) => {
                  const isIndex = cell.column.id === '__row_index__';
                  return (
                    <td
                      key={cell.id}
                      className={`border-r border-[#242424] p-0 h-[30px] ${
                        isIndex ? 'bg-[#181818] group-hover:bg-[#1c1c1c] sticky left-0 z-10' : ''
                      }`}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))}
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
    </div>
  );
};

export default DataGridTable;
