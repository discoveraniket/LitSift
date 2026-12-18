import type React from 'react';
import { useRef, useEffect } from 'react';
import { Eye, Plus, Check } from 'lucide-react';
import type { GridColumn } from '../../services/gridStateService';
import { BIBLIOGRAPHIC_FIELDS } from '../../services/doiMetadataService';

interface ColumnVisibilityPopoverProps {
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
  columns,
  columnVisibility,
  onToggleColumnVisibility,
  onShowAllColumns,
  onAddBibliographicColumn,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [onClose]);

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
    <div
      ref={popoverRef}
      className="absolute right-0 top-full mt-1 w-64 bg-[#252526] border border-[#3c3c3c] rounded-md shadow-2xl py-1.5 z-50 text-xs text-[#cccccc] font-sans animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Add Paper Metadata Section (Approach B) */}
      <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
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
              className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
            >
              <Plus className="w-3.5 h-3.5 mr-2 text-[#4ec9b0] flex-shrink-0" />
              <span className="truncate">{field.name}</span>
            </button>
          ))
        ) : (
          <div className="px-3 py-1.5 text-[11px] text-[#7d8590] italic flex items-center">
            <Check className="w-3 h-3 mr-1 text-[#4ec9b0]" />
            <span>All paper metadata fields added</span>
          </div>
        )}
      </div>

      <div className="h-[1px] bg-[#333333] my-1.5" />

      {/* Hidden Columns Section */}
      <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono flex items-center justify-between">
        <span>
          Hidden Columns{' '}
          {hiddenColumns.length > 0 && `(${hiddenColumns.length})`}
        </span>
        {hiddenColumns.length > 0 && onShowAllColumns && (
          <button
            type="button"
            onClick={onShowAllColumns}
            className="text-[10px] text-[#4ec9b0] hover:underline cursor-pointer lowercase font-sans"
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
              className="flex items-center justify-between px-3 py-1.5 hover:bg-[#2a2d2e] cursor-pointer transition-colors group"
              title={`Click to show "${col.name}" on grid`}
            >
              <span className="flex items-center space-x-2 truncate mr-2">
                <Eye className="w-3.5 h-3.5 text-[#4ec9b0] opacity-80 group-hover:opacity-100 flex-shrink-0" />
                <span className="truncate text-[#cccccc] group-hover:text-white">
                  {col.name}
                </span>
              </span>
              <span className="text-[10px] text-[#858585] uppercase tracking-wider group-hover:text-[#4ec9b0]">
                Unhide
              </span>
            </button>
          ))
        ) : (
          <div className="px-3 py-1 text-[11px] text-[#7d8590] italic">
            No hidden columns
          </div>
        )}
      </div>
    </div>
  );
};
