import React, { useState, useRef, useEffect } from 'react';
import { DataGridLaunchpad, ScientificTemplate, SCIENTIFIC_TEMPLATES } from './DataGridLaunchpad';
import { DataGridTable } from './DataGridTable';
import { parseCsvText } from '../../utils/csvGridParser';
import { resolveDoiMetadata, getWorkspacePaperSuggestions } from '../../services/doiMetadataService';
import { createWorkspaceFile } from '../../services/fileSystemService';
import { 
  exportToBibTeX, 
  exportToRis, 
  exportToCsv, 
  triggerFileDownload 
} from '../../utils/citationExport';
import { 
  GridColumn, 
  GridRow, 
  loadActiveGridState, 
  saveActiveGridState, 
  subscribeToGridState 
} from '../../services/gridStateService';
import { 
  splitRowOptionA, 
  mergeRows,
  mergeColumns, 
  deleteRowsById, 
  type MergeColumnsOptions 
} from '../../utils/gridOperations';

export type { GridColumn, GridRow };

interface DataGridWorkspaceProps {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onRefreshWorkspace?: () => void;
}

export const DataGridWorkspace: React.FC<DataGridWorkspaceProps> = ({
  workspaceDirHandle,
  onRefreshWorkspace: _onRefreshWorkspace,
}) => {
  const [gridTitle, setGridTitle] = useState<string>(() => loadActiveGridState().title);
  const [columns, setColumns] = useState<GridColumn[]>(() => loadActiveGridState().columns);
  const [rows, setRows] = useState<GridRow[]>(() => loadActiveGridState().rows);

  const [paperSuggestions, setPaperSuggestions] = useState<Array<{ doi: string; title: string; authors?: string[] }>>([]);
  const [globalFilter, setGlobalFilter] = useState('');

  const isInternalUpdate = useRef(false);
  const isIncomingUpdate = useRef(false);

  // Subscribe to external grid updates (e.g. from bottom panel or undo/redo)
  useEffect(() => {
    const unsubscribe = subscribeToGridState((state) => {
      if (isInternalUpdate.current) return;
      isIncomingUpdate.current = true;
      setGridTitle(state.title);
      setColumns(state.columns);
      setRows(state.rows);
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
    saveActiveGridState({ title: gridTitle, columns, rows });
    const timer = setTimeout(() => {
      isInternalUpdate.current = false;
    }, 50);
    return () => clearTimeout(timer);
  }, [gridTitle, columns, rows]);

  // Listen to global filter changes from the left sidebar
  useEffect(() => {
    const handleFilterEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ filter: string }>;
      if (customEvent.detail && customEvent.detail.filter !== undefined) {
        setGlobalFilter(customEvent.detail.filter);
      }
    };
    window.addEventListener('litsift-grid-filter', handleFilterEvent);
    return () => window.removeEventListener('litsift-grid-filter', handleFilterEvent);
  }, []);

  // Listen to top-level tab bar contextual action events
  useEffect(() => {
    const handleActionEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ action: string; templateId?: string }>;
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
      }
    };
    window.addEventListener('litsift-grid-action', handleActionEvent);
    return () => window.removeEventListener('litsift-grid-action', handleActionEvent);
  }, [columns, rows, gridTitle, workspaceDirHandle]);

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
      const parsed = parseCsvText(text);

      if (parsed.headers.length === 0) return;

      const newCols: GridColumn[] = parsed.headers.map((h, i) => {
        const lower = h.toLowerCase();
        const isDoi = lower.includes('doi');
        const isMetadata = lower.includes('doi') || lower.includes('author') || lower.includes('title') || lower.includes('journal');
        return {
          id: `col_${i}_${h.replace(/[^a-zA-Z0-9]/g, '_')}`,
          name: h,
          type: isDoi ? 'doi' : 'text',
          isMetadata,
        };
      });

      const newRows: GridRow[] = parsed.rows.map((rowVals, rIndex) => {
        const rowObj: GridRow = { id: `row_${rIndex + 1}` };
        newCols.forEach((col, cIndex) => {
          rowObj[col.id] = rowVals[cIndex] ?? '';
        });
        return rowObj;
      });

      setColumns(newCols);
      setRows(newRows);
      setGridTitle(file.name.endsWith('.csv') ? file.name : `${file.name}.csv`);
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
      const parsed = parseCsvText(text);
      if (parsed.headers.length > 0) {
        const newCols: GridColumn[] = parsed.headers.map((h, i) => ({
          id: `col_${i}_${h.replace(/[^a-zA-Z0-9]/g, '_')}`,
          name: h,
          type: 'text',
        }));
        setColumns(newCols);
        setRows([]);
        setGridTitle(file.name.endsWith('.csv') ? file.name : `${file.name}.csv`);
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

    const blob = new Blob([JSON.stringify(schemaData, null, 2)], { type: 'application/json' });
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
    triggerFileDownload(csvContent, gridTitle.endsWith('.csv') ? gridTitle : `${gridTitle}.csv`, 'text/csv;charset=utf-8;');
  };

  const handleExportBibTeX = () => {
    if (rows.length === 0) return;
    const bibContent = exportToBibTeX(columns, rows);
    triggerFileDownload(bibContent, `${gridTitle.replace(/\.csv$/, '')}.bib`, 'text/plain;charset=utf-8;');
  };

  const handleExportRis = () => {
    if (rows.length === 0) return;
    const risContent = exportToRis(columns, rows);
    triggerFileDownload(risContent, `${gridTitle.replace(/\.csv$/, '')}.ris`, 'text/plain;charset=utf-8;');
  };

  const handleSaveToWorkspace = async () => {
    if (!workspaceDirHandle || columns.length === 0) return;
    try {
      const csvData = exportToCsv(columns, rows);
      const fileName = gridTitle.endsWith('.csv') ? gridTitle : `${gridTitle}.csv`;
      await createWorkspaceFile(workspaceDirHandle, fileName, csvData);
      _onRefreshWorkspace?.();
    } catch (err) {
      console.error('Failed to save to workspace:', err);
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
    setRows([
      { id: 'row_1', col_1: '', col_2: '' }
    ]);
  };

  const handlePickCorpusFields = () => {
    const defaultCorpusCols: GridColumn[] = [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      { id: 'author', name: 'Corresponding Author', type: 'text', isMetadata: true },
      { id: 'email', name: 'Author Email', type: 'text', isMetadata: true },
      { id: 'institution', name: 'Author Institution', type: 'text', isMetadata: true },
      { id: 'notes', name: 'Extraction Notes', type: 'text' },
    ];
    setColumns(defaultCorpusCols);
    setRows([
      { id: 'row_1', doi: '', title: '', author: '', email: '', institution: '', notes: '' }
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

  const handleUpdateCell = async (rowId: string, colId: string, value: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, [colId]: value } : r))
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
          prev.map((r) => {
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
              if ((lowerName.includes('orcid') || lowerId.includes('orcid')) && meta.authorOrcid && !updated[c.id]) {
                updated[c.id] = meta.authorOrcid;
              }
              if ((lowerName.includes('year') || lowerId.includes('year')) && meta.year && !updated[c.id]) {
                updated[c.id] = String(meta.year);
              }
              if ((lowerName.includes('journal') || lowerId.includes('journal')) && meta.journal && !updated[c.id]) {
                updated[c.id] = meta.journal;
              }
              if ((lowerName.includes('license') || lowerId.includes('license')) && meta.license && !updated[c.id]) {
                updated[c.id] = meta.license;
              }
            });

            return updated;
          })
        );
      }
    }
  };

  const handleAddRow = () => {
    const newRow: GridRow = { id: `row_${Date.now()}` };
    columns.forEach((c) => {
      newRow[c.id] = '';
    });
    setRows((prev) => [...prev, newRow]);
  };

  const handleInsertRowAbove = (targetRowId: string) => {
    const idx = rows.findIndex((r) => r.id === targetRowId);
    if (idx === -1) return handleAddRow();
    const newRow: GridRow = { id: `row_${Date.now()}` };
    columns.forEach((c) => {
      newRow[c.id] = '';
    });
    const updated = [...rows];
    updated.splice(idx, 0, newRow);
    setRows(updated);
  };

  const handleInsertRowBelow = (targetRowId: string) => {
    const idx = rows.findIndex((r) => r.id === targetRowId);
    if (idx === -1) return handleAddRow();
    const newRow: GridRow = { id: `row_${Date.now()}` };
    columns.forEach((c) => {
      newRow[c.id] = '';
    });
    const updated = [...rows];
    updated.splice(idx + 1, 0, newRow);
    setRows(updated);
  };

  const handleDeleteRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.id !== rowId));
  };

  const handleDeleteColumn = (colId: string) => {
    setColumns((prev) => prev.filter((c) => c.id !== colId));
  };

  const handleRenameColumn = (colId: string, newName: string) => {
    setColumns((prev) =>
      prev.map((c) => (c.id === colId ? { ...c, name: newName } : c))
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

  const handleDeleteGrid = () => {
    if (window.confirm(`Clear and delete "${gridTitle}"? All active columns and rows will be reset.`)) {
      setColumns([]);
      setRows([]);
      setGridTitle('Untitled Grid.csv');
      try {
        localStorage.removeItem('litsift_active_grid');
      } catch {}
    }
  };

  return (
    <div className="flex flex-col h-full w-full bg-[#1f1f1f] text-[#cccccc] font-sans select-none overflow-hidden">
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

      {/* Canvas Body - starts directly beneath editor tab bar */}
      <div className="flex-1 overflow-hidden relative">
        {columns.length === 0 ? (
          <DataGridLaunchpad
            onImportCsv={handleImportCsv}
            onImportSchema={handleImportSchema}
            onStartBlank={handleStartBlank}
            onPickCorpusFields={handlePickCorpusFields}
            onSelectTemplate={handleSelectTemplate}
          />
        ) : (
          <DataGridTable
            columns={columns}
            rows={rows}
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
