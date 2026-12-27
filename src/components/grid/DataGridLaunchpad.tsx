import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileCode,
  Plus,
  Layers,
  Upload,
  BookOpen,
  Cpu,
  BookmarkCheck,
} from 'lucide-react';
import type { GridColumn, GridRow } from '../../services/gridStateService';
import { DataGridTable } from './DataGridTable';
import {
  SCIENTIFIC_TEMPLATES,
  type ScientificTemplate,
} from './scientificTemplates';

const DEFAULT_DRAFT_COLUMNS: GridColumn[] = [
  { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
  { id: 'col_2', name: 'Column 2', type: 'text' },
  { id: 'col_3', name: 'Column 3', type: 'text' },
];

const DEFAULT_DRAFT_ROWS: GridRow[] = [
  { id: 'row_1', doi: '', col_2: '', col_3: '' },
  { id: 'row_2', doi: '', col_2: '', col_3: '' },
];

interface DataGridLaunchpadProps {
  onImportCsv: (file: File) => void;
  onImportSchema: (file: File) => void;
  onStartBlank: () => void;
  onPickCorpusFields: () => void;
  onSelectTemplate?: (template: ScientificTemplate) => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onSaveDraftSchema?: (
    columns: GridColumn[],
    rows: GridRow[],
  ) => boolean | undefined;
}

export const DataGridLaunchpad: React.FC<DataGridLaunchpadProps> = ({
  onImportCsv,
  onImportSchema,
  onStartBlank,
  onPickCorpusFields,
  onSelectTemplate,
  onDirtyChange,
  onSaveDraftSchema,
}) => {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const schemaInputRef = useRef<HTMLInputElement>(null);
  const [draftColumns, setDraftColumns] = useState<GridColumn[]>(
    DEFAULT_DRAFT_COLUMNS,
  );
  const [draftRows, setDraftRows] = useState<GridRow[]>(DEFAULT_DRAFT_ROWS);
  const [isDirty, setIsDirty] = useState(false);

  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;

  const updateDirty = useCallback((next: boolean) => {
    setIsDirty((prev) => {
      if (prev !== next) {
        onDirtyChangeRef.current?.(next);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isDirty || !onSaveDraftSchema) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const saved = onSaveDraftSchema(draftColumns, draftRows);
        if (saved !== false) {
          updateDirty(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDirty, draftColumns, draftRows, onSaveDraftSchema, updateDirty]);

  const confirmDiscardIfDirty = () => {
    if (!isDirty) return true;
    return window.confirm('Discard unsaved schema changes?');
  };

  const handleUpdateCell = (rowId: string, colId: string, value: string) => {
    setDraftRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, [colId]: value } : row)),
    );
    updateDirty(true);
  };

  const handleAddDraftRow = () => {
    const newRow: GridRow = { id: `row_${Date.now()}` };
    for (const col of draftColumns) {
      newRow[col.id] = '';
    }
    setDraftRows((prev) => [...prev, newRow]);
    updateDirty(true);
  };

  const handleDeleteDraftRow = (rowId: string) => {
    setDraftRows((prev) => prev.filter((row) => row.id !== rowId));
    updateDirty(true);
  };

  const handleAddDraftColumn = () => {
    const nextIndex = draftColumns.length + 1;
    const newCol: GridColumn = {
      id: `col_${Date.now()}_${nextIndex}`,
      name: `Column ${nextIndex}`,
      type: 'text',
    };
    setDraftColumns((prev) => [...prev, newCol]);
    setDraftRows((prev) => prev.map((row) => ({ ...row, [newCol.id]: '' })));
    updateDirty(true);
  };

  const handleDeleteDraftColumn = (colId: string) => {
    setDraftColumns((prev) => prev.filter((col) => col.id !== colId));
    setDraftRows((prev) =>
      prev.map((row) => {
        const next = { ...row };
        delete next[colId];
        return next;
      }),
    );
    updateDirty(true);
  };

  const handleRenameDraftColumn = (colId: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    setDraftColumns((prev) =>
      prev.map((col) => {
        if (col.id !== colId || col.name === trimmed) return col;
        updateDirty(true);
        return { ...col, name: trimmed };
      }),
    );
  };

  const handleMoveDraftColumn = (colId: string, delta: -1 | 1) => {
    setDraftColumns((prev) => {
      const idx = prev.findIndex((col) => col.id === colId);
      const target = idx + delta;
      if (idx === -1 || target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return next;
    });
    updateDirty(true);
  };

  const handleReorderDraftColumns = (fromIndex: number, toIndex: number) => {
    setDraftColumns((prev) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
    updateDirty(true);
  };

  const handleCsvChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && confirmDiscardIfDirty()) {
      updateDirty(false);
      onImportCsv(file);
    }
    e.target.value = '';
  };

  const handleSchemaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && confirmDiscardIfDirty()) {
      updateDirty(false);
      onImportSchema(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (!confirmDiscardIfDirty()) return;

    if (file.name.toLowerCase().endsWith('.csv')) {
      updateDirty(false);
      onImportCsv(file);
    } else if (file.name.toLowerCase().endsWith('.json')) {
      updateDirty(false);
      onImportSchema(file);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      className="h-full w-full flex flex-col bg-[var(--vs-bg-editor)] select-none overflow-y-auto"
    >
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={handleCsvChange}
      />
      <input
        ref={schemaInputRef}
        type="file"
        accept=".json,.csv"
        className="hidden"
        onChange={handleSchemaChange}
      />

      {/* Full-panel built-in DataGridTable initialized with empty 2-row × 3-col schema */}
      <div className="w-full">
        <DataGridTable
          columns={draftColumns}
          rows={draftRows}
          onUpdateCell={handleUpdateCell}
          onAddRow={handleAddDraftRow}
          onDeleteRow={handleDeleteDraftRow}
          onAddColumn={handleAddDraftColumn}
          onDeleteColumn={handleDeleteDraftColumn}
          onRenameColumn={handleRenameDraftColumn}
          onMoveColumnLeft={(colId) => handleMoveDraftColumn(colId, -1)}
          onMoveColumnRight={(colId) => handleMoveDraftColumn(colId, 1)}
          onReorderColumns={handleReorderDraftColumns}
        />
      </div>

      {/* Heading + VS Code–style single-line clickable links below the grid */}
      <div className="max-w-2xl w-full flex flex-col gap-5 px-8 py-6">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-medium text-[var(--vs-fg-primary)]">
            Data Grid
          </h2>
          {isDirty && (
            <span className="text-[11px] text-[var(--vs-fg-warning)] font-mono">
              Unsaved schema · Ctrl+S to save
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-left">
          <div className="flex flex-col gap-1">
            <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--vs-fg-muted)] mb-1">
              Start
            </div>
            <button
              type="button"
              onClick={() => {
                if (!confirmDiscardIfDirty()) return;
                updateDirty(false);
                onStartBlank();
              }}
              className="flex items-center gap-2 py-1 text-xs text-[var(--vs-fg-info)] hover:opacity-80 hover:underline cursor-pointer text-left w-fit"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>New Blank Grid</span>
            </button>
            <button
              type="button"
              onClick={() => csvInputRef.current?.click()}
              className="flex items-center gap-2 py-1 text-xs text-[var(--vs-fg-info)] hover:opacity-80 hover:underline cursor-pointer text-left w-fit"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>Import CSV…</span>
            </button>
            <button
              type="button"
              onClick={() => schemaInputRef.current?.click()}
              className="flex items-center gap-2 py-1 text-xs text-[var(--vs-fg-info)] hover:opacity-80 hover:underline cursor-pointer text-left w-fit"
            >
              <FileCode className="w-3.5 h-3.5 shrink-0" />
              <span>Import Schema…</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirmDiscardIfDirty()) return;
                updateDirty(false);
                onPickCorpusFields();
              }}
              className="flex items-center gap-2 py-1 text-xs text-[var(--vs-fg-info)] hover:opacity-80 hover:underline cursor-pointer text-left w-fit"
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Corpus Fields…</span>
            </button>
          </div>

          {onSelectTemplate && (
            <div className="flex flex-col gap-1">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--vs-fg-muted)] mb-1">
                Templates
              </div>
              {SCIENTIFIC_TEMPLATES.map((tmpl) => (
                <button
                  type="button"
                  key={tmpl.id}
                  onClick={() => {
                    if (!confirmDiscardIfDirty()) return;
                    updateDirty(false);
                    onSelectTemplate(tmpl);
                  }}
                  className="flex items-center gap-2 py-1 text-xs text-[var(--vs-fg-info)] hover:opacity-80 hover:underline cursor-pointer text-left w-fit"
                >
                  {tmpl.id === 'pico_review' && (
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {tmpl.id === 'benchmark_eval' && (
                    <Cpu className="w-3.5 h-3.5 shrink-0" />
                  )}
                  {tmpl.id === 'corpus_meta' && (
                    <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{tmpl.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="text-[11px] text-[var(--vs-fg-muted)] font-mono">
          Drop a .csv or .json file here
        </div>
      </div>
    </div>
  );
};
