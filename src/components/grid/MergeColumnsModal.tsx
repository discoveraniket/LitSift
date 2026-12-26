import React, { useState, useEffect, useMemo } from 'react';
import { Columns, X, Check, ArrowRight } from 'lucide-react';
import type { GridColumn, GridRow } from '../../services/gridStateService';
import {
  type MergeColumnsOptions,
  previewMergedRow,
} from '../../utils/gridOperations';

interface MergeColumnsModalProps {
  isOpen: boolean;
  selectedColumnIds: string[];
  columns: GridColumn[];
  rows: GridRow[];
  onClose: () => void;
  onConfirm: (options: MergeColumnsOptions) => void;
}

type DelimiterPreset =
  | 'bullet'
  | 'pipe'
  | 'comma'
  | 'space'
  | 'hyphen'
  | 'custom';

const DELIMITER_PRESETS: {
  id: DelimiterPreset;
  label: string;
  value: string;
}[] = [
  { id: 'bullet', label: 'Bullet (" • ")', value: ' • ' },
  { id: 'pipe', label: 'Pipe (" | ")', value: ' | ' },
  { id: 'comma', label: 'Comma (", ")', value: ', ' },
  { id: 'space', label: 'Space (" ")', value: ' ' },
  { id: 'hyphen', label: 'Hyphen (" - ")', value: ' - ' },
  { id: 'custom', label: 'Custom...', value: '' },
];

export const MergeColumnsModal: React.FC<MergeColumnsModalProps> = ({
  isOpen,
  selectedColumnIds,
  columns,
  rows,
  onClose,
  onConfirm,
}) => {
  const selectedCols = useMemo(() => {
    const colMap = new Map(columns.map((c) => [c.id, c]));
    return selectedColumnIds
      .map((id) => colMap.get(id))
      .filter((c): c is GridColumn => Boolean(c));
  }, [selectedColumnIds, columns]);

  const defaultTitle = useMemo(() => {
    return selectedCols.map((c) => c.name).join(' & ');
  }, [selectedCols]);

  const [newColumnName, setNewColumnName] = useState('');
  const [selectedPreset, setSelectedPreset] =
    useState<DelimiterPreset>('bullet');
  const [customDelimiter, setCustomDelimiter] = useState(' • ');
  const [deleteSourceColumns, setDeleteSourceColumns] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setNewColumnName(defaultTitle || 'Merged Column');
      setSelectedPreset('bullet');
      setDeleteSourceColumns(false);
    }
  }, [isOpen, defaultTitle]);

  const effectiveDelimiter = useMemo(() => {
    if (selectedPreset === 'custom') return customDelimiter;
    const found = DELIMITER_PRESETS.find((p) => p.id === selectedPreset);
    return found ? found.value : ', ';
  }, [selectedPreset, customDelimiter]);

  const previewRows = useMemo(() => {
    return rows.slice(0, 3).map((r, idx) => ({
      index: idx + 1,
      mergedText:
        previewMergedRow(r, selectedColumnIds, effectiveDelimiter) || '(empty)',
    }));
  }, [rows, selectedColumnIds, effectiveDelimiter]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = newColumnName.trim() || 'Merged Column';
    onConfirm({
      columnIds: selectedColumnIds,
      newColumnName: finalName,
      delimiter: effectiveDelimiter,
      deleteSourceColumns,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--vs-bg-backdrop)]/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded-lg shadow-2xl text-[var(--vs-fg-primary)] font-sans overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vs-border-subtle)] bg-[var(--vs-bg-menu)]">
          <div className="flex items-center space-x-2">
            <Columns className="w-4 h-4 text-[var(--vs-fg-success)]" />
            <h3 className="text-sm font-semibold text-[var(--vs-fg-active)]">
              Merge Selected Columns
            </h3>
            <span className="text-xs bg-[var(--vs-fg-success)]/15 text-[var(--vs-fg-success)] px-1.5 py-0.5 rounded font-mono">
              {selectedCols.length} columns
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] p-1 rounded hover:bg-[var(--vs-bg-surface)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 text-xs">
          {/* Selected Columns Order */}
          <div>
            <div className="block text-[11px] font-medium text-[var(--vs-fg-muted)] mb-1.5 uppercase tracking-wider">
              Columns to Merge (in sequence)
            </div>
            <div className="flex flex-wrap items-center gap-1.5 p-2 bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded">
              {selectedCols.map((c, i) => (
                <React.Fragment key={c.id}>
                  <span className="px-2 py-0.5 bg-[var(--vs-bg-surface)] text-[var(--vs-fg-active)] rounded border border-[var(--vs-border-separator)] font-medium">
                    {c.name}
                  </span>
                  {i < selectedCols.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-[var(--vs-fg-muted)] flex-shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* New Column Name */}
          <div>
            <label
              htmlFor="merge-column-name"
              className="block text-[11px] font-medium text-[var(--vs-fg-muted)] mb-1.5 uppercase tracking-wider"
            >
              New Column Name
            </label>
            <input
              id="merge-column-name"
              type="text"
              value={newColumnName}
              onChange={(e) => setNewColumnName(e.target.value)}
              placeholder="e.g. Combined Variables"
              className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded px-3 py-1.5 text-xs text-[var(--vs-fg-active)] outline-none focus:border-[var(--vs-fg-success)]"
            />
          </div>

          {/* Delimiter Selection */}
          <div>
            <div className="block text-[11px] font-medium text-[var(--vs-fg-muted)] mb-1.5 uppercase tracking-wider">
              Delimiter / Separator
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DELIMITER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setSelectedPreset(preset.id)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded border text-left cursor-pointer transition-colors ${
                    selectedPreset === preset.id
                      ? 'border-[var(--vs-fg-success)] bg-[var(--vs-fg-success)]/10 text-[var(--vs-fg-active)]'
                      : 'border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)] text-[var(--vs-fg-muted)] hover:bg-[var(--vs-bg-hover)]'
                  }`}
                >
                  <span>{preset.label}</span>
                  {selectedPreset === preset.id && (
                    <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
                  )}
                </button>
              ))}
            </div>

            {selectedPreset === 'custom' && (
              <div className="mt-2">
                <input
                  id="merge-custom-delimiter"
                  type="text"
                  value={customDelimiter}
                  onChange={(e) => setCustomDelimiter(e.target.value)}
                  placeholder="Type custom delimiter (e.g. ' - ' or ' / ')"
                  className="w-full bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded px-2.5 py-1 text-xs text-[var(--vs-fg-active)] outline-none focus:border-[var(--vs-fg-success)]"
                />
              </div>
            )}
          </div>

          {/* Live Preview */}
          <div>
            <div className="block text-[11px] font-medium text-[var(--vs-fg-muted)] mb-1.5 uppercase tracking-wider">
              Live Preview (First {previewRows.length} rows)
            </div>
            <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded p-2 space-y-1 font-mono text-[11px]">
              {previewRows.map((r) => (
                <div
                  key={r.index}
                  className="flex items-start space-x-2 truncate"
                >
                  <span className="text-[var(--vs-fg-muted)] select-none w-4">
                    {r.index}.
                  </span>
                  <span className="text-[var(--vs-fg-success)] truncate">
                    {r.mergedText}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Delete Source Columns Checkbox */}
          <div className="pt-1">
            <label className="flex items-center space-x-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteSourceColumns}
                onChange={(e) => setDeleteSourceColumns(e.target.checked)}
                className="rounded border-[var(--vs-border-separator)] bg-[var(--vs-bg-surface)] text-[var(--vs-fg-success)] focus:ring-0 focus:ring-offset-0 cursor-pointer"
              />
              <span className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)]">
                Delete original source columns after merging
              </span>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[var(--vs-border-subtle)]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded text-xs text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded text-xs font-medium bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] text-[var(--vs-fg-on-accent)] flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer"
            >
              <Columns className="w-3.5 h-3.5" />
              <span>Merge Columns</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
