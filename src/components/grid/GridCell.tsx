import React, { useState, useEffect, useRef, useCallback } from 'react';

interface GridCellProps {
  initialValue: string;
  rowId: string;
  colId: string;
  isDoi: boolean;
  paperSuggestions?: Array<{ doi: string; title: string; authors?: string[] }>;
  onUpdateCell: (rowId: string, colId: string, value: string) => void;
}

export const GridCell: React.FC<GridCellProps> = ({
  initialValue,
  rowId,
  colId,
  isDoi,
  paperSuggestions,
  onUpdateCell,
}) => {
  const [value, setValue] = useState(initialValue);
  const [isFocused, setIsFocused] = useState(false);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Synchronize external value changes (e.g. DOI auto-fill or sorting) when not actively typing
  useEffect(() => {
    if (!isFocused) {
      setValue(initialValue);
    }
  }, [initialValue, isFocused]);

  const commitValue = useCallback((valToCommit: string) => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (valToCommit !== initialValue) {
      onUpdateCell(rowId, colId, valToCommit);
    }
  }, [initialValue, onUpdateCell, rowId, colId]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVal = e.target.value;
    setValue(nextVal);

    // Debounce updates to parent state so typing remains fluid and never drops DOM focus
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = setTimeout(() => {
      onUpdateCell(rowId, colId, nextVal);
    }, 400);
  };

  const handleBlur = () => {
    setIsFocused(false);
    commitValue(value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commitValue(value);
      inputRef.current?.blur();
    }
  };

  const filteredSuggestions = isDoi && paperSuggestions
    ? paperSuggestions.filter((p) =>
        value ? p.doi.toLowerCase().includes(value.toLowerCase()) || p.title.toLowerCase().includes(value.toLowerCase()) : true
      )
    : [];

  return (
    <div className="relative w-full h-full flex items-center">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onFocus={() => setIsFocused(true)}
        onBlur={handleBlur}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={isDoi && paperSuggestions && paperSuggestions.length > 0 ? 'Enter DOI or pick...' : ''}
        className="w-full h-full bg-transparent px-2 text-xs text-[#d4d4d4] outline-none focus:bg-[#252525] focus:ring-1 focus:ring-[#007acc] truncate"
        title={value}
      />

      {/* Autocomplete suggestion popover for DOI columns */}
      {isFocused && isDoi && filteredSuggestions.length > 0 && (
        <div 
          className="absolute left-0 top-[30px] z-50 w-72 max-h-48 overflow-y-auto bg-[#252526] border border-[#3c3c3c] rounded shadow-2xl py-1 text-xs select-none"
          onMouseDown={(e) => e.preventDefault()}
        >
          <div className="px-2 py-1 text-[10px] text-[#858585] uppercase tracking-wider font-semibold border-b border-[#333333]">
            Workspace Papers ({filteredSuggestions.length})
          </div>
          {filteredSuggestions.map((suggestion) => (
            <button
              key={suggestion.doi}
              onClick={() => {
                setValue(suggestion.doi);
                commitValue(suggestion.doi);
                setIsFocused(false);
              }}
              className="w-full text-left px-2.5 py-1.5 hover:bg-[#007acc]/20 hover:text-white transition-colors cursor-pointer border-b border-[#2e2e2e]/50 last:border-0"
            >
              <div className="text-white truncate font-medium text-[11px]">
                {suggestion.title}
              </div>
              <div className="flex items-center space-x-1.5 mt-0.5">
                <span className="text-[10px] text-[#4ec9b0] font-mono">
                  {suggestion.doi}
                </span>
                {suggestion.authors?.[0] && (
                  <span className="text-[10px] text-[#888888] truncate">
                    · {suggestion.authors[0]}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default GridCell;
