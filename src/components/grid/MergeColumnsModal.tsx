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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-[#1e1e1e] border border-[#333333] rounded-lg shadow-2xl text-[#cccccc] font-sans overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2b2b2b] bg-[#252526]">
          <div className="flex items-center space-x-2">
            <Columns className="w-4 h-4 text-[#4ec9b0]" />
            <h3 className="text-sm font-semibold text-white">
              Merge Selected Columns
            </h3>
            <span className="text-xs bg-[#4ec9b0]/15 text-[#4ec9b0] px-1.5 py-0.5 rounded font-mono">
              {selectedCols.length} columns
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#888888] hover:text-white p-1 rounded hover:bg-[#333333] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-4 text-xs">
          {/* Selected Columns Order */}
          <div>
            <div className="block text-[11px] font-medium text-[#888888] mb-1.5 uppercase tracking-wider">
              Columns to Merge (in sequence)
            </div>
            <div className="flex flex-wrap items-center gap-1.5 p-2 bg-[#181818] border border-[#2b2b2b] rounded">
              {selectedCols.map((c, i) => (
                <React.Fragment key={c.id}>
                  <span className="px-2 py-0.5 bg-[#2a2a2a] text-[#ffffff] rounded border border-[#3c3c3c] font-medium">
                    {c.name}
                  </span>
                  {i < selectedCols.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-[#666666] flex-shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* New Column Name */}
          <div>
            <label
              htmlFor="merge-column-name"
              className="block text-[11px] font-medium text-[#888888] mb-1.5 uppercase tracking-wider"
            >
              New Column Name
            </label>
            <input
              id="merge-column-name"
              type="text"
              value={newColumnName}
              onChange={(e) => setNewColumnName(e.target.value)}
              placeholder="e.g. Combined Variables"
              className="w-full bg-[#181818] border border-[#3c3c3c] rounded px-3 py-1.5 text-xs text-white outline-none focus:border-[#4ec9b0]"
            />
          </div>

          {/* Delimiter Selection */}
          <div>
            <div className="block text-[11px] font-medium text-[#888888] mb-1.5 uppercase tracking-wider">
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
                      ? 'border-[#4ec9b0] bg-[#4ec9b0]/10 text-white'
                      : 'border-[#2b2b2b] bg-[#181818] text-[#aaaaaa] hover:bg-[#252526]'
                  }`}
                >
                  <span>{preset.label}</span>
                  {selectedPreset === preset.id && (
                    <Check className="w-3.5 h-3.5 text-[#4ec9b0]" />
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
                  className="w-full bg-[#181818] border border-[#3c3c3c] rounded px-2.5 py-1 text-xs text-white outline-none focus:border-[#4ec9b0]"
                />
              </div>
            )}
          </div>

          {/* Live Preview */}
          <div>
            <div className="block text-[11px] font-medium text-[#888888] mb-1.5 uppercase tracking-wider">
              Live Preview (First {previewRows.length} rows)
            </div>
            <div className="bg-[#181818] border border-[#2b2b2b] rounded p-2 space-y-1 font-mono text-[11px]">
              {previewRows.map((r) => (
                <div
                  key={r.index}
                  className="flex items-start space-x-2 truncate"
                >
                  <span className="text-[#666666] select-none w-4">
                    {r.index}.
                  </span>
                  <span className="text-[#4ec9b0] truncate">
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
                className="rounded border-[#3c3c3c] bg-[#181818] text-[#4ec9b0] focus:ring-0 focus:ring-offset-0 cursor-pointer"
              />
              <span className="text-[#bbbbbb] hover:text-white">
                Delete original source columns after merging
              </span>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#2b2b2b]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded text-xs text-[#aaaaaa] hover:text-white hover:bg-[#282828] border border-[#333333] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded text-xs font-medium bg-[#007acc] hover:bg-[#0062a3] text-white flex items-center space-x-1.5 shadow-sm transition-colors cursor-pointer"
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
