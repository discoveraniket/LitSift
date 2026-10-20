import React, { useState, useRef, useEffect } from 'react';
import { 
  FileSpreadsheet, 
  Plus, 
  Upload, 
  Download, 
  FileCode, 
  Layers, 
  Edit2, 
  Check,
  Trash2,
  ChevronDown
} from 'lucide-react';
import { DataGridLaunchpad } from './DataGridLaunchpad';
import { DataGridTable } from './DataGridTable';
import { GridHistoryControls } from './GridHistoryControls';
import { parseCsvText } from '../../utils/csvGridParser';
import { resolveDoiMetadata, getWorkspacePaperSuggestions } from '../../services/doiMetadataService';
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

interface CorpusFieldOption {
  key: string;
  name: string;
  type: 'doi' | 'text';
  description: string;
}

const AVAILABLE_CORPUS_FIELDS: CorpusFieldOption[] = [
  { key: 'doi', name: 'Article DOI', type: 'doi', description: 'Digital Object Identifier' },
  { key: 'title', name: 'Paper Title', type: 'text', description: 'Clean article title' },
  { key: 'author', name: 'Corresponding Author', type: 'text', description: 'Lead or corresponding author' },
  { key: 'email', name: 'Author Email', type: 'text', description: 'Author contact email' },
  { key: 'institution', name: 'Author Institution', type: 'text', description: 'Affiliation and institution' },
  { key: 'orcid', name: 'Author ORCID', type: 'text', description: 'ORCID researcher profile link' },
  { key: 'journal', name: 'Journal', type: 'text', description: 'Publication journal' },
  { key: 'year', name: 'Publication Year', type: 'text', description: 'Year of publication' },
  { key: 'license', name: 'License', type: 'text', description: 'Open Access copyright license' },
  { key: 'pmcid', name: 'PMCID', type: 'text', description: 'PubMed Central identifier' },
  { key: 'pmid', name: 'PMID', type: 'text', description: 'PubMed identifier' },
];

interface DataGridWorkspaceProps {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onRefreshWorkspace?: () => void;
}

export const DataGridWorkspace: React.FC<DataGridWorkspaceProps> = ({
  workspaceDirHandle,
  onRefreshWorkspace: _onRefreshWorkspace,
}) => {
  const [gridTitle, setGridTitle] = useState<string>(() => loadActiveGridState().title);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(gridTitle);

  const [columns, setColumns] = useState<GridColumn[]>(() => loadActiveGridState().columns);
  const [rows, setRows] = useState<GridRow[]>(() => loadActiveGridState().rows);

  const [paperSuggestions, setPaperSuggestions] = useState<Array<{ doi: string; title: string; authors?: string[] }>>([]);
  const [isCorpusMenuOpen, setIsCorpusMenuOpen] = useState(false);
  const corpusMenuRef = useRef<HTMLDivElement>(null);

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

  // Click outside to dismiss corpus fields dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (corpusMenuRef.current && !corpusMenuRef.current.contains(e.target as Node)) {
        setIsCorpusMenuOpen(false);
      }
    };
    if (isCorpusMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isCorpusMenuOpen]);

  useEffect(() => {
    if (workspaceDirHandle) {
      getWorkspacePaperSuggestions(workspaceDirHandle).then((res) => {
        setPaperSuggestions(res);
      });
    }
  }, [workspaceDirHandle]);

  const headerCsvInputRef = useRef<HTMLInputElement>(null);
  const headerSchemaInputRef = useRef<HTMLInputElement>(null);

  const handleSaveTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed) {
      setGridTitle(trimmed.endsWith('.csv') ? trimmed : `${trimmed}.csv`);
    } else {
      setTitleDraft(gridTitle);
    }
    setIsEditingTitle(false);
  };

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
    const escapeCsv = (str: any) => {
      const s = String(str ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const headerLine = columns.map((c) => escapeCsv(c.name)).join(',');
    const rowLines = rows.map((r) =>
      columns.map((c) => escapeCsv(r[c.id] ?? '')).join(',')
    );

    const csvContent = [headerLine, ...rowLines].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = gridTitle.endsWith('.csv') ? gridTitle : `${gridTitle}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

  const handleAddCorpusField = async (field: CorpusFieldOption) => {
    const exists = columns.some(
      (c) => c.id === field.key || c.name.toLowerCase() === field.name.toLowerCase()
    );
    if (exists) return;

    const colId = columns.some((c) => c.id === field.key)
      ? `${field.key}_${Date.now()}`
      : field.key;

    const newCol: GridColumn = {
      id: colId,
      name: field.name,
      type: field.type,
      isMetadata: true,
    };

    if (columns.length === 0) {
      setColumns([newCol]);
      setRows([{ id: `row_${Date.now()}`, [colId]: '' }]);
      return;
    }

    // Append non-destructively
    setColumns((prev) => [...prev, newCol]);

    // Initialize the new field on current rows
    const currentRows = rows.map((r) => ({
      ...r,
      [colId]: r[colId] ?? '',
    }));
    setRows(currentRows);

    // Detect existing DOI columns to auto-backfill
    const doiCols = columns.filter(
      (c) =>
        c.type === 'doi' ||
        c.id.toLowerCase().includes('doi') ||
        c.name.toLowerCase().includes('doi')
    );

    if (doiCols.length > 0) {
      const backfilledRows = await Promise.all(
        currentRows.map(async (r) => {
          let rawDoi = '';
          for (const dCol of doiCols) {
            const val = r[dCol.id];
            if (typeof val === 'string' && val.includes('/') && val.trim().length > 5) {
              rawDoi = val.trim();
              break;
            }
          }
          if (!rawDoi) return r;

          const meta = await resolveDoiMetadata(rawDoi, workspaceDirHandle);
          if (!meta) return r;

          let valToFill = '';
          switch (field.key) {
            case 'doi':
              valToFill = meta.doi || rawDoi;
              break;
            case 'title':
              valToFill = meta.title || '';
              break;
            case 'author':
              valToFill = meta.correspondingAuthor || (meta.authors?.[0] ?? '');
              break;
            case 'email':
              valToFill = meta.authorEmail || '';
              break;
            case 'institution':
              valToFill = meta.authorInstitution || '';
              break;
            case 'orcid':
              valToFill = meta.authorOrcid || '';
              break;
            case 'year':
              valToFill = meta.year ? String(meta.year) : '';
              break;
            case 'journal':
              valToFill = meta.journal || '';
              break;
            case 'license':
              valToFill = meta.license || '';
              break;
            case 'pmcid':
              valToFill = meta.pmcid || '';
              break;
            case 'pmid':
              valToFill = meta.pmid || '';
              break;
          }

          if (valToFill) {
            return { ...r, [colId]: valToFill };
          }
          return r;
        })
      );
      setRows(backfilledRows);
    }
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
        description: 'Split row (Option A)',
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

      {/* 36px Compact Utility Header Bar */}
      <header className="h-[36px] bg-[#181818] border-b border-[#2b2b2b] px-3 flex items-center justify-between flex-shrink-0 z-10">
        {/* Left: Title & Row/Col Count Pill */}
        <div className="flex items-center space-x-2">
          <FileSpreadsheet className="w-4 h-4 text-[#858585]" />
          
          {isEditingTitle ? (
            <div className="flex items-center space-x-1">
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveTitle();
                  if (e.key === 'Escape') {
                    setTitleDraft(gridTitle);
                    setIsEditingTitle(false);
                  }
                }}
                autoFocus
                className="bg-[#242424] text-xs text-white border border-[#444444] rounded px-1.5 py-0.5 outline-none focus:border-[#007acc]"
              />
              <button
                onClick={handleSaveTitle}
                className="p-1 text-[#858585] hover:text-white hover:bg-[#2b2b2b] rounded transition-colors"
                title="Save Title"
              >
                <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => {
                setTitleDraft(gridTitle);
                setIsEditingTitle(true);
              }}
              className="flex items-center space-x-1.5 cursor-pointer group hover:bg-[#252525] px-1.5 py-0.5 rounded transition-colors"
              title="Click to rename grid"
            >
              <span className="text-xs font-medium text-[#e0e0e0] group-hover:text-white">
                {gridTitle}
              </span>
              <Edit2 className="w-3 h-3 text-[#666666] opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          )}

          <div className="flex items-center text-[11px] text-[#858585] bg-[#222222] border border-[#2b2b2b] px-2 py-0.5 rounded-full ml-1 font-mono">
            <span>{rows.length} rows</span>
            <span className="mx-1 text-[#444444]">·</span>
            <span>{columns.length} cols</span>
          </div>
        </div>

        {/* Right: Minimal Actions */}
        <div className="flex items-center space-x-1">
          {/* History Controls (Undo / Redo) */}
          <GridHistoryControls className="mr-1" />
          <div className="h-4 w-[1px] bg-[#2b2b2b] mx-1" />

          <button
            onClick={() => headerCsvInputRef.current?.click()}
            title="Import existing data from a CSV file"
            className="flex items-center space-x-1 px-2 py-1 text-xs text-[#b0b0b0] hover:text-white hover:bg-[#2a2a2a] rounded transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#858585]" />
            <span>Import CSV</span>
          </button>

          <button
            onClick={() => headerSchemaInputRef.current?.click()}
            title="Import column schema only (no row data)"
            className="flex items-center space-x-1 px-2 py-1 text-xs text-[#b0b0b0] hover:text-white hover:bg-[#2a2a2a] rounded transition-colors cursor-pointer"
          >
            <FileCode className="w-3.5 h-3.5 text-[#858585]" />
            <span>Import Schema</span>
          </button>

          <button
            onClick={handleExportSchema}
            disabled={columns.length === 0}
            title={columns.length === 0 ? 'Add columns before exporting schema' : 'Export column schema definition (.json)'}
            className={`flex items-center space-x-1 px-2 py-1 text-xs rounded transition-colors cursor-pointer ${
              columns.length === 0
                ? 'text-[#555555] cursor-not-allowed'
                : 'text-[#b0b0b0] hover:text-white hover:bg-[#2a2a2a]'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-[#858585]" />
            <span>Export Schema</span>
          </button>

          <button
            onClick={handleExportCsv}
            disabled={columns.length === 0}
            title={columns.length === 0 ? 'Add columns before exporting CSV' : 'Export data to CSV file'}
            className={`flex items-center space-x-1 px-2 py-1 text-xs rounded transition-colors cursor-pointer ${
              columns.length === 0
                ? 'text-[#555555] cursor-not-allowed'
                : 'text-[#b0b0b0] hover:text-white hover:bg-[#2a2a2a]'
            }`}
          >
            <Download className="w-3.5 h-3.5 text-[#858585]" />
            <span>Export CSV</span>
          </button>

          <div className="h-4 w-[1px] bg-[#2b2b2b] mx-1" />

          {/* Corpus Fields Dropdown */}
          <div className="relative" ref={corpusMenuRef}>
            <button
              onClick={() => setIsCorpusMenuOpen(!isCorpusMenuOpen)}
              title="Add fields from paper metadata (PMC JSON, DOI, Author)"
              className={`flex items-center space-x-1 px-2 py-1 text-xs rounded transition-colors cursor-pointer ${
                isCorpusMenuOpen ? 'bg-[#2a2a2a] text-white' : 'text-[#b0b0b0] hover:text-white hover:bg-[#2a2a2a]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#4ec9b0]" />
              <span>Corpus Fields</span>
              <ChevronDown className="w-3 h-3 text-[#858585] ml-0.5" />
            </button>

            {isCorpusMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-72 bg-[#1e1e1e] border border-[#3c3c3c] rounded shadow-2xl py-1.5 z-50 animate-in fade-in duration-100">
                <div className="px-3 py-1.5 border-b border-[#2b2b2b] flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#cccccc] uppercase tracking-wider">
                    Corpus Metadata Fields
                  </span>
                  <span className="text-[10px] text-[#858585]">
                    {columns.filter((c) => AVAILABLE_CORPUS_FIELDS.some((f) => f.key === c.id || f.name.toLowerCase() === c.name.toLowerCase())).length} of {AVAILABLE_CORPUS_FIELDS.length} added
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto py-1">
                  {AVAILABLE_CORPUS_FIELDS.map((field) => {
                    const isAdded = columns.some(
                      (c) => c.id === field.key || c.name.toLowerCase() === field.name.toLowerCase()
                    );
                    return (
                      <div
                        key={field.key}
                        className="px-3 py-1.5 hover:bg-[#2a2d2e] flex items-center justify-between transition-colors group"
                      >
                        <div className="flex flex-col pr-2 min-w-0">
                          <span className="text-xs text-[#e0e0e0] font-medium truncate">
                            {field.name}
                          </span>
                          <span className="text-[10px] text-[#858585] truncate">
                            {field.description}
                          </span>
                        </div>
                        {isAdded ? (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#252526] text-[#6e7681] border border-[#3c3c3c] flex items-center space-x-1 flex-shrink-0">
                            <Check className="w-2.5 h-2.5 text-[#4ec9b0]" />
                            <span>Added</span>
                          </span>
                        ) : (
                          <button
                            onClick={() => handleAddCorpusField(field)}
                            className="text-[10px] px-2 py-0.5 rounded bg-[#007acc] text-white hover:bg-[#0062a3] flex items-center space-x-1 flex-shrink-0 cursor-pointer shadow-sm transition-colors"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Add</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={handleAddColumn}
            title="Add a custom column to the schema"
            className="flex items-center space-x-1 px-2 py-1 text-xs text-white bg-[#2d2d2d] hover:bg-[#383838] border border-[#3c3c3c] rounded transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#e0e0e0]" />
            <span>Column</span>
          </button>

          {columns.length > 0 && (
            <>
              <button
                onClick={handleAddRow}
                title="Add a new observation row"
                className="flex items-center space-x-1 px-2 py-1 text-xs text-white bg-[#007acc] hover:bg-[#0062a3] rounded transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Row</span>
              </button>

              <button
                onClick={handleDeleteGrid}
                title="Clear and delete active grid (resets to Launchpad)"
                className="flex items-center space-x-1 px-2 py-1 text-xs text-[#858585] hover:text-[#f48771] hover:bg-[#2a2a2a] rounded transition-colors cursor-pointer ml-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Grid</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Canvas Body */}
      <div className="flex-1 overflow-hidden relative">
        {columns.length === 0 ? (
          <DataGridLaunchpad
            onImportCsv={handleImportCsv}
            onImportSchema={handleImportSchema}
            onStartBlank={handleStartBlank}
            onPickCorpusFields={handlePickCorpusFields}
          />
        ) : (
          <DataGridTable
            columns={columns}
            rows={rows}
            paperSuggestions={paperSuggestions}
            onUpdateCell={handleUpdateCell}
            onAddRow={handleAddRow}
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
