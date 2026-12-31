import type React from 'react';
import { Eye, Plus, Check } from 'lucide-react';
import type { GridColumn } from '../../services/gridStateService';
import { BIBLIOGRAPHIC_FIELDS } from '../../services/doiMetadataService';
import { FloatingSurface } from '@discoveraniket/workbench-ui';

interface ColumnVisibilityPopoverProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  columns: GridColumn[];
  columnVisibility: Record<string, boolean>;
  onToggleColumnVisibility: (colId: string) => void;
  onShowAllColumns?: () => void;
  onAddBibliographicColumn: (fieldKey: string) => void;
  onClose: () => void;
}

export const ColumnVisibilityPopover: React.FC<
  ColumnVisibilityPopoverProps
> = ({
  isOpen,
  anchorRef,
  columns,
  columnVisibility,
  onToggleColumnVisibility,
  onShowAllColumns,
  onAddBibliographicColumn,
  onClose,
}) => {
  // Only show columns that are actually hidden from the main grid
  const hiddenColumns = columns.filter(
    (col) => columnVisibility[col.id] === false,
  );

  // Determine which bibliographic fields are not yet added to the grid
  const availableBibFields = BIBLIOGRAPHIC_FIELDS.filter((f) => {
    const lowerKey = f.key.toLowerCase();
    const lowerName = f.name.toLowerCase();
    return !columns.some((c) => {
      const cId = c.id.toLowerCase();
      const cName = c.name.toLowerCase();
      return (
        cId === lowerKey ||
        cId.includes(lowerKey) ||
        cName === lowerName ||
        (lowerKey === 'title' && cName.includes('title')) ||
        (lowerKey === 'author' &&
          (cName.includes('author') || cName === 'author')) ||
        (lowerKey === 'journal' && cName.includes('journal')) ||
        (lowerKey === 'year' && cName.includes('year')) ||
        (lowerKey === 'institution' &&
          (cName.includes('affiliation') || cName.includes('institution'))) ||
        (lowerKey === 'email' && cName.includes('email')) ||
        (lowerKey === 'orcid' && cName.includes('orcid'))
      );
    });
  });

  return (
    <FloatingSurface
      isOpen={isOpen}
      anchorRef={anchorRef}
      placement="bottom-end"
      onClose={onClose}
      ariaLabel="Hidden Columns and Metadata"
      className="w-64 max-w-[calc(100vw-16px)] max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain py-1.5 text-xs text-[var(--vs-fg-primary)]"
    >
      {/* Add Paper Metadata Section (Approach B) */}
      <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[var(--vs-fg-muted)] font-mono">
        Add Paper Metadata
      </div>

      <div className="max-h-48 overflow-y-auto py-0.5">
        {availableBibFields.length > 0 ? (
          availableBibFields.map((field) => (
            <button
              type="button"
              key={field.key}
              onClick={() => {
                onAddBibliographicColumn(field.key);
                onClose();
              }}
              className="w-full flex items-center px-3 py-1.5 hover:bg-[var(--vs-accent)]/30 hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer text-[var(--vs-fg-primary)]"
            >
              <Plus className="w-3.5 h-3.5 mr-2 text-[var(--vs-fg-success)] flex-shrink-0" />
              <span className="truncate">{field.name}</span>
            </button>
          ))
        ) : (
          <div className="px-3 py-1.5 text-[11px] text-[var(--vs-fg-muted)] italic flex items-center">
            <Check className="w-3 h-3 mr-1 text-[var(--vs-fg-success)]" />
            <span>All paper metadata fields added</span>
          </div>
        )}
      </div>

      <div className="h-[1px] bg-[var(--vs-border-separator)] my-1.5" />

      {/* Hidden Columns Section */}
      <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[var(--vs-fg-muted)] font-mono flex items-center justify-between">
        <span>
          Hidden Columns{' '}
          {hiddenColumns.length > 0 && `(${hiddenColumns.length})`}
        </span>
        {hiddenColumns.length > 0 && onShowAllColumns && (
          <button
            type="button"
            onClick={onShowAllColumns}
            className="text-[10px] text-[var(--vs-fg-success)] hover:underline cursor-pointer lowercase font-sans"
          >
            show all
          </button>
        )}
      </div>

      <div className="max-h-40 overflow-y-auto py-0.5">
        {hiddenColumns.length > 0 ? (
          hiddenColumns.map((col) => (
            <button
              type="button"
              key={col.id}
              onClick={() => onToggleColumnVisibility(col.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onToggleColumnVisibility(col.id);
                }
              }}
              className="flex items-center justify-between px-3 py-1.5 hover:bg-[var(--vs-bg-hover)] cursor-pointer transition-colors group"
              title={`Click to show "${col.name}" on grid`}
            >
              <span className="flex items-center space-x-2 truncate mr-2">
                <Eye className="w-3.5 h-3.5 text-[var(--vs-fg-success)] opacity-80 group-hover:opacity-100 flex-shrink-0" />
                <span className="truncate text-[var(--vs-fg-primary)] group-hover:text-[var(--vs-fg-active)]">
                  {col.name}
                </span>
              </span>
              <span className="text-[10px] text-[var(--vs-fg-muted)] uppercase tracking-wider group-hover:text-[var(--vs-fg-success)]">
                Unhide
              </span>
            </button>
          ))
        ) : (
          <div className="px-3 py-1 text-[11px] text-[var(--vs-fg-muted)] italic">
            No hidden columns
          </div>
        )}
      </div>
    </FloatingSurface>
  );
};
