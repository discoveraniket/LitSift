import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Plus, 
  Trash2, 
  Edit2,
  GripVertical
} from 'lucide-react';
import { 
  type GridColumn,
  type GridRow, 
  type ActiveGridState,
  loadActiveGridState, 
  saveActiveGridState, 
  subscribeToGridState 
} from '../../services/gridStateService';
import { GridCell } from '../grid/GridCell';
import { resolveDoiMetadata } from '../../services/doiMetadataService';

export interface ActivePaperContext {
  doi?: string;
  title?: string;
  fileBase: string;
}

interface BottomPanelDataGridProps {
  paperContext?: ActivePaperContext | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onOpenFullGrid?: () => void;
}

export const BottomPanelDataGrid: React.FC<BottomPanelDataGridProps> = ({
  paperContext,
  workspaceDirHandle,
  onOpenFullGrid: _onOpenFullGrid,
}) => {
  const [gridState, setGridState] = useState<ActiveGridState>(() => loadActiveGridState());

  useEffect(() => {
    setGridState(loadActiveGridState());
    const unsubscribe = subscribeToGridState((state) => {
      setGridState(state);
    });
    return unsubscribe;
  }, []);

  const { columns, rows } = gridState;

  // Filter rows matching active paper, or return all rows if no active paper is open
  const filteredRows = useMemo(() => {
    if (!paperContext) return rows;
    const targetDoi = (paperContext.doi || '').trim().toLowerCase();
    const targetTitle = (paperContext.title || '').trim().toLowerCase();
    const targetBase = (paperContext.fileBase || '').trim().toLowerCase();

    return rows.filter((r) => {
      // 1. Check DOI columns
      for (const col of columns) {
        const val = String(r[col.id] ?? '').trim().toLowerCase();
        if (!val) continue;

        const isDoiCol = col.type === 'doi' || col.id.toLowerCase().includes('doi') || col.name.toLowerCase().includes('doi');
        if (isDoiCol && targetDoi && val.includes(targetDoi)) {
          return true;
        }

        const isTitleCol = col.name.toLowerCase().includes('title') || col.id.toLowerCase().includes('title');
        if (isTitleCol) {
          if (targetTitle && (val.includes(targetTitle) || targetTitle.includes(val))) {
            return true;
          }
          if (targetBase && val.includes(targetBase)) {
            return true;
          }
        }
      }

      // Fallback: any column value exact match to targetDoi
      if (targetDoi) {
        for (const col of columns) {
          const val = String(r[col.id] ?? '').trim().toLowerCase();
          if (val === targetDoi) return true;
        }
      }

      return false;
    });
  }, [rows, columns, paperContext]);

  const handleUpdateCell = useCallback(async (rowId: string, colId: string, value: string) => {
    const updatedRows = gridState.rows.map((r) => (r.id === rowId ? { ...r, [colId]: value } : r));
    const nextState = { ...gridState, rows: updatedRows };
    saveActiveGridState(nextState, {
      description: 'Edit cell',
      affected: { rowIds: [rowId], columnIds: [colId] },
    });

    // If DOI column updated, resolve metadata
    const targetCol = columns.find((c) => c.id === colId);
    const isDoiCol =
      targetCol?.type === 'doi' ||
      targetCol?.id.toLowerCase().includes('doi') ||
      targetCol?.name.toLowerCase().includes('doi');

    if (isDoiCol && value.includes('/') && value.trim().length > 5) {
      const meta = await resolveDoiMetadata(value, workspaceDirHandle);
      if (meta) {
        const backfilled = nextState.rows.map((r) => {
          if (r.id !== rowId) return r;
          const updated = { ...r };
          columns.forEach((c) => {
            const lowerName = c.name.toLowerCase();
            const lowerId = c.id.toLowerCase();
            if ((lowerName.includes('title') || lowerId.includes('title')) && meta.title && !updated[c.id]) {
              updated[c.id] = meta.title;
            }
            if (
              (lowerName.includes('corresponding author') || lowerName === 'author' || lowerId.includes('author')) &&
              !lowerName.includes('email') &&
              !lowerName.includes('institution') &&
              !lowerName.includes('orcid') &&
              meta.correspondingAuthor &&
              !updated[c.id]
            ) {
              updated[c.id] = meta.correspondingAuthor;
            }
            if ((lowerName.includes('email') || lowerId.includes('email')) && meta.authorEmail && !updated[c.id]) {
              updated[c.id] = meta.authorEmail;
            }
            if (
              (lowerName.includes('institution') || lowerName.includes('affiliation') || lowerId.includes('institution')) &&
              meta.authorInstitution &&
              !updated[c.id]
            ) {
              updated[c.id] = meta.authorInstitution;
            }
          });
          return updated;
        });
        saveActiveGridState({ ...nextState, rows: backfilled });
      }
    }
  }, [gridState, columns, workspaceDirHandle]);

  const handleAddRowForPaper = useCallback(async () => {
    if (columns.length === 0) {
      const defaultCols: GridColumn[] = [
        { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
        { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
        { id: 'col_1', name: 'Variable 1', type: 'text' },
        { id: 'col_2', name: 'Variable 2', type: 'text' },
      ];
      const newRow: GridRow = {
        id: `row_${Date.now()}`,
        doi: paperContext?.doi || '',
        title: paperContext?.title || '',
        col_1: '',
        col_2: '',
      };
      saveActiveGridState({
        title: 'Untitled Grid.csv',
        columns: defaultCols,
        rows: [newRow],
      });
      return;
    }

    const newRow: GridRow = { id: `row_${Date.now()}` };
    columns.forEach((c) => {
      newRow[c.id] = '';
    });

    const doiValue = paperContext?.doi || '';
    const titleValue = paperContext?.title || '';

    columns.forEach((c) => {
      const lowerName = c.name.toLowerCase();
      const lowerId = c.id.toLowerCase();
      if ((c.type === 'doi' || lowerName.includes('doi') || lowerId.includes('doi')) && doiValue) {
        newRow[c.id] = doiValue;
      }
      if ((lowerName.includes('title') || lowerId.includes('title')) && titleValue) {
        newRow[c.id] = titleValue;
      }
    });

    const nextRows = [...gridState.rows, newRow];
    saveActiveGridState({ ...gridState, rows: nextRows });

    // Auto-fill DOI metadata if available
    if (doiValue && doiValue.includes('/')) {
      const meta = await resolveDoiMetadata(doiValue, workspaceDirHandle);
      if (meta) {
        const enrichedRows = nextRows.map((r) => {
          if (r.id !== newRow.id) return r;
          const updated = { ...r };
          columns.forEach((c) => {
            const lowerName = c.name.toLowerCase();
            const lowerId = c.id.toLowerCase();
            if ((lowerName.includes('title') || lowerId.includes('title')) && meta.title && !updated[c.id]) {
              updated[c.id] = meta.title;
            }
            if (
              (lowerName.includes('corresponding author') || lowerName === 'author' || lowerId.includes('author')) &&
              !lowerName.includes('email') &&
              !lowerName.includes('institution') &&
              !lowerName.includes('orcid') &&
              meta.correspondingAuthor &&
              !updated[c.id]
            ) {
              updated[c.id] = meta.correspondingAuthor;
            }
            if ((lowerName.includes('email') || lowerId.includes('email')) && meta.authorEmail && !updated[c.id]) {
              updated[c.id] = meta.authorEmail;
            }
            if (
              (lowerName.includes('institution') || lowerName.includes('affiliation') || lowerId.includes('institution')) &&
              meta.authorInstitution &&
              !updated[c.id]
            ) {
              updated[c.id] = meta.authorInstitution;
            }
          });
          return updated;
        });
        saveActiveGridState({ ...gridState, rows: enrichedRows });
      }
    }
  }, [columns, gridState, paperContext, workspaceDirHandle]);

  // Drag and drop column reordering state
  const [draggedColId, setDraggedColId] = useState<string | null>(null);
  const [dragOverColId, setDragOverColId] = useState<string | null>(null);

  // Column width resizing state (default 160px per column)
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});

  const handleResizeStart = useCallback((colId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = columnWidths[colId] || 160;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(90, startWidth + delta);
      setColumnWidths((prev) => ({ ...prev, [colId]: newWidth }));
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [columnWidths]);

  const handleReorderColumns = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    const newCols = [...gridState.columns];
    const [moved] = newCols.splice(fromIndex, 1);
    newCols.splice(toIndex, 0, moved);
    saveActiveGridState({ ...gridState, columns: newCols }, { description: 'Reorder columns' });
  }, [gridState]);

  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const handleStartRename = (col: GridColumn) => {
    setRenamingColId(col.id);
    setRenameDraft(col.name);
  };

  const handleSaveRename = (colId: string) => {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      const updatedCols = gridState.columns.map((c) =>
        c.id === colId ? { ...c, name: trimmed } : c
      );
      saveActiveGridState({ ...gridState, columns: updatedCols }, { description: `Rename column to ${trimmed}` });
    }
    setRenamingColId(null);
  };

  const handleAddColumn = useCallback(() => {
    const colNumber = gridState.columns.length + 1;
    const newCol: GridColumn = {
      id: `col_${Date.now()}`,
      name: `Variable ${colNumber}`,
      type: 'text',
    };
    saveActiveGridState(
      {
        ...gridState,
        columns: [...gridState.columns, newCol],
      },
      { description: `Add column (${newCol.name})` }
    );
  }, [gridState]);

  const handleDeleteColumn = useCallback((colId: string) => {
    const updatedCols = gridState.columns.filter((c) => c.id !== colId);
    const updatedRows = gridState.rows.map((r) => {
      const copy = { ...r };
      delete copy[colId];
      return copy;
    });
    saveActiveGridState(
      { ...gridState, columns: updatedCols, rows: updatedRows },
      { description: 'Delete column' }
    );
  }, [gridState]);

  const handleDeleteRow = useCallback((rowId: string) => {
    const nextRows = gridState.rows.filter((r) => r.id !== rowId);
    saveActiveGridState(
      { ...gridState, rows: nextRows },
      { description: 'Delete row', affected: { rowIds: [rowId] } }
    );
  }, [gridState]);

  return (
    <div className="flex flex-col h-full w-full bg-[#181818] text-[#cccccc] font-sans select-none overflow-hidden">
      {/* Table Canvas with MS Access style layout and true horizontal scrolling */}
      <div className="flex-1 overflow-auto relative">
        <table className="min-w-max w-full border-collapse text-left text-xs table-fixed">
          <colgroup>
            <col style={{ width: 36, minWidth: 36, maxWidth: 36 }} />
            {columns.map((col) => (
              <col
                key={col.id}
                style={{
                  width: columnWidths[col.id] || 160,
                  minWidth: columnWidths[col.id] || 160,
                  maxWidth: columnWidths[col.id] || 160,
                }}
              />
            ))}
            <col style={{ width: 36, minWidth: 36, maxWidth: 36 }} />
            <col />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#222222] border-b border-[#2b2b2b]">
            <tr className="h-[28px]">
              <th 
                className="w-[36px] min-w-[36px] max-w-[36px] px-1 text-[11px] font-semibold text-[#888888] border-r border-[#2b2b2b] text-center select-none"
                style={{ width: 36, minWidth: 36, maxWidth: 36 }}
              >
                #
              </th>
              {columns.map((col) => {
                const isDragTarget = dragOverColId === col.id && draggedColId !== col.id;
                const colWidth = columnWidths[col.id] || 160;

                return (
                  <th
                    key={col.id}
                    draggable={renamingColId !== col.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', col.id);
                      setDraggedColId(col.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverColId(col.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverColId === col.id) setDragOverColId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (!draggedColId || draggedColId === col.id) {
                        setDraggedColId(null);
                        setDragOverColId(null);
                        return;
                      }
                      const fromIdx = columns.findIndex((c) => c.id === draggedColId);
                      const toIdx = columns.findIndex((c) => c.id === col.id);
                      if (fromIdx !== -1 && toIdx !== -1) {
                        handleReorderColumns(fromIdx, toIdx);
                      }
                      setDraggedColId(null);
                      setDragOverColId(null);
                    }}
                    style={{ width: colWidth, minWidth: colWidth, maxWidth: colWidth }}
                    className={`relative px-2 py-0.5 h-[28px] text-[11px] font-medium text-[#cccccc] border-r border-[#2b2b2b] group/col transition-colors ${
                      isDragTarget ? 'border-l-2 border-l-[#007acc] bg-[#2a2a2a]' : ''
                    } ${draggedColId === col.id ? 'opacity-40' : ''}`}
                  >
                    {renamingColId === col.id ? (
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onBlur={() => handleSaveRename(col.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleSaveRename(col.id);
                          if (e.key === 'Escape') setRenamingColId(null);
                        }}
                        autoFocus
                        className="bg-[#181818] text-white text-xs px-1 py-0.5 rounded border border-[#007acc] outline-none w-full"
                      />
                    ) : (
                      <div className="flex items-center justify-between h-full pr-1">
                        <div className="flex items-center min-w-0 mr-1 overflow-hidden">
                          <GripVertical className="w-3 h-3 text-[#555555] group-hover/col:text-[#888888] cursor-grab active:cursor-grabbing mr-1 shrink-0 select-none" />
                          <span 
                            onDoubleClick={() => handleStartRename(col)}
                            title="Double-click to rename column (drag grip to reorder)"
                            className="truncate cursor-text flex items-center"
                          >
                            {col.name}
                            {col.isMetadata && (
                              <span className="ml-1 text-[9px] text-[#6e7681] italic shrink-0">
                                (PMC)
                              </span>
                            )}
                          </span>
                        </div>
                        <div className="flex items-center space-x-1 opacity-0 group-hover/col:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => handleStartRename(col)}
                            title="Rename Column"
                            className="p-0.5 hover:text-white rounded hover:bg-[#2e2e2e] cursor-pointer"
                          >
                            <Edit2 className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              handleDeleteColumn(col.id);
                            }}
                            title="Delete Column"
                            className="p-0.5 hover:text-rose-400 rounded hover:bg-[#2e2e2e] cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Column Width Resizing Handle */}
                    <div
                      onMouseDown={(e) => handleResizeStart(col.id, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }}
                      draggable={false}
                      title="Drag to resize column"
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-[#007acc] active:bg-[#007acc] z-20 transition-colors"
                    />
                  </th>
                );
              })}

              {/* Right-Side MS Access '+' Column Button */}
              <th
                onClick={handleAddColumn}
                className="w-[36px] min-w-[36px] max-w-[36px] px-2 py-0.5 text-center border-r border-[#2b2b2b] hover:bg-[#282828] text-[#888888] hover:text-[#4ec9b0] cursor-pointer transition-colors select-none"
                style={{ width: 36, minWidth: 36, maxWidth: 36 }}
                title="Add Column"
              >
                <Plus className="w-3.5 h-3.5 mx-auto" />
              </th>
              {/* Trailing space-absorber header cell */}
              <th className="border-b border-[#2b2b2b] p-0 bg-[#222222]" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#252525]">
            {filteredRows.map((row, idx) => (
              <tr key={row.id} className="h-[28px] hover:bg-[#202020] transition-colors group">
                {/* Left # Index cell with hover Delete Row button */}
                <td 
                  className="w-[36px] min-w-[36px] max-w-[36px] px-1 text-[11px] text-[#666666] border-r border-[#2b2b2b] font-mono text-center relative select-none h-[28px]"
                  style={{ width: 36, minWidth: 36, maxWidth: 36 }}
                >
                  <div className="flex items-center justify-center relative w-full h-full">
                    <span className="group-hover:opacity-0 transition-opacity">{idx + 1}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        handleDeleteRow(row.id);
                      }}
                      title="Delete row"
                      className="absolute inset-0 m-auto w-5 h-5 flex items-center justify-center text-[#666666] hover:text-[#f48771] hover:bg-[#2e2e2e] rounded opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </td>
                {columns.map((col) => {
                  const colWidth = columnWidths[col.id] || 160;
                  return (
                    <td
                      key={col.id}
                      style={{ width: colWidth, minWidth: colWidth, maxWidth: colWidth }}
                      className="p-0 border-r border-[#2b2b2b] relative h-[28px] overflow-hidden"
                    >
                      <GridCell
                        initialValue={String(row[col.id] ?? '')}
                        rowId={row.id}
                        colId={col.id}
                        isDoi={col.type === 'doi' || col.name.toLowerCase().includes('doi')}
                        onUpdateCell={handleUpdateCell}
                      />
                    </td>
                  );
                })}
                {/* Empty cell under '+' column header */}
                <td 
                  className="w-[36px] min-w-[36px] max-w-[36px] border-r border-[#2b2b2b] bg-[#1a1a1a]/20 h-[28px]"
                  style={{ width: 36, minWidth: 36, maxWidth: 36 }} 
                />
                {/* Trailing space-absorber body cell */}
                <td className="h-[28px] border-b border-[#252525]" />
              </tr>
            ))}

            {/* Bottom MS Access Style '*' Add New Row */}
            <tr
              onClick={handleAddRowForPaper}
              className="h-[28px] hover:bg-[#222222] text-[#777777] hover:text-[#cccccc] transition-colors cursor-pointer group/addrow border-b border-[#2b2b2b]"
            >
              <td 
                className="w-[36px] min-w-[36px] max-w-[36px] px-1 text-[11px] text-[#666666] group-hover/addrow:text-[#4ec9b0] border-r border-[#2b2b2b] text-center font-mono font-bold select-none h-[28px]"
                style={{ width: 36, minWidth: 36, maxWidth: 36 }}
              >
                *
              </td>
              <td colSpan={columns.length} className="px-3 text-[11px] italic h-[28px]">
                <span className="flex items-center space-x-1.5">
                  <Plus className="w-3 h-3 text-[#666666] group-hover/addrow:text-[#4ec9b0]" />
                  <span>{paperContext ? 'Click to add new observation row for this paper...' : 'Click to add new observation row...'}</span>
                </span>
              </td>
              <td 
                className="w-[36px] min-w-[36px] max-w-[36px] border-r border-[#2b2b2b] h-[28px]" 
                style={{ width: 36, minWidth: 36, maxWidth: 36 }} 
              />
              {/* Trailing space-absorber footer cell */}
              <td className="h-[28px] border-b border-[#2b2b2b]" />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default BottomPanelDataGrid;
