import type React from 'react';
import { useState, useRef, useEffect, useCallback } from 'react';
import { DataGridLaunchpad } from './DataGridLaunchpad';
import {
  type ScientificTemplate,
  SCIENTIFIC_TEMPLATES,
} from './scientificTemplates';
import { DataGridTable } from './DataGridTable';
import {
  parseTabularText,
  exportGridToDelimitedText,
} from '../../utils/csvGridParser';
import {
  applyMetadataToRow,
  BIBLIOGRAPHIC_FIELDS,
  getWorkspacePaperSuggestions,
  resolveDoiMetadata,
} from '../../services/doiMetadataService';
import { runBackfillPaperMetadata } from '../../services/quickExtractService';
import {
  createWorkspaceFile,
  fileExistsOnDisk,
  normalizeWorkspacePath,
  notifyWorkspaceFileChanged,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import {
  exportToBibTeX,
  exportToRis,
  exportToCsv,
  triggerFileDownload,
} from '../../utils/citationExport';
import {
  type GridColumn,
  type GridRow,
  loadActiveGridState,
  saveActiveGridState,
  subscribeToGridState,
} from '../../services/gridStateService';
import {
  splitRowOptionA,
  mergeRows,
  mergeColumns,
  deleteRowsById,
  type MergeColumnsOptions,
} from '../../utils/gridOperations';

export type { GridColumn, GridRow };

interface DataGridWorkspaceProps {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onRefreshWorkspace?: () => void;
  onOpenFolder?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
}

export const DataGridWorkspace: React.FC<DataGridWorkspaceProps> = ({
  workspaceDirHandle,
  onRefreshWorkspace: _onRefreshWorkspace,
  onOpenFolder,
  onDirtyChange,
}) => {
  const [gridTitle, setGridTitle] = useState<string>(
    () => loadActiveGridState().title,
  );
  const [activeFilePath, setActiveFilePath] = useState<string | undefined>(
    () => loadActiveGridState().filePath,
  );
  const [isSourceFileDeleted, setIsSourceFileDeleted] = useState(false);
  const [columns, setColumns] = useState<GridColumn[]>(
    () => loadActiveGridState().columns,
  );
  const [rows, setRows] = useState<GridRow[]>(() => loadActiveGridState().rows);
  const [columnVisibility, setColumnVisibility] = useState<
    Record<string, boolean>
  >(() => loadActiveGridState().columnVisibility || {});

  const [paperSuggestions, setPaperSuggestions] = useState<
    Array<{ doi: string; title: string; authors?: string[] }>
  >([]);
  const [globalFilter, setGlobalFilter] = useState('');

  const isInternalUpdate = useRef(false);
  const isIncomingUpdate = useRef(false);
  const autoSaveTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Subscribe to external grid updates (e.g. from bottom panel or undo/redo)
  useEffect(() => {
    const unsubscribe = subscribeToGridState((state) => {
      if (isInternalUpdate.current) return;
      isIncomingUpdate.current = true;
      setGridTitle(state.title);
      setActiveFilePath((prev) => {
        if (state.filePath !== prev) {
          setIsSourceFileDeleted(false);
        }
        return state.filePath;
      });
      setColumns(state.columns);
      setRows(state.rows);
      if (state.columnVisibility) setColumnVisibility(state.columnVisibility);
    });
    return unsubscribe;
  }, []);

  // Auto-persist active grid state via gridStateService
  useEffect(() => {
    if (isIncomingUpdate.current) {
      isIncomingUpdate.current = false;
      return;
    }
    isInternalUpdate.current = true;
    saveActiveGridState({
      title: gridTitle,
      filePath: activeFilePath,
      columns,
      rows,
      columnVisibility,
    });
    const timer = setTimeout(() => {
      isInternalUpdate.current = false;
    }, 50);
    return () => clearTimeout(timer);
  }, [gridTitle, activeFilePath, columns, rows, columnVisibility]);

  // Detect deletion of the active CSV backing file (keep extracted rows intact)
  useEffect(() => {
    if (!activeFilePath) {
      setIsSourceFileDeleted(false);
      return;
    }
    const targetNorm = normalizeWorkspacePath(activeFilePath).toLowerCase();

    const handleFileChanged = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (!detail?.path) return;
      const eventNorm = normalizeWorkspacePath(detail.path).toLowerCase();
      const matches =
        eventNorm === targetNorm ||
        (Boolean(detail.isDir) && targetNorm.startsWith(`${eventNorm}/`));
      if (!matches) return;

      if (detail.action === 'delete') {
        if (autoSaveTimerRef.current) {
          clearTimeout(autoSaveTimerRef.current);
          autoSaveTimerRef.current = null;
        }
        setIsSourceFileDeleted(true);
      } else if (detail.action === 'create' || detail.action === 'write') {
        setIsSourceFileDeleted(false);
      }
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleFileChanged);
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleFileChanged,
      );
  }, [activeFilePath]);

  // Verify backing CSV still exists when folder handle or activeFilePath changes
  useEffect(() => {
    if (!workspaceDirHandle || !activeFilePath) return;
    let cancelled = false;
    void fileExistsOnDisk(workspaceDirHandle, activeFilePath).then((exists) => {
      if (!cancelled) setIsSourceFileDeleted(!exists);
    });
    return () => {
      cancelled = true;
    };
  }, [workspaceDirHandle, activeFilePath]);

  // Debounced auto-save directly to an EXISTING workspace CSV file on disk.
  // Never silently recreates deleted or unsaved CSV files (VS Code semantics).
  useEffect(() => {
    if (
      !workspaceDirHandle ||
      columns.length === 0 ||
      !activeFilePath ||
      isSourceFileDeleted
    ) {
      return;
    }

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = setTimeout(async () => {
      try {
        const exists = await fileExistsOnDisk(
          workspaceDirHandle,
          activeFilePath,
        );
        if (!exists) {
          setIsSourceFileDeleted(true);
          return;
        }
        const csvContent = exportToCsv(columns, rows);
        await createWorkspaceFile(
          workspaceDirHandle,
          activeFilePath,
          csvContent,
          {
            overwrite: true,
            createIfMissing: false,
            source: 'editor',
          },
        );
        notifyWorkspaceFileChanged({
          action: 'write',
          path: activeFilePath,
          isDir: false,
          source: 'editor',
        });
        _onRefreshWorkspace?.();
      } catch (err) {
        if (err instanceof Error && err.name === 'NotFoundError') {
          setIsSourceFileDeleted(true);
          return;
        }
        console.warn('Auto-save grid to disk failed:', err);
      }
    }, 800);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [
    columns,
    rows,
    activeFilePath,
    isSourceFileDeleted,
    workspaceDirHandle,
    _onRefreshWorkspace,
  ]);

  // Listen to column visibility and metadata actions from header popover (P3, P4)
  useEffect(() => {
    const handleColumnAction = (e: Event) => {
      const customEvent = e as CustomEvent<{
        type: 'toggle_visibility' | 'show_all' | 'add_metadata_column';
        colId?: string;
        fieldKey?: string;
      }>;
      if (!customEvent.detail) return;
      const { type, colId, fieldKey } = customEvent.detail;
      if (type === 'toggle_visibility' && colId) {
        handleToggleColumnVisibility(colId);
      } else if (type === 'show_all') {
        handleShowAllColumns();
      } else if (type === 'add_metadata_column' && fieldKey) {
        handleAddBibliographicColumn(fieldKey);
      }
    };
    window.addEventListener('litsift-grid-column-action', handleColumnAction);
    return () =>
      window.removeEventListener(
        'litsift-grid-column-action',
        handleColumnAction,
      );
  }, []);

  // Listen to global filter changes from the left sidebar
  useEffect(() => {
    const handleFilterEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ filter: string }>;
      if (customEvent.detail && customEvent.detail.filter !== undefined) {
        setGlobalFilter(customEvent.detail.filter);
      }
    };
    window.addEventListener('litsift-grid-filter', handleFilterEvent);
    return () =>
      window.removeEventListener('litsift-grid-filter', handleFilterEvent);
  }, []);

  // Listen to top-level tab bar contextual action events
  useEffect(() => {
    const handleActionEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{
        action: string;
        templateId?: string;
      }>;
      if (!customEvent.detail) return;
      const { action, templateId } = customEvent.detail;
      switch (action) {
        case 'save_workspace':
          handleSaveToWorkspace();
          break;
        case 'apply_template': {
          const tmpl = SCIENTIFIC_TEMPLATES.find((t) => t.id === templateId);
          if (tmpl) handleSelectTemplate(tmpl);
          break;
        }
        case 'import_csv':
          headerCsvInputRef.current?.click();
          break;
        case 'import_schema':
          headerSchemaInputRef.current?.click();
          break;
        case 'export_csv':
          handleExportCsv();
          break;
        case 'export_bibtex':
          handleExportBibTeX();
          break;
        case 'export_ris':
          handleExportRis();
          break;
        case 'export_schema':
          handleExportSchema();
          break;
        case 'clear_table':
          handleDeleteGrid();
          break;
        case 'backfill_metadata':
          void runBackfillPaperMetadata({ workspaceDirHandle });
          break;
      }
    };
    window.addEventListener('litsift-grid-action', handleActionEvent);
    return () =>
      window.removeEventListener('litsift-grid-action', handleActionEvent);
  }, [workspaceDirHandle]);

  useEffect(() => {
    if (workspaceDirHandle) {
      getWorkspacePaperSuggestions(workspaceDirHandle).then((res) => {
        setPaperSuggestions(res);
      });
    }
  }, [workspaceDirHandle]);

  const headerCsvInputRef = useRef<HTMLInputElement>(null);
  const headerSchemaInputRef = useRef<HTMLInputElement>(null);

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseTabularText(text, file.name);

      if (parsed.columns.length === 0) return;

      const titleName = file.name;
      setColumns(parsed.columns);
      setRows(parsed.gridRows);
      setGridTitle(titleName);
      setActiveFilePath(titleName);
    } catch (err) {
      console.error('Failed to import CSV:', err);
    }
  };

  const handleImportSchema = async (file: File) => {
    try {
      const text = await file.text();
      if (file.name.endsWith('.json')) {
        const parsedJson = JSON.parse(text);
        if (Array.isArray(parsedJson.columns)) {
          setColumns(parsedJson.columns);
          setRows([]);
          setGridTitle(file.name.replace(/\.schema\.json$/, '.csv'));
          return;
        }
      }

      // Fallback: parse CSV headers only
      const parsed = parseTabularText(text, file.name);
      if (parsed.columns.length > 0) {
        setColumns(parsed.columns);
        setRows([]);
        setGridTitle(file.name);
      }
    } catch (err) {
      console.error('Failed to import schema:', err);
    }
  };

  const handleExportSchema = () => {
    if (columns.length === 0) return;
    const schemaData = {
      version: '1.0',
      name: gridTitle.replace(/\.csv$/, ''),
      columns: columns.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        isMetadata: c.isMetadata,
      })),
    };

    const blob = new Blob([JSON.stringify(schemaData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${gridTitle.replace(/\.csv$/, '')}.schema.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (columns.length === 0) return;
    const csvContent = exportToCsv(columns, rows);
    triggerFileDownload(
      csvContent,
      gridTitle.endsWith('.csv') ? gridTitle : `${gridTitle}.csv`,
      'text/csv;charset=utf-8;',
    );
  };

  const handleExportBibTeX = () => {
    if (rows.length === 0) return;
    const bibContent = exportToBibTeX(columns, rows);
    triggerFileDownload(
      bibContent,
      `${gridTitle.replace(/\.csv$/, '')}.bib`,
      'text/plain;charset=utf-8;',
    );
  };

  const handleExportRis = () => {
    if (rows.length === 0) return;
    const risContent = exportToRis(columns, rows);
    triggerFileDownload(
      risContent,
      `${gridTitle.replace(/\.csv$/, '')}.ris`,
      'text/plain;charset=utf-8;',
    );
  };

  const handleSaveToWorkspace = async () => {
    if (!workspaceDirHandle || columns.length === 0) return;
    try {
      const targetPath =
        activeFilePath ||
        (gridTitle.endsWith('.csv') || gridTitle.endsWith('.tsv')
          ? gridTitle
          : `${gridTitle}.csv`);
      const isTsv = targetPath.toLowerCase().endsWith('.tsv');
      const csvData = isTsv
        ? exportGridToDelimitedText(columns, rows, '\t')
        : exportToCsv(columns, rows);
      await createWorkspaceFile(workspaceDirHandle, targetPath, csvData, {
        overwrite: true,
        createIfMissing: true,
        requestPermission: true,
        source: 'user',
      });
      setActiveFilePath(targetPath);
      setIsSourceFileDeleted(false);
      _onRefreshWorkspace?.();
    } catch (err) {
      console.error('Failed to save to workspace:', err);
    }
  };

  const handleSaveAsWorkspace = async () => {
    if (!workspaceDirHandle || columns.length === 0) return;
    const suggested = activeFilePath || gridTitle || 'Untitled Grid.csv';
    const nextName = window.prompt('Save grid as workspace file:', suggested);
    if (!nextName || !nextName.trim()) return;
    const trimmed =
      nextName.trim().toLowerCase().endsWith('.csv') ||
      nextName.trim().toLowerCase().endsWith('.tsv')
        ? nextName.trim()
        : `${nextName.trim()}.csv`;
    try {
      const isTsv = trimmed.toLowerCase().endsWith('.tsv');
      const csvData = isTsv
        ? exportGridToDelimitedText(columns, rows, '\t')
        : exportToCsv(columns, rows);
      await createWorkspaceFile(workspaceDirHandle, trimmed, csvData, {
        overwrite: true,
        createIfMissing: true,
        requestPermission: true,
        source: 'user',
      });
      setGridTitle(trimmed.split('/').pop() || trimmed);
      setActiveFilePath(trimmed);
      setIsSourceFileDeleted(false);
      _onRefreshWorkspace?.();
    } catch (err) {
      console.error('Failed to save grid as:', err);
    }
  };

  const handleSelectTemplate = (template: ScientificTemplate) => {
    setColumns(template.columns);
    setRows([{ id: `row_${Date.now()}` }]);
    setGridTitle(`${template.name}.csv`);
  };

  const handleStartBlank = () => {
    setColumns([
      { id: 'col_1', name: 'Variable 1', type: 'text' },
      { id: 'col_2', name: 'Variable 2', type: 'text' },
    ]);
    setRows([{ id: 'row_1', col_1: '', col_2: '' }]);
  };

  const pendingDraftSaveRef = useRef<{
    columns: GridColumn[];
    rows: GridRow[];
  } | null>(null);

  const handleSaveDraftSchema = (
    draftColumns: GridColumn[],
    draftRows: GridRow[],
  ): boolean => {
    if (!workspaceDirHandle) {
      pendingDraftSaveRef.current = {
        columns: draftColumns,
        rows: draftRows,
      };
      onOpenFolder?.();
      return false;
    }
    pendingDraftSaveRef.current = null;
    setColumns(draftColumns);
    setRows(draftRows);
    saveActiveGridState({
      title: gridTitle,
      filePath: activeFilePath,
      columns: draftColumns,
      rows: draftRows,
    });
    onDirtyChange?.(false);
    return true;
  };

  useEffect(() => {
    if (!workspaceDirHandle || !pendingDraftSaveRef.current) return;
    const { columns: draftColumns, rows: draftRows } =
      pendingDraftSaveRef.current;
    pendingDraftSaveRef.current = null;
    setColumns(draftColumns);
    setRows(draftRows);
    saveActiveGridState({
      title: gridTitle,
      filePath: activeFilePath,
      columns: draftColumns,
      rows: draftRows,
    });
    onDirtyChange?.(false);
  }, [workspaceDirHandle, gridTitle, activeFilePath, onDirtyChange]);

  const handlePickCorpusFields = () => {
    const defaultCorpusCols: GridColumn[] = [
      {
        id: 'doi',
        name: 'Article DOI',
        type: 'doi',
        isMetadata: true,
        isEssential: true,
      },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      {
        id: 'author',
        name: 'Corresponding Author',
        type: 'text',
        isMetadata: true,
      },
      { id: 'email', name: 'Author Email', type: 'text', isMetadata: true },
      {
        id: 'institution',
        name: 'Author Institution',
        type: 'text',
        isMetadata: true,
      },
      { id: 'notes', name: 'Extraction Notes', type: 'text' },
    ];
    setColumns(defaultCorpusCols);
    setRows([
      {
        id: 'row_1',
        doi: '',
        title: '',
        author: '',
        email: '',
        institution: '',
        notes: '',
      },
    ]);
  };

  const handleAddColumn = () => {
    const colNumber = columns.length + 1;
    const newCol: GridColumn = {
      id: `col_${Date.now()}`,
      name: `Variable ${colNumber}`,
      type: 'text',
    };
    setColumns((prev) => [...prev, newCol]);
  };

  const handleUpdateCell = useCallback(
    async (rowId: string, colId: string, value: string) => {
      setRows((prev) =>
        prev.map((r) => (r.id === rowId ? { ...r, [colId]: value } : r)),
      );

      const targetCol = columns.find((c) => c.id === colId);
      const isDoiCol =
        targetCol?.type === 'doi' ||
        targetCol?.id.toLowerCase().includes('doi') ||
        targetCol?.name.toLowerCase().includes('doi');

      if (isDoiCol && value.includes('/') && value.trim().length > 5) {
        const meta = await resolveDoiMetadata(value, workspaceDirHandle);
        if (meta) {
          setRows((prev) =>
            prev.map((r) =>
              r.id === rowId
                ? applyMetadataToRow(r, columns, meta).updatedRow
                : r,
            ),
          );
        }
      }
    },
    [columns, workspaceDirHandle],
  );

  const handleAddRow = () => {
    const newRow: GridRow = { id: `row_${Date.now()}` };
    for (const c of columns) {
      newRow[c.id] = '';
    }
    setRows((prev) => [...prev, newRow]);
  };

  const handleInsertRowAbove = (targetRowId: string) => {
    const idx = rows.findIndex((r) => r.id === targetRowId);
    if (idx === -1) return handleAddRow();
    const newRow: GridRow = { id: `row_${Date.now()}` };
    for (const c of columns) {
      newRow[c.id] = '';
    }
    const updated = [...rows];
    updated.splice(idx, 0, newRow);
    setRows(updated);
  };

  const handleInsertRowBelow = (targetRowId: string) => {
    const idx = rows.findIndex((r) => r.id === targetRowId);
    if (idx === -1) return handleAddRow();
    const newRow: GridRow = { id: `row_${Date.now()}` };
    for (const c of columns) {
      newRow[c.id] = '';
    }
    const updated = [...rows];
    updated.splice(idx + 1, 0, newRow);
    setRows(updated);
  };

  const handleDeleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleDeleteColumn = (colId: string) => {
    const targetCol = columns.find((c) => c.id === colId);
    if (
      targetCol?.isEssential ||
      targetCol?.type === 'doi' ||
      targetCol?.id === 'doi'
    ) {
      console.warn(`Prevented deletion of essential column: ${colId}`);
      return;
    }
    setColumns((prev) => prev.filter((c) => c.id !== colId));
  };

  const handleToggleColumnVisibility = (colId: string) => {
    setColumnVisibility((prev) => {
      const isCurrentlyVisible = prev[colId] !== false;
      return { ...prev, [colId]: !isCurrentlyVisible };
    });
  };

  const handleShowAllColumns = () => {
    setColumnVisibility({});
  };

  const handleAddBibliographicColumn = async (fieldKey: string) => {
    const fieldDef = BIBLIOGRAPHIC_FIELDS.find((f) => f.key === fieldKey);
    if (!fieldDef) return;

    // Check if column already exists
    const existing = columns.find(
      (c) =>
        c.id === fieldDef.key ||
        c.name.toLowerCase() === fieldDef.name.toLowerCase(),
    );
    if (existing) {
      setColumnVisibility((prev) => ({ ...prev, [existing.id]: true }));
      return;
    }

    const newCol: GridColumn = {
      id: fieldDef.key,
      name: fieldDef.name,
      type: fieldDef.type,
      isMetadata: true,
    };

    setColumns((prev) => [...prev, newCol]);
    setColumnVisibility((prev) => ({ ...prev, [newCol.id]: true }));

    // Backfill rows asynchronously if they have DOIs
    const doiCol = columns.find(
      (c) =>
        c.type === 'doi' ||
        c.id === 'doi' ||
        c.name.toLowerCase().includes('doi'),
    );
    if (doiCol) {
      const updatedRows = await Promise.all(
        rows.map(async (row) => {
          const rawDoi = row[doiCol.id];
          if (rawDoi && typeof rawDoi === 'string' && rawDoi.includes('/')) {
            const meta = await resolveDoiMetadata(rawDoi, workspaceDirHandle);
            if (meta) {
              const val = fieldDef.getValue(meta);
              if (val !== undefined && !row[newCol.id]) {
                return { ...row, [newCol.id]: val };
              }
            }
          }
          return row;
        }),
      );
      setRows(updatedRows);
    }
  };

  const handleRenameColumn = (colId: string, newName: string) => {
    setColumns((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, name: newName } : c)),
    );
  };

  const handleMoveColumnLeft = (colId: string) => {
    setColumns((prev) => {
      const index = prev.findIndex((c) => c.id === colId);
      if (index <= 0) return prev;
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleMoveColumnRight = (colId: string) => {
    setColumns((prev) => {
      const index = prev.findIndex((c) => c.id === colId);
      if (index < 0 || index >= prev.length - 1) return prev;
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
  };

  const handleReorderColumns = (fromIndex: number, toIndex: number) => {
    setColumns((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  };

  const handleSplitRow = (rowId: string) => {
    const currentState = { title: gridTitle, columns, rows };
    const result = splitRowOptionA(currentState, rowId);
    if (result) {
      saveActiveGridState(result.nextState, {
        description: 'Split row',
        affected: { rowIds: [result.newRowId] },
      });
      setRows(result.nextState.rows);
    }
  };

  const handleMergeRows = (rowIds: string[]) => {
    const currentState = { title: gridTitle, columns, rows };
    const result = mergeRows(currentState, rowIds);
    if (result) {
      saveActiveGridState(result.nextState, {
        description: `Merge ${rowIds.length} rows`,
        affected: { rowIds: [result.mergedRowId] },
      });
      setRows(result.nextState.rows);
    }
  };

  const handleMergeColumns = (options: MergeColumnsOptions) => {
    const currentState = { title: gridTitle, columns, rows };
    const nextState = mergeColumns(currentState, options);
    saveActiveGridState(nextState, {
      description: `Merge columns (${options.newColumnName})`,
    });
    setColumns(nextState.columns);
    setRows(nextState.rows);
  };

  const handleDeleteMultipleRows = (rowIds: string[]) => {
    const currentState = { title: gridTitle, columns, rows };
    const nextState = deleteRowsById(currentState, rowIds);
    saveActiveGridState(nextState, {
      description: `Delete ${rowIds.length} row(s)`,
      affected: { rowIds },
    });
    setRows(nextState.rows);
  };

  const resetGridToEmpty = useCallback((description: string) => {
    const emptyState = {
      title: 'Untitled Grid.csv',
      filePath: undefined,
      columns: [],
      rows: [],
      columnVisibility: {},
    };
    setColumns([]);
    setRows([]);
    setGridTitle(emptyState.title);
    setActiveFilePath(undefined);
    setIsSourceFileDeleted(false);
    setColumnVisibility({});
    saveActiveGridState(emptyState, { description, source: 'user' });
  }, []);

  const handleDiscardDeletedGrid = () => {
    const label = activeFilePath || gridTitle;
    if (
      window.confirm(
        `Discard the preserved rows from "${label}"? This clears the active Data Grid and cannot be undone after reload.`,
      )
    ) {
      resetGridToEmpty(`Discard deleted grid (${label})`);
    }
  };

  const handleDeleteGrid = () => {
    if (
      window.confirm(
        `Clear and delete "${gridTitle}"? All active columns and rows will be reset.`,
      )
    ) {
      resetGridToEmpty(`Clear grid (${gridTitle})`);
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] font-sans select-none overflow-hidden">
      {/* Hidden file inputs for header actions */}
      <input
        ref={headerCsvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportCsv(file);
          e.target.value = '';
        }}
      />
      <input
        ref={headerSchemaInputRef}
        type="file"
        accept=".json,.csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportSchema(file);
          e.target.value = '';
        }}
      />

      {/* Banner when source CSV was deleted on disk (extracted rows stay safe) */}
      {isSourceFileDeleted && columns.length > 0 && (
        <div className="px-3 py-1.5 bg-amber-950/50 border-b border-amber-500/30 flex items-center justify-between text-xs text-amber-100 flex-shrink-0">
          <span className="truncate">
            Source file{' '}
            <span className="font-mono text-amber-300">{activeFilePath}</span>{' '}
            was deleted from disk. Extracted rows are preserved in this
            workspace.
          </span>
          <div className="flex items-center space-x-2 shrink-0 ml-3">
            <button
              type="button"
              onClick={() => void handleSaveToWorkspace()}
              className="px-2 py-0.5 rounded bg-amber-600/80 hover:bg-amber-500 text-[var(--vs-fg-active)] text-[11px] font-medium cursor-pointer transition-colors"
            >
              Save to Recreate
            </button>
            <button
              type="button"
              onClick={() => void handleSaveAsWorkspace()}
              className="px-2 py-0.5 rounded bg-[var(--vs-bg-hover)] hover:bg-[var(--vs-bg-active)] text-[var(--vs-fg-primary)] text-[11px] cursor-pointer transition-colors"
            >
              Save As...
            </button>
            <button
              type="button"
              onClick={handleDiscardDeletedGrid}
              className="px-2 py-0.5 rounded bg-rose-950/70 hover:bg-rose-700/80 border border-rose-500/40 text-rose-200 hover:text-[var(--vs-fg-active)] text-[11px] cursor-pointer transition-colors"
              title="Discard preserved rows and clear the Data Grid"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Canvas Body - starts directly beneath editor tab bar */}
      <div className="flex-1 overflow-hidden relative">
        {columns.length === 0 ? (
          <DataGridLaunchpad
            onImportCsv={handleImportCsv}
            onImportSchema={handleImportSchema}
            onStartBlank={handleStartBlank}
            onPickCorpusFields={handlePickCorpusFields}
            onSelectTemplate={handleSelectTemplate}
            onDirtyChange={onDirtyChange}
            onSaveDraftSchema={handleSaveDraftSchema}
          />
        ) : (
          <DataGridTable
            columns={columns}
            rows={rows}
            columnVisibility={columnVisibility}
            onToggleColumnVisibility={handleToggleColumnVisibility}
            globalFilter={globalFilter}
            onGlobalFilterChange={setGlobalFilter}
            paperSuggestions={paperSuggestions}
            onUpdateCell={handleUpdateCell}
            onAddRow={handleAddRow}
            onAddColumn={handleAddColumn}
            onInsertRowAbove={handleInsertRowAbove}
            onInsertRowBelow={handleInsertRowBelow}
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
          />
        )}
      </div>
    </div>
  );
};

export default DataGridWorkspace;
