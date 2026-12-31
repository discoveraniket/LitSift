import type React from 'react';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Compass } from 'lucide-react';
import {
  type ProvenanceAnchor,
  provenanceService,
} from '../../services/provenanceService';
import type { ActiveCellInfo } from './GridSelectionToolbar';
import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface GridCellProps {
  initialValue: string;
  rowId: string;
  colId: string;
  colName?: string;
  isDoi: boolean;
  isExpanded?: boolean;
  onFocusCell?: (colId: string) => void;
  onSelectCell?: (cellInfo: ActiveCellInfo) => void;
  paperSuggestions?: Array<{ doi: string; title: string; authors?: string[] }>;
  diff?: { oldValue?: string; newValue: string };
  provenance?: ProvenanceAnchor;
  onUpdateCell: (rowId: string, colId: string, value: string) => void;
}

/**
 * Parses bullet-separated or multiline cell values into distinct items.
 * Handles \n separated lines, space-bullet separated (" • "), or multiple bullets ("• ").
 */
export function parseCellBulletItems(val: string): string[] | null {
  if (!val || typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

  // Case 1: Contains newlines (e.g. from row merge "• Item 1\n• Item 2")
  if (trimmed.includes('\n')) {
    const lines = trimmed
      .split('\n')
      .map((l) => l.replace(/^[•\s*-]+/, '').trim())
      .filter((l) => l.length > 0);
    return lines.length > 0 ? lines : null;
  }

  // Case 2: Space-bullet separated (e.g. from column merge "Item 1 • Item 2")
  if (trimmed.includes(' • ')) {
    const parts = trimmed
      .split(' • ')
      .map((p) => p.replace(/^[•\s*-]+/, '').trim())
      .filter((p) => p.length > 0);
    return parts.length > 1 ? parts : null;
  }

  // Case 3: Multiple bullets on single line (e.g. "• Item 1 • Item 2")
  if (trimmed.startsWith('•') && trimmed.slice(1).includes('•')) {
    const parts = trimmed
      .split('•')
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    return parts.length > 1 ? parts : null;
  }

  return null;
}

export const GridCell: React.FC<GridCellProps> = ({
  initialValue,
  rowId,
  colId,
  colName,
  isDoi,
  isExpanded,
  onFocusCell,
  onSelectCell,
  paperSuggestions,
  diff,
  provenance,
  onUpdateCell,
}) => {
  const [value, setValue] = useState(initialValue);
  const [isFocused, setIsFocused] = useState(false);
  const [forceMultiline, setForceMultiline] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingCursorPosRef = useRef<number | null>(null);
  const isTransitioningToTextareaRef = useRef(false);

  // Synchronize external value changes when not actively typing
  useEffect(() => {
    if (!isFocused) {
      setValue(initialValue);
    }
  }, [initialValue, isFocused]);

  const notifyActiveCell = useCallback(
    (currentVal: string) => {
      onSelectCell?.({
        rowId,
        colId,
        colName: colName || colId,
        value: currentVal,
        provenance,
      });
    },
    [colId, colName, onSelectCell, provenance, rowId],
  );

  const commitValue = useCallback(
    (valToCommit: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      if (valToCommit !== initialValue) {
        onUpdateCell(rowId, colId, valToCommit);
      }
    },
    [initialValue, onUpdateCell, rowId, colId],
  );

  const bulletItems = useMemo(() => parseCellBulletItems(value), [value]);
  const useMultilineEditor = Boolean(bulletItems) || forceMultiline;

  // Focus textarea and restore caret position when transitioning from single-line input
  useEffect(() => {
    if (
      isFocused &&
      useMultilineEditor &&
      isTransitioningToTextareaRef.current
    ) {
      const textarea = textareaRef.current;
      if (textarea) {
        textarea.focus();
        const pos = pendingCursorPosRef.current;
        if (pos !== null) {
          textarea.setSelectionRange(pos, pos);
        }
      }
      pendingCursorPosRef.current = null;
      isTransitioningToTextareaRef.current = false;
    }
  }, [isFocused, useMultilineEditor]);

  const scheduleValueUpdate = useCallback(
    (nextVal: string) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        onUpdateCell(rowId, colId, nextVal);
      }, 400);
    },
    [onUpdateCell, rowId, colId],
  );

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const nextVal = e.target.value;
    setValue(nextVal);
    notifyActiveCell(nextVal);
    scheduleValueUpdate(nextVal);
  };

  const handleBlur = (e: React.FocusEvent) => {
    if (isTransitioningToTextareaRef.current) {
      return;
    }
    // If focus moves to another element inside this cell (e.g. DOI autocomplete), do not blur
    if (
      e.currentTarget &&
      e.relatedTarget &&
      e.currentTarget.contains(e.relatedTarget as Node)
    ) {
      return;
    }
    setIsFocused(false);
    setForceMultiline(false);
    commitValue(value);
  };

  const handleFocus = () => {
    setIsFocused(true);
    onFocusCell?.(colId);
    notifyActiveCell(value);
  };

  const insertIntoMultilineEditor = (
    input: HTMLInputElement,
    insertedText: string,
  ) => {
    const start = input.selectionStart ?? value.length;
    const end = input.selectionEnd ?? value.length;
    const nextVal = value.slice(0, start) + insertedText + value.slice(end);
    pendingCursorPosRef.current = start + insertedText.length;
    isTransitioningToTextareaRef.current = true;
    setForceMultiline(true);
    setValue(nextVal);
    notifyActiveCell(nextVal);
    scheduleValueUpdate(nextVal);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      insertIntoMultilineEditor(e.currentTarget, '\n');
      return;
    }
    if (e.key === 'Enter') {
      commitValue(value);
      inputRef.current?.blur();
    }
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (pasted && (pasted.includes('\n') || pasted.includes('\r'))) {
      e.preventDefault();
      const normalized = pasted.replace(/\r\n?/g, '\n');
      insertIntoMultilineEditor(e.currentTarget, normalized);
    }
  };

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commitValue(value);
      textareaRef.current?.blur();
    }
  };

  const handleContainerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.altKey && provenance) {
      e.preventDefault();
      provenanceService.dispatchNavigateToProvenance(provenance);
      return;
    }
    onFocusCell?.(colId);
    notifyActiveCell(value);
    if (!isFocused) {
      setIsFocused(true);
      if (bulletItems) {
        setTimeout(() => textareaRef.current?.focus(), 10);
      } else {
        inputRef.current?.focus();
      }
    }
  };

  const filteredSuggestions =
    isDoi && paperSuggestions
      ? paperSuggestions.filter((p) =>
          value
            ? p.doi.toLowerCase().includes(value.toLowerCase()) ||
              p.title.toLowerCase().includes(value.toLowerCase())
            : true,
        )
      : [];

  return (
    <div
      onClick={handleContainerClick}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleContainerClick(
            e as unknown as React.MouseEvent<HTMLDivElement>,
          );
        }
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        onFocusCell?.(colId);
        notifyActiveCell(value);
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className={`relative w-full h-full min-h-[28px] select-text transition-colors flex items-stretch ${
        diff && !isFocused
          ? 'border-l-2 border-l-[var(--vs-fg-success)]/80 bg-[var(--vs-fg-success)]/[0.05]'
          : ''
      }`}
    >
      {/* Minimalist Hover Tooltip showing only Previous value */}
      {isHovered && !isFocused && diff && (
        <div className="absolute left-1 bottom-[calc(100%+4px)] z-50 pointer-events-none whitespace-nowrap bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] text-[var(--vs-fg-muted)] px-2 py-0.5 text-[11px] rounded shadow-xl flex items-center space-x-1.5 animate-in fade-in duration-100 select-none">
          <span>Previous:</span>
          <span className="text-[var(--vs-fg-success)] font-mono font-medium max-w-[200px] overflow-hidden whitespace-nowrap">
            {diff.oldValue ? `"${diff.oldValue}"` : '(empty)'}
          </span>
        </div>
      )}

      {/* Tiny subtle corner dot when modified */}
      {diff && !isFocused && (
        <span
          className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[var(--vs-fg-success)]/80 pointer-events-none"
          title={`Previous: ${diff.oldValue || '(empty)'}`}
        />
      )}

      {/* Subtle Document Provenance Affordance Icon - ONLY on mouse hover */}
      {provenance && isHovered && !isFocused && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            provenanceService.dispatchNavigateToProvenance(provenance);
          }}
          className="absolute right-1 bottom-1 p-0.5 rounded text-[var(--vs-fg-success)] bg-[var(--vs-bg-surface)]/90 border border-[var(--vs-fg-success)]/40 shadow-md hover:bg-[var(--vs-fg-success)]/25 hover:border-[var(--vs-fg-success)] transition-all z-20 cursor-pointer animate-in fade-in duration-100"
          title="Jump to verbatim evidence quote"
        >
          <Compass className="w-3 h-3" />
        </button>
      )}

      {/* 1. Multiline / Bullet-separated view mode (renders clean, distinct bullet items) */}
      {bulletItems && !isFocused && (
        <div
          onMouseDown={(e) => {
            e.stopPropagation();
            onFocusCell?.(colId);
            notifyActiveCell(value);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onFocusCell?.(colId);
            notifyActiveCell(value);
            setIsFocused(true);
            setTimeout(() => textareaRef.current?.focus(), 10);
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsFocused(true);
              setTimeout(() => textareaRef.current?.focus(), 10);
            }
          }}
          className="w-full min-h-[28px] px-1.5 py-1 flex flex-col justify-center cursor-text select-text space-y-0.5 hover:bg-[var(--vs-bg-surface)]/40 transition-colors overflow-hidden"
          title={value}
        >
          {bulletItems.map((item, idx) => (
            <div
              key={`${item}-${bulletItems.slice(0, idx).join('\n')}`}
              className="flex items-start space-x-1.5 text-xs text-[var(--vs-fg-primary)] leading-snug overflow-hidden whitespace-nowrap"
            >
              <span className="text-[var(--vs-fg-success)] select-none font-bold text-[11px] leading-tight mt-[1px] shrink-0">
                •
              </span>
              <span className="leading-tight overflow-hidden whitespace-nowrap">
                {item}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 2. Multiline / Bullet-separated edit mode (uses auto-fitting textarea) */}
      {useMultilineEditor && isFocused && (
        <div
          className="relative w-full h-full p-1"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <textarea
            ref={textareaRef}
            value={value}
            rows={Math.max(2, Math.min(value.split('\n').length, 6))}
            onFocus={handleFocus}
            onMouseDown={(e) => {
              e.stopPropagation();
              onFocusCell?.(colId);
              notifyActiveCell(value);
            }}
            onClick={(e) => {
              e.stopPropagation();
              onFocusCell?.(colId);
              notifyActiveCell(value);
            }}
            onBlur={handleBlur}
            onChange={handleChange}
            onKeyDown={handleTextareaKeyDown}
            className="w-full bg-[var(--vs-bg-surface)] px-1.5 py-1 text-xs text-[var(--vs-fg-primary)] outline-none ring-1 ring-[var(--vs-accent)] rounded-sm resize-none leading-snug font-sans"
          />
        </div>
      )}

      {/* 3. Standard single-line / expanded cell (view & edit) */}
      {!bulletItems && !(useMultilineEditor && isFocused) && (
        <div
          className={`relative w-full h-full flex items-center ${isExpanded ? 'min-h-[34px]' : 'min-h-[28px]'} select-text transition-all overflow-hidden`}
          onMouseDown={(e) => {
            e.stopPropagation();
            onFocusCell?.(colId);
            notifyActiveCell(value);
          }}
          onClick={(e) => {
            e.stopPropagation();
            onFocusCell?.(colId);
            notifyActiveCell(value);
            inputRef.current?.focus();
          }}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) {
              e.stopPropagation();
              return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.focus();
            }
          }}
        >
          <input
            ref={inputRef}
            type="text"
            value={value}
            onClick={(e) => {
              e.stopPropagation();
              onFocusCell?.(colId);
              notifyActiveCell(value);
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
              onFocusCell?.(colId);
              notifyActiveCell(value);
            }}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={handleChange}
            onKeyDown={handleInputKeyDown}
            onPaste={handleInputPaste}
            placeholder={
              isDoi && paperSuggestions && paperSuggestions.length > 0
                ? 'Enter DOI or pick...'
                : ''
            }
            className={`w-full h-full min-h-[28px] bg-transparent px-1.5 ${provenance && isHovered ? 'pr-6' : ''} text-xs text-[var(--vs-fg-primary)] outline-none focus:bg-[var(--vs-bg-surface)] focus:ring-1 focus:ring-[var(--vs-accent)] select-text overflow-hidden whitespace-nowrap`}
            title={value}
          />

          {/* Autocomplete suggestion popover for DOI columns */}
          <FloatingSurface
            isOpen={isFocused && isDoi && filteredSuggestions.length > 0}
            anchorRef={inputRef}
            placement="bottom-start"
            offset={2}
            closeOnEscape={false}
            closeOnOutsideClick={false}
            onClose={() => setIsFocused(false)}
            ariaLabel="Workspace Paper Suggestions"
            className="w-72 max-w-[calc(100vw-16px)] max-h-48 overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain py-1 text-xs text-[var(--vs-fg-primary)] select-none"
          >
            <div onMouseDown={(e) => e.preventDefault()}>
              <div className="px-2 py-1 text-[10px] text-[var(--vs-fg-muted)] uppercase tracking-wider font-semibold border-b border-[var(--vs-border-separator)]">
                Workspace Papers ({filteredSuggestions.length})
              </div>
              {filteredSuggestions.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion.doi}
                  onClick={() => {
                    setValue(suggestion.doi);
                    commitValue(suggestion.doi);
                    setIsFocused(false);
                  }}
                  className="w-full text-left px-2.5 py-1.5 hover:bg-[var(--vs-accent)]/20 hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer border-b border-[var(--vs-border-subtle)]/50 last:border-0"
                >
                  <div className="text-[var(--vs-fg-active)] truncate font-medium text-[11px]">
                    {suggestion.title}
                  </div>
                  <div className="flex items-center space-x-1.5 mt-0.5">
                    <span className="text-[10px] text-[var(--vs-fg-success)] font-mono">
                      {suggestion.doi}
                    </span>
                    {suggestion.authors?.[0] && (
                      <span className="text-[10px] text-[var(--vs-fg-muted)] truncate">
                        · {suggestion.authors[0]}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </FloatingSurface>
        </div>
      )}
    </div>
  );
};

export default GridCell;
