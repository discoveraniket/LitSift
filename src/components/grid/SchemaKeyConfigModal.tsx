import type React from 'react';
import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { KeyRound, RotateCcw, Check, X } from 'lucide-react';
import {
  loadActiveGridState,
  saveActiveGridState,
  subscribeToGridState,
  type ActiveGridState,
  type ExtractionGranularityMode,
} from '../../services/gridStateService';
import {
  resolveSchemaContract,
  describeContract,
} from '../../services/schemaContractService';

interface SchemaKeyConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SchemaKeyConfigModal: React.FC<SchemaKeyConfigModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [gridState, setGridState] = useState<ActiveGridState>(() =>
    loadActiveGridState(),
  );

  useEffect(() => {
    setGridState(loadActiveGridState());
    return subscribeToGridState(setGridState);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const dataColumns = gridState.columns.filter((c) => !c.isMetadata);
  const contract = resolveSchemaContract(gridState);
  const activeKeyNameSet = new Set(contract.rowKey);
  const selectedIds = new Set(
    gridState.rowKeyColumnIds && gridState.rowKeyColumnIds.length > 0
      ? gridState.rowKeyColumnIds.filter((id) =>
          dataColumns.some((c) => c.id === id),
        )
      : dataColumns
          .filter((c) => activeKeyNameSet.has(c.name))
          .map((c) => c.id),
  );

  const toggleKeyColumn = (colId: string) => {
    const next = new Set(selectedIds);
    if (next.has(colId)) {
      if (next.size <= 1) return;
      next.delete(colId);
    } else {
      next.add(colId);
    }
    const orderedIds = dataColumns
      .filter((c) => next.has(c.id))
      .map((c) => c.id);
    saveActiveGridState(
      { ...gridState, rowKeyColumnIds: orderedIds },
      { description: 'Update Schema Row Key columns', source: 'user' },
    );
  };

  const setGranularity = (mode: ExtractionGranularityMode) => {
    saveActiveGridState(
      { ...gridState, rowGranularity: mode },
      { description: `Set Row Granularity (${mode})`, source: 'user' },
    );
  };

  const resetToAuto = () => {
    saveActiveGridState(
      {
        ...gridState,
        rowKeyColumnIds: undefined,
        rowGranularity: 'per_combination',
      },
      { description: 'Reset Schema Row Key to Auto-Infer', source: 'user' },
    );
  };

  const currentGranularity: ExtractionGranularityMode =
    gridState.rowGranularity || 'per_combination';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--vs-bg-backdrop)]/60 backdrop-blur-[1px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg bg-[var(--vs-bg-editor)] border border-[var(--vs-border-separator)] shadow-2xl p-4 text-xs font-sans text-[var(--vs-fg-primary)] space-y-3.5 select-none">
        <div className="flex items-center justify-between border-b border-[var(--vs-border-subtle)] pb-2.5">
          <div className="flex items-center space-x-2">
            <KeyRound className="w-4 h-4 text-[var(--vs-fg-success)]" />
            <span className="font-semibold text-sm text-[var(--vs-fg-active)]">
              Schema Row Key &amp; Granularity
            </span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                contract.isUserConfigured
                  ? 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-info)]'
                  : 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-muted)]'
              }`}
            >
              {contract.isUserConfigured ? 'Custom' : 'Auto'}
            </span>
          </div>
          <div className="flex items-center space-x-2">
            {contract.isUserConfigured && (
              <button
                type="button"
                onClick={resetToAuto}
                title="Revert to automatic column inference"
                className="inline-flex items-center space-x-1 text-[11px] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] cursor-pointer px-1.5 py-0.5 rounded hover:bg-[var(--vs-bg-hover)]"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Auto</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)] cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="text-[11px] text-[var(--vs-fg-muted)] bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)] rounded px-2.5 py-2 leading-relaxed">
          <span className="text-[var(--vs-fg-muted)] font-mono mr-1.5">
            Active rule:
          </span>
          <span className="text-[var(--vs-fg-primary)]">
            {describeContract(contract)}
          </span>
        </div>

        {dataColumns.length === 0 ? (
          <p className="text-[11px] text-[var(--vs-fg-muted)] py-2">
            No non-metadata columns defined in the active grid yet.
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <div className="text-[10px] uppercase tracking-wider text-[var(--vs-fg-muted)] font-mono">
                Key Columns (select 1 or more)
              </div>
              <div className="max-h-52 overflow-y-auto thin-scrollbar space-y-1 pr-1">
                {dataColumns.map((col) => {
                  const checked = selectedIds.has(col.id);
                  const isOnlyOne = checked && selectedIds.size <= 1;
                  return (
                    <button
                      key={col.id}
                      type="button"
                      disabled={isOnlyOne}
                      onClick={() => toggleKeyColumn(col.id)}
                      className={`w-full text-left px-2.5 py-1.5 rounded flex items-center justify-between transition-colors ${
                        checked
                          ? 'bg-[var(--vs-bg-surface)] text-[var(--vs-fg-active)]'
                          : 'hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)]'
                      } ${isOnlyOne ? 'cursor-default opacity-85' : 'cursor-pointer'}`}
                    >
                      <span className="truncate pr-2">{col.name}</span>
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-[var(--vs-fg-info)]/20 border-[var(--vs-fg-info)] text-[var(--vs-fg-info)]'
                            : 'border-[var(--vs-border-separator)] bg-transparent'
                        }`}
                      >
                        {checked && <Check className="w-2.5 h-2.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--vs-border-subtle)]">
              <div className="text-[10px] uppercase tracking-wider text-[var(--vs-fg-muted)] font-mono">
                Row Granularity
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setGranularity('per_combination')}
                  className={`px-2.5 py-2 rounded text-left border transition-colors cursor-pointer ${
                    currentGranularity === 'per_combination'
                      ? 'bg-[var(--vs-bg-surface)] border-[var(--vs-fg-info)]/60 text-[var(--vs-fg-active)]'
                      : 'bg-[var(--vs-bg-surface)] border-[var(--vs-border-subtle)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                  }`}
                >
                  <div className="font-medium text-[11px]">Per Key Combo</div>
                  <div className="text-[10px] opacity-75">
                    Separate row per unique key
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setGranularity('one_per_primary')}
                  className={`px-2.5 py-2 rounded text-left border transition-colors cursor-pointer ${
                    currentGranularity === 'one_per_primary'
                      ? 'bg-[var(--vs-bg-surface)] border-[var(--vs-fg-info)]/60 text-[var(--vs-fg-active)]'
                      : 'bg-[var(--vs-bg-surface)] border-[var(--vs-border-subtle)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)]'
                  }`}
                >
                  <div className="font-medium text-[11px]">
                    Consolidate Primary
                  </div>
                  <div className="text-[10px] opacity-75">
                    Combine into 1 row per entity
                  </div>
                </button>
              </div>
            </div>
          </>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-primary)] text-xs cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
