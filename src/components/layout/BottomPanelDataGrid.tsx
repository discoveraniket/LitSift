import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { Plus, Sparkles, Loader2, AlertCircle, X } from 'lucide-react';
import {
  type GridColumn,
  type GridRow,
  type ActiveGridState,
  loadActiveGridState,
  saveActiveGridState,
  subscribeToGridState,
} from '../../services/gridStateService';
import {
  applyMetadataToRow,
  resolveDoiMetadata,
} from '../../services/doiMetadataService';
import {
  cancelDirectPaperExtraction,
  clearQuickExtractError,
  getQuickExtractState,
  handoffExtractionErrorToAgent,
  runBackfillPaperMetadata,
  runDirectPaperExtraction,
  subscribeToQuickExtractState,
} from '../../services/quickExtractService';
import {
  splitRowOptionA,
  mergeRows,
  mergeColumns,
  deleteRowsById,
  type MergeColumnsOptions,
} from '../../utils/gridOperations';
import type { ActivePaperContext } from '../../types/layout';
import { DataGridTable } from '../grid/DataGridTable';

export interface BottomPanelGridActionState {
  hasColumns: boolean;
  hasRows: boolean;
  isEmptyForPaper: boolean;
  canExtract: boolean;
  canBackfill: boolean;
  disabledReason?: string;
  isExtracting: boolean;
}

export interface BottomPanelDataGridHandle {
  extractPaperData: () => Promise<void>;
  backfillMetadata: () => Promise<void>;
  addRow: () => void;
  addColumn: () => void;
}

interface BottomPanelDataGridProps {
  paperContext?: ActivePaperContext | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onActionStateChange?: (state: BottomPanelGridActionState) => void;
}

export const BottomPanelDataGrid = forwardRef<
  BottomPanelDataGridHandle,
  BottomPanelDataGridProps
>(({ paperContext, workspaceDirHandle, onActionStateChange }, ref) => {
  const [gridState, setGridState] = useState<ActiveGridState>(() =>
    loadActiveGridState(),
  );
  const [extractState, setExtractState] = useState(() =>
    getQuickExtractState(),
  );
  const { isExtracting, extractingLabel, extractError } = extractState;

  useEffect(() => {
    setExtractState(getQuickExtractState());
    return subscribeToQuickExtractState(setExtractState);
  }, []);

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
          if (
            targetBase &&
            anchor.fileBase &&
            anchor.fileBase.trim().toLowerCase() === targetBase
          ) {
            return true;
          }
          if (
            targetDoi &&
            anchor.doi &&
            anchor.doi.trim().toLowerCase() === targetDoi
          ) {
            return true;
          }
        }
      }

      // 2. Check DOI columns
      for (const col of columns) {
        const val = String(r[col.id] ?? '')
          .trim()
          .toLowerCase();
        if (!val) continue;

        const isDoiCol =
          col.type === 'doi' ||
          col.id.toLowerCase().includes('doi') ||
          col.name.toLowerCase().includes('doi');
        if (isDoiCol && targetDoi && val.includes(targetDoi)) {
          return true;
        }

        const isTitleCol =
          col.name.toLowerCase().includes('title') ||
          col.id.toLowerCase().includes('title');
        if (isTitleCol) {
          if (
            targetTitle &&
            (val.includes(targetTitle) || targetTitle.includes(val))
          ) {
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
          const val = String(r[col.id] ?? '')
            .trim()
            .toLowerCase();
          if (val === targetDoi) return true;
        }
      }

      return false;
    });
  }, [rows, columns, paperContext]);

  const handleUpdateCell = useCallback(
    async (rowId: string, colId: string, value: string) => {
      const updatedRows = gridState.rows.map((r) =>
        r.id === rowId ? { ...r, [colId]: value } : r,
      );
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
          const backfilled = nextState.rows.map((r) =>
            r.id === rowId
              ? applyMetadataToRow(r, columns, meta).updatedRow
              : r,
          );
          saveActiveGridState({ ...nextState, rows: backfilled });
        }
      }
    },
    [gridState, columns, workspaceDirHandle],
  );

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
    for (const c of columns) {
      newRow[c.id] = '';
    }

    const doiValue = paperContext?.doi || '';
    const titleValue = paperContext?.title || '';

    for (const c of columns) {
      const lowerName = c.name.toLowerCase();
      const lowerId = c.id.toLowerCase();
      if (
        (c.type === 'doi' ||
          lowerName.includes('doi') ||
          lowerId.includes('doi')) &&
        doiValue
      ) {
        newRow[c.id] = doiValue;
      }
      if (
        (lowerName.includes('title') || lowerId.includes('title')) &&
        titleValue
      ) {
        newRow[c.id] = titleValue;
      }
    }

    const nextRows = [...gridState.rows, newRow];
    saveActiveGridState(
      { ...gridState, rows: nextRows },
      { description: 'Add row' },
    );

    // Auto-fill DOI metadata if available
    if (doiValue?.includes('/')) {
      const meta = await resolveDoiMetadata(doiValue, workspaceDirHandle);
      if (meta) {
        const enrichedRows = nextRows.map((r) =>
          r.id === newRow.id
            ? applyMetadataToRow(r, columns, meta).updatedRow
            : r,
        );
        saveActiveGridState({ ...gridState, rows: enrichedRows });
      }
    }
  }, [columns, gridState, paperContext, workspaceDirHandle]);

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
      { description: `Add column (${newCol.name})` },
    );
  }, [gridState]);

  const handleDeleteColumn = useCallback(
    (colId: string) => {
      const targetCol = gridState.columns.find((c) => c.id === colId);
      if (
        targetCol?.isEssential ||
        targetCol?.type === 'doi' ||
        targetCol?.id === 'doi'
      ) {
        console.warn(`Prevented deletion of essential column: ${colId}`);
        return;
      }
      const updatedCols = gridState.columns.filter((c) => c.id !== colId);
      const updatedRows = gridState.rows.map((r) => {
        const copy = { ...r };
        delete copy[colId];
        return copy;
      });
      saveActiveGridState(
        { ...gridState, columns: updatedCols, rows: updatedRows },
        { description: 'Delete column' },
      );
    },
    [gridState],
  );

  const handleRenameColumn = useCallback(
    (colId: string, newName: string) => {
      const trimmed = newName.trim();
      if (!trimmed) return;
      const updatedCols = gridState.columns.map((c) =>
        c.id === colId ? { ...c, name: trimmed } : c,
      );
      saveActiveGridState(
        { ...gridState, columns: updatedCols },
        { description: `Rename column to ${trimmed}` },
      );
    },
    [gridState],
  );

  const handleMoveColumnLeft = useCallback(
    (colId: string) => {
      const idx = gridState.columns.findIndex((c) => c.id === colId);
      if (idx <= 0) return;
      const copy = [...gridState.columns];
      const temp = copy[idx - 1];
      copy[idx - 1] = copy[idx];
      copy[idx] = temp;
      saveActiveGridState(
        { ...gridState, columns: copy },
        { description: 'Move column left' },
      );
    },
    [gridState],
  );

  const handleMoveColumnRight = useCallback(
    (colId: string) => {
      const idx = gridState.columns.findIndex((c) => c.id === colId);
      if (idx < 0 || idx >= gridState.columns.length - 1) return;
      const copy = [...gridState.columns];
      const temp = copy[idx + 1];
      copy[idx + 1] = copy[idx];
      copy[idx] = temp;
      saveActiveGridState(
        { ...gridState, columns: copy },
        { description: 'Move column right' },
      );
    },
    [gridState],
  );

  const handleReorderColumns = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (fromIndex === toIndex) return;
      const newCols = [...gridState.columns];
      const [moved] = newCols.splice(fromIndex, 1);
      newCols.splice(toIndex, 0, moved);
      saveActiveGridState(
        { ...gridState, columns: newCols },
        { description: 'Reorder columns' },
      );
    },
    [gridState],
  );

  const handleDeleteRow = useCallback(
    (rowId: string) => {
      const updatedRows = gridState.rows.filter((r) => r.id !== rowId);
      saveActiveGridState(
        { ...gridState, rows: updatedRows },
        { description: 'Delete row' },
      );
    },
    [gridState],
  );

  const handleInsertRowAbove = useCallback(
    (targetRowId: string) => {
      const idx = gridState.rows.findIndex((r) => r.id === targetRowId);
      const newRow: GridRow = { id: `row_${Date.now()}` };
      for (const c of gridState.columns) {
        newRow[c.id] = '';
      }
      const updated = [...gridState.rows];
      if (idx === -1) updated.push(newRow);
      else updated.splice(idx, 0, newRow);
      saveActiveGridState(
        { ...gridState, rows: updated },
        { description: 'Insert row above' },
      );
    },
    [gridState],
  );

  const handleInsertRowBelow = useCallback(
    (targetRowId: string) => {
      const idx = gridState.rows.findIndex((r) => r.id === targetRowId);
      const newRow: GridRow = { id: `row_${Date.now()}` };
      for (const c of gridState.columns) {
        newRow[c.id] = '';
      }
      const updated = [...gridState.rows];
      if (idx === -1) updated.push(newRow);
      else updated.splice(idx + 1, 0, newRow);
      saveActiveGridState(
        { ...gridState, rows: updated },
        { description: 'Insert row below' },
      );
    },
    [gridState],
  );

  const handleSplitRow = useCallback(
    (rowId: string) => {
      const result = splitRowOptionA(gridState, rowId);
      if (result) {
        saveActiveGridState(result.nextState, {
          description: 'Split row',
          affected: { rowIds: [result.newRowId] },
        });
      }
    },
    [gridState],
  );

  const handleMergeRows = useCallback(
    (rowIds: string[]) => {
      const result = mergeRows(gridState, rowIds);
      if (result) {
        saveActiveGridState(result.nextState, {
          description: `Merge ${rowIds.length} rows`,
          affected: { rowIds: [result.mergedRowId] },
        });
      }
    },
    [gridState],
  );

  const handleMergeColumns = useCallback(
    (options: MergeColumnsOptions) => {
      const nextState = mergeColumns(gridState, options);
      saveActiveGridState(nextState, {
        description: `Merge columns (${options.newColumnName})`,
      });
    },
    [gridState],
  );

  const handleDeleteMultipleRows = useCallback(
    (rowIds: string[]) => {
      const nextState = deleteRowsById(gridState, rowIds);
      saveActiveGridState(nextState, {
        description: `Delete ${rowIds.length} row(s)`,
        affected: { rowIds },
      });
    },
    [gridState],
  );

  const handleToggleColumnVisibility = useCallback(
    (colId: string) => {
      const prev = gridState.columnVisibility || {};
      const isCurrentlyVisible = prev[colId] !== false;
      saveActiveGridState({
        ...gridState,
        columnVisibility: { ...prev, [colId]: !isCurrentlyVisible },
      });
    },
    [gridState],
  );

  const hasColumns = columns.length > 0;
  const hasRows = gridState.rows.length > 0;
  const isEmptyForPaper = hasColumns && filteredRows.length === 0;
  const canExtract = Boolean(
    paperContext && workspaceDirHandle && hasColumns && !isExtracting,
  );
  const canBackfill = Boolean(
    workspaceDirHandle && hasColumns && hasRows && !isExtracting,
  );
  const disabledReason = isExtracting
    ? 'Extraction in progress...'
    : !workspaceDirHandle
      ? 'Open a workspace folder first'
      : !paperContext
        ? 'Open a paper tab to extract data'
        : !hasColumns
          ? 'Open or initialize a grid with columns first'
          : undefined;

  const handleExtractPaperData = useCallback(async () => {
    if (!canExtract) return;
    await runDirectPaperExtraction({
      workspaceDirHandle,
      paperContext,
    });
  }, [canExtract, workspaceDirHandle, paperContext]);

  const handleBackfillMetadata = useCallback(async () => {
    if (!canBackfill) return;
    await runBackfillPaperMetadata({ workspaceDirHandle, paperContext });
  }, [canBackfill, workspaceDirHandle, paperContext]);

  useEffect(() => {
    onActionStateChange?.({
      hasColumns,
      hasRows,
      isEmptyForPaper,
      canExtract,
      canBackfill,
      disabledReason,
      isExtracting,
    });
  }, [
    hasColumns,
    hasRows,
    isEmptyForPaper,
    canExtract,
    canBackfill,
    disabledReason,
    isExtracting,
    onActionStateChange,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      extractPaperData: handleExtractPaperData,
      backfillMetadata: handleBackfillMetadata,
      addRow: () => {
        void handleAddRowForPaper();
      },
      addColumn: handleAddColumn,
    }),
    [
      handleExtractPaperData,
      handleBackfillMetadata,
      handleAddRowForPaper,
      handleAddColumn,
    ],
  );

  if (columns.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-6 bg-[var(--vs-bg-editor)] select-none">
        <p className="text-xs text-[var(--vs-fg-muted)] mb-3">
          No active data grid in workspace.
        </p>
        <button
          type="button"
          onClick={handleAddRowForPaper}
          className="flex items-center space-x-1.5 px-3 py-1.5 text-xs bg-[var(--vs-bg-menu)] hover:bg-[var(--vs-bg-surface)] text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] border border-[var(--vs-border-subtle)] rounded transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
          <span>Initialize Grid with Paper Data</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[var(--vs-bg-editor)]">
      <DataGridTable
        columns={columns}
        rows={filteredRows}
        columnVisibility={gridState.columnVisibility}
        onToggleColumnVisibility={handleToggleColumnVisibility}
        onUpdateCell={handleUpdateCell}
        onAddRow={handleAddRowForPaper}
        addRowLabel={paperContext ? 'Add Row for this Paper' : 'Add Row'}
        onDeleteRow={handleDeleteRow}
        onDeleteColumn={handleDeleteColumn}
        onRenameColumn={handleRenameColumn}
        onMoveColumnLeft={handleMoveColumnLeft}
        onMoveColumnRight={handleMoveColumnRight}
        onReorderColumns={handleReorderColumns}
        onSplitRow={handleSplitRow}
        onMergeRows={handleMergeRows}
        onMergeColumns={handleMergeColumns}
        onDeleteMultipleRows={handleDeleteMultipleRows}
        onAddColumn={handleAddColumn}
        onInsertRowAbove={handleInsertRowAbove}
        onInsertRowBelow={handleInsertRowBelow}
      />

      {/* Icon-only Floating Pill when bottom grid is empty or extraction is running */}
      {(filteredRows.length === 0 || isExtracting) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
          <button
            type="button"
            onClick={() => {
              if (isExtracting) {
                cancelDirectPaperExtraction();
              } else {
                void handleExtractPaperData();
              }
            }}
            disabled={!isExtracting && !canExtract}
            title={
              isExtracting
                ? `Stop extraction${extractingLabel ? ` (${extractingLabel})` : ''}`
                : canExtract
                  ? 'Extract Paper Data'
                  : disabledReason
            }
            aria-label={isExtracting ? 'Stop extraction' : 'Extract Paper Data'}
            className={`group pointer-events-auto flex items-center justify-center rounded-full bg-[var(--vs-bg-surface)]/95 backdrop-blur-md border border-[var(--vs-border-separator)]/90 shadow-[0_8px_24px_rgb(0,0,0,0.55),0_0_14px_rgba(78,201,176,0.12)] ring-1 ring-[var(--vs-fg-success)]/25 p-2.5 transition-all ${
              isExtracting
                ? 'text-[var(--vs-fg-info)] hover:text-[var(--vs-fg-danger)] hover:bg-[var(--vs-bg-surface)] hover:border-[var(--vs-border-subtle)]/50 hover:ring-[var(--vs-border-subtle)]/30 cursor-pointer'
                : canExtract
                  ? 'text-[var(--vs-fg-success)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] hover:border-[var(--vs-fg-success)]/60 cursor-pointer'
                  : 'text-[var(--vs-fg-muted)] opacity-55 cursor-not-allowed'
            }`}
          >
            {isExtracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin group-hover:hidden" />
                <X className="w-4 h-4 hidden group-hover:block" />
              </>
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
          </button>
        </div>
      )}

      {/* Compact Error Banner with Retry & Ask Agent handoff */}
      {extractError && (
        <div className="absolute bottom-3 right-3 z-30 flex items-center space-x-2 max-w-md px-2.5 py-1.5 rounded-md bg-[var(--vs-bg-surface)]/95 border border-[var(--vs-fg-danger)]/40 text-[11px] text-[var(--vs-fg-danger)] shadow-xl backdrop-blur-sm">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate" title={extractError}>
            {extractError}
          </span>
          <button
            type="button"
            onClick={() => void handleExtractPaperData()}
            disabled={!canExtract}
            className="px-1.5 py-0.5 rounded bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-active)] cursor-pointer shrink-0"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => {
              const err = extractError;
              clearQuickExtractError();
              handoffExtractionErrorToAgent(paperContext, err);
            }}
            className="px-1.5 py-0.5 rounded bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] text-[var(--vs-fg-on-accent)] cursor-pointer shrink-0"
          >
            Ask Agent
          </button>
          <button
            type="button"
            onClick={() => clearQuickExtractError()}
            className="text-rose-300/70 hover:text-[var(--vs-fg-active)] cursor-pointer shrink-0"
            title="Dismiss"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
});

BottomPanelDataGrid.displayName = 'BottomPanelDataGrid';

export default BottomPanelDataGrid;
