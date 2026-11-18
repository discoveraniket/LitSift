import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Plus, 
  Check 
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
import { GridSelectionToolbar, type ActiveCellInfo } from '../grid/GridSelectionToolbar';
import { MergeColumnsModal } from '../grid/MergeColumnsModal';
import { useAgentDiff } from '../../hooks/useAgentDiff';
import { resolveDoiMetadata } from '../../services/doiMetadataService';
import { 
  splitRowOptionA, 
  mergeRows,
  mergeColumns, 
  deleteRowsById, 
  type MergeColumnsOptions 
} from '../../utils/gridOperations';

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
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
  const [selectedColIds, setSelectedColIds] = useState<Set<string>>(new Set());
  const [lastSelectedRowIdx, setLastSelectedRowIdx] = useState<number | null>(null);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [activeCell, setActiveCell] = useState<ActiveCellInfo | null>(null);
  const { diffState, hasAgentChanges, acceptDiff, rejectDiff, dismissDiff } = useAgentDiff();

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
      // 1. Check first-class row provenance (_provenance attached to cells)
      if (r._provenance && typeof r._provenance === 'object') {
        for (const anchor of Object.values(r._provenance)) {
          if (!anchor) continue;
          if (targetBase && anchor.fileBase && anchor.fileBase.trim().toLowerCase() === targetBase) {
            return true;
          }
          if (targetDoi && anchor.doi && anchor.doi.trim().toLowerCase() === targetDoi) {
            return true;
          }
        }
      }

      // 2. Check DOI columns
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

  // Column width and row height resizing state with persistent storage
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('litsift_grid_col_widths');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [rowHeights, setRowHeights] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem('litsift_grid_row_heights');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Listen for reset dimensions event dispatched from EditorArea page [...] button
  useEffect(() => {
    const handleGridAction = (e: Event) => {
      const customEvent = e as CustomEvent<{ action: string }>;
      if (customEvent.detail?.action === 'reset_dimensions') {
        setColumnWidths({});
        setRowHeights({});
        try {
          localStorage.removeItem('litsift_grid_col_widths');
          localStorage.removeItem('litsift_grid_row_heights');
        } catch (err) {
          console.error('Failed to clear grid dimensions from localStorage', err);
        }
      }
    };
    window.addEventListener('litsift-grid-action', handleGridAction);
    return () => window.removeEventListener('litsift-grid-action', handleGridAction);
  }, []);

  const handleResizeStart = useCallback((colId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startWidth = columnWidths[colId] || 150;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(90, startWidth + delta);
      setColumnWidths((prev) => {
        const next = { ...prev, [colId]: newWidth };
        try {
          localStorage.setItem('litsift_grid_col_widths', JSON.stringify(next));
        } catch {
          // ignore storage error
        }
        return next;
      });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [columnWidths]);

  const handleRowResizeStart = useCallback((rowId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const startY = e.clientY;
    const startHeight = rowHeights[rowId] || 28;

    const onMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientY - startY;
      const newHeight = Math.max(26, startHeight + delta);
      setRowHeights((prev) => {
        const next = { ...prev, [rowId]: newHeight };
        try {
          localStorage.setItem('litsift_grid_row_heights', JSON.stringify(next));
        } catch {
          // ignore storage error
        }
        return next;
      });
    };

    const onMouseUp = () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, [rowHeights]);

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

  const handleDeleteSelectedColumns = useCallback((colIds: string[]) => {
    if (colIds.length === 0) return;
    const toDelete = new Set(colIds);
    const updatedCols = gridState.columns.filter((c) => !toDelete.has(c.id));
    const updatedRows = gridState.rows.map((r) => {
      const copy = { ...r };
      for (const id of colIds) {
        delete copy[id];
      }
      return copy;
    });
    saveActiveGridState(
      { ...gridState, columns: updatedCols, rows: updatedRows },
      { description: `Delete ${colIds.length} column(s)` }
    );
    setSelectedColIds(new Set());
  }, [gridState]);

  const handleStartRenameById = useCallback((colId: string) => {
    const targetCol = gridState.columns.find((c) => c.id === colId);
    if (targetCol) {
      handleStartRename(targetCol);
    }
  }, [gridState.columns]);

  // Option A Row Split: clone metadata, blank extraction fields
  const handleSplitRow = useCallback((rowId: string) => {
    const result = splitRowOptionA(gridState, rowId);
    if (result) {
      saveActiveGridState(result.nextState, {
        description: 'Split row',
        affected: { rowIds: [result.newRowId] },
      });
      setSelectedRowIds(new Set([result.newRowId]));
    }
  }, [gridState]);

  // Merge multiple rows (keep identical, bullet-separate differences)
  const handleMergeSelectedRows = useCallback(() => {
    if (selectedRowIds.size < 2) return;
    const result = mergeRows(gridState, Array.from(selectedRowIds));
    if (result) {
      saveActiveGridState(result.nextState, {
        description: `Merge ${selectedRowIds.size} rows`,
        affected: { rowIds: [result.mergedRowId] },
      });
      setSelectedRowIds(new Set([result.mergedRowId]));
    }
  }, [gridState, selectedRowIds]);

  // Merge columns confirmation
  const handleConfirmMergeColumns = useCallback((options: MergeColumnsOptions) => {
    const nextState = mergeColumns(gridState, options);
    saveActiveGridState(nextState, {
      description: `Merge columns (${options.newColumnName})`,
    });
    setSelectedColIds(new Set());
  }, [gridState]);

  // Bulk delete selected rows
  const handleDeleteSelectedRows = useCallback(() => {
    if (selectedRowIds.size === 0) return;
    const nextState = deleteRowsById(gridState, Array.from(selectedRowIds));
    saveActiveGridState(nextState, {
      description: `Delete ${selectedRowIds.size} row(s)`,
      affected: { rowIds: Array.from(selectedRowIds) },
    });
    setSelectedRowIds(new Set());
  }, [gridState, selectedRowIds]);

  // Row selection handler with Shift (range) and Ctrl/Cmd support
  const handleToggleSelectRow = useCallback(
    (rowId: string, isShift: boolean, isCtrl: boolean) => {
      const rowIdx = filteredRows.findIndex((r) => r.id === rowId);
      if (rowIdx === -1) return;

      if (isShift && lastSelectedRowIdx !== null) {
        const start = Math.min(lastSelectedRowIdx, rowIdx);
        const end = Math.max(lastSelectedRowIdx, rowIdx);
        const rangeIds = filteredRows.slice(start, end + 1).map((r) => r.id);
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
    [filteredRows, lastSelectedRowIdx]
  );

  // Column selection handler (simple click, Shift-range, or Ctrl/Cmd multi-toggle)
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

  // Select all or clear all rows
  const handleToggleSelectAllRows = useCallback(() => {
    if (filteredRows.length === 0) return;
    if (selectedRowIds.size === filteredRows.length) {
      setSelectedRowIds(new Set());
    } else {
      setSelectedRowIds(new Set(filteredRows.map((r) => r.id)));
    }
  }, [filteredRows, selectedRowIds]);

  const handleClearSelection = useCallback(() => {
    setSelectedRowIds(new Set());
    setSelectedColIds(new Set());
    setActiveCell(null);
  }, []);

  const handleUpdateActiveCellValue = useCallback((rId: string, cId: string, val: string) => {
    setActiveCell((prev) => (prev && prev.rowId === rId && prev.colId === cId ? { ...prev, value: val } : prev));
    handleUpdateCell(rId, cId, val);
  }, [handleUpdateCell]);

  // Keyboard shortcut: Escape clears selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedRowIds(new Set());
        setSelectedColIds(new Set());
        setActiveCell(null);
        setIsMergeModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div 
      onClick={() => setActiveCell(null)}
      className="flex flex-col h-full w-full bg-[#181818] text-[#cccccc] font-sans select-none overflow-hidden"
    >
      {/* Table Canvas with MS Access style layout and true horizontal scrolling */}
      <div className="flex-1 overflow-auto relative">
        <table 
          onClick={(e) => e.stopPropagation()}
          className="min-w-max w-full border-collapse text-left text-xs table-fixed"
        >
          <colgroup>
            <col style={{ width: 44, minWidth: 44, maxWidth: 44 }} />
            {columns.map((col) => (
              <col
                key={col.id}
                style={{
                  width: columnWidths[col.id] || 150,
                  minWidth: columnWidths[col.id] || 150,
                  maxWidth: columnWidths[col.id] || 150,
                }}
              />
            ))}
            <col style={{ width: 36, minWidth: 36, maxWidth: 36 }} />
            <col />
          </colgroup>
          <thead className="sticky top-0 z-10 bg-[#1f1f1f] border-b border-[#2b2b2b]">
            <tr className="h-[26px]">
              <th 
                onClick={handleToggleSelectAllRows}
                title={selectedRowIds.size === filteredRows.length && filteredRows.length > 0 ? "Deselect all rows" : "Select all rows"}
                className="w-[44px] min-w-[44px] max-w-[44px] px-1 text-[11px] font-semibold text-[#777777] hover:text-[#cccccc] hover:bg-[#252526] border-r border-[#2b2b2b] text-center select-none cursor-pointer transition-colors h-[26px]"
                style={{ width: 44, minWidth: 44, maxWidth: 44 }}
              >
                {filteredRows.length > 0 && selectedRowIds.size === filteredRows.length ? (
                  <Check className="w-3.5 h-3.5 mx-auto text-[#4ec9b0]" />
                ) : (
                  <span>#</span>
                )}
              </th>
              {columns.map((col) => {
                const isDragTarget = dragOverColId === col.id && draggedColId !== col.id;
                const colWidth = columnWidths[col.id] || 150;
                const isColSelected = selectedColIds.has(col.id);

                return (
                  <th
                    key={col.id}
                    draggable={renamingColId !== col.id}
                    onClick={(e) => {
                      if (renamingColId === col.id) return;
                      handleToggleSelectCol(col.id, e.shiftKey, e.ctrlKey || e.metaKey);
                    }}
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
                    title={
                      isColSelected
                        ? `${col.name} (Selected. Click to deselect)`
                        : `${col.name} (Click to select, Shift/Ctrl for multi)`
                    }
                    className={`relative px-1.5 h-[26px] text-[11px] font-medium border-r border-[#2b2b2b] group/col transition-colors cursor-pointer text-left ${
                      isColSelected
                        ? 'text-[#4ec9b0]'
                        : 'text-[#999999] hover:text-[#dddddd] hover:bg-[#252526]'
                    } ${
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
                        className="bg-[#181818] text-white text-[11px] px-1 py-0.5 rounded border border-[#007acc] outline-none w-full"
                      />
                    ) : (
                      <div className="flex items-center h-[26px] overflow-hidden w-full">
                        <span 
                          onDoubleClick={() => handleStartRename(col)}
                          title="Double-click to rename column"
                          className="overflow-hidden whitespace-nowrap text-left text-[11px] font-medium leading-none cursor-text flex items-center select-none"
                        >
                          {col.name}
                          {col.isMetadata && (
                            <span className="ml-1 text-[9px] text-[#6e7681] italic shrink-0">
                              (PMC)
                            </span>
                          )}
                          {diffState?.insertedColIds.has(col.id) && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#4ec9b0] ml-1 shrink-0" title="Added by agent" />
                          )}
                        </span>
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
                      className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-20"
                    />
                  </th>
                );
              })}

              {/* Right-Side MS Access '+' Column Button */}
              <th
                onClick={handleAddColumn}
                className="w-[36px] min-w-[36px] max-w-[36px] px-2 text-center border-r border-[#2b2b2b] hover:bg-[#252526] text-[#777777] hover:text-[#4ec9b0] cursor-pointer transition-colors select-none h-[26px]"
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
            {filteredRows.map((row, idx) => {
              const isRowSelected = selectedRowIds.has(row.id);
              const rowHeight = rowHeights[row.id] || 28;

              return (
                <tr 
                  key={row.id} 
                  style={{ height: `${rowHeight}px` }}
                  className={`transition-colors group ${
                    isRowSelected ? 'bg-[#2a2d2e]/60 hover:bg-[#2a2d2e]' : 'hover:bg-[#202020]'
                  }`}
                >
                  {/* Left # Index cell with selection affordance - hover delete removed */}
                  <td 
                    onClick={(e) => handleToggleSelectRow(row.id, e.shiftKey, e.ctrlKey || e.metaKey)}
                    title={isRowSelected ? "Row selected (Click to deselect)" : "Click to select row (Shift+Click range, Ctrl+Click multi)"}
                    className={`w-[44px] min-w-[44px] max-w-[44px] px-1 text-[11px] font-mono text-center relative select-none align-middle cursor-pointer border-r border-[#2b2b2b] transition-colors ${
                      diffState?.insertedRowIds.has(row.id) ? 'border-l-2 border-l-[#4ec9b0]' : ''
                    } ${
                      isRowSelected 
                        ? 'bg-[#2a2d2e] text-[#4ec9b0] font-semibold' 
                        : 'text-[#666666] hover:text-[#cccccc] hover:bg-[#252525]'
                    }`}
                    style={{ width: 44, minWidth: 44, maxWidth: 44, height: `${rowHeight}px` }}
                  >
                    <div className="flex items-center justify-center relative w-full h-full">
                      {isRowSelected ? (
                        <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
                      ) : (
                        <span>{idx + 1}</span>
                      )}
                    </div>
                    {/* Row Height Resizing Handle */}
                    <div
                      onMouseDown={(e) => handleRowResizeStart(row.id, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                      }}
                      draggable={false}
                      className="absolute left-0 right-0 bottom-0 h-1.5 cursor-row-resize z-20"
                    />
                  </td>
                  {columns.map((col) => {
                    const colWidth = columnWidths[col.id] || 150;
                    const isColSelected = selectedColIds.has(col.id);
                    const cellProvenance = (row._provenance as any)?.[col.id];

                    return (
                      <td
                        key={col.id}
                        onClick={(e) => e.stopPropagation()}
                        style={{ width: colWidth, minWidth: colWidth, maxWidth: colWidth, height: `${rowHeight}px` }}
                        className={`p-0 border-r border-[#2b2b2b] relative align-top ${
                          isColSelected ? 'bg-[#ffffff]/[0.02]' : ''
                        }`}
                      >
                        <GridCell
                          initialValue={String(row[col.id] ?? '')}
                          rowId={row.id}
                          colId={col.id}
                          colName={col.name}
                          isDoi={col.type === 'doi' || col.name.toLowerCase().includes('doi')}
                          onSelectCell={setActiveCell}
                          diff={diffState?.updatedCells.get(`${row.id}:${col.id}`)}
                          provenance={cellProvenance}
                          onUpdateCell={handleUpdateCell}
                        />
                      </td>
                    );
                  })}
                  {/* Empty cell under '+' column header */}
                  <td 
                    className="w-[36px] min-w-[36px] max-w-[36px] border-r border-[#2b2b2b] bg-[#1a1a1a]/20 min-h-[28px]"
                    style={{ width: 36, minWidth: 36, maxWidth: 36 }} 
                  />
                  {/* Trailing space-absorber body cell */}
                  <td className="min-h-[28px] border-b border-[#252525]" />
                </tr>
              );
            })}

            {/* Bottom MS Access Style '*' Add New Row */}
            <tr
              onClick={handleAddRowForPaper}
              className="h-[28px] hover:bg-[#222222] text-[#777777] hover:text-[#cccccc] transition-colors cursor-pointer group/addrow border-b border-[#2b2b2b]"
            >
              <td 
                className="w-[44px] min-w-[44px] max-w-[44px] px-1 text-[11px] text-[#666666] group-hover/addrow:text-[#4ec9b0] border-r border-[#2b2b2b] text-center font-mono font-bold select-none h-[28px]"
                style={{ width: 44, minWidth: 44, maxWidth: 44 }} 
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

      {/* Floating Multi-Selection Action Toolbar */}
      <GridSelectionToolbar
        selectedRowIds={selectedRowIds}
        selectedColIds={selectedColIds}
        hasAgentDiff={hasAgentChanges}
        activeCell={activeCell}
        onUpdateActiveCellValue={handleUpdateActiveCellValue}
        onClearActiveCell={() => setActiveCell(null)}
        onAcceptAgentDiff={acceptDiff}
        onRejectAgentDiff={rejectDiff}
        onSplitRow={handleSplitRow}
        onMergeRows={handleMergeSelectedRows}
        onOpenMergeColumnsModal={() => setIsMergeModalOpen(true)}
        onDeleteSelectedRows={handleDeleteSelectedRows}
        onRenameColumn={handleStartRenameById}
        onDeleteSelectedColumns={handleDeleteSelectedColumns}
        onClearSelection={() => {
          handleClearSelection();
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
        onConfirm={handleConfirmMergeColumns}
      />
    </div>
  );
};

export default BottomPanelDataGrid;
