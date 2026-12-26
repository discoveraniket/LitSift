import type React from 'react';
import { Search, Loader2, X } from 'lucide-react';
import type { InputDetectionKind } from '../../services/openAccessService';

interface SearchOmniboxProps {
  query: string;
  onChangeQuery: (val: string) => void;
  onClear: () => void;
  onSubmit: (e?: React.FormEvent) => void;
  isLoading: boolean;
  inputKind: InputDetectionKind;
}

export const SearchOmnibox: React.FC<SearchOmniboxProps> = ({
  query,
  onChangeQuery,
  onClear,
  onSubmit,
  isLoading,
  inputKind,
}) => {
  return (
    <form onSubmit={onSubmit} className="w-full relative">
      <div className="flex items-center bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] focus-within:border-[var(--vs-accent)] rounded-lg shadow-sm transition-all px-3.5 py-2.5">
        <Search className="w-4 h-4 text-[var(--vs-fg-muted)] flex-shrink-0 mr-3" />
        <textarea
          rows={inputKind === 'batch' ? 3 : 1}
          value={query}
          onChange={(e) => onChangeQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && inputKind !== 'batch') {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder="Search Open Access papers, or paste DOI, PMID, PMC ID (one or multiple lines)..."
          className="w-full bg-transparent text-xs text-[var(--vs-fg-active)] placeholder-[var(--vs-fg-muted)] focus:outline-none resize-none leading-5"
        />
        {query && (
          <button
            type="button"
            onClick={onClear}
            className="p-1 hover:text-[var(--vs-fg-active)] text-[var(--vs-fg-muted)] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="submit"
          disabled={!query.trim() || isLoading}
          className="ml-2 px-3 py-1.5 bg-[var(--vs-accent)] hover:bg-[var(--vs-accent)] disabled:opacity-40 text-[var(--vs-fg-on-accent)] rounded text-xs font-medium cursor-pointer transition-colors flex items-center space-x-1.5 flex-shrink-0"
        >
          {isLoading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <span>Search</span>
          )}
        </button>
      </div>
    </form>
  );
};

export default SearchOmnibox;
