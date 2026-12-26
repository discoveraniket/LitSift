import type React from 'react';
import {
  ChevronRight,
  ChevronDown,
  Check,
  Clock,
  Inbox,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { UnifiedPaperItem } from '../../../utils/paperReaderUtils';
import type { PaperTriageStatus } from '../../../services/paperTriageService';

interface TriagePaperRowProps {
  item: UnifiedPaperItem;
  status: PaperTriageStatus;
  isSelected: boolean;
  isExpanded: boolean;
  isEditing: boolean;
  renameDraft: string;
  onRenameDraftChange: (val: string) => void;
  onSaveRename: () => void;
  onCancelRename: () => void;
  onSelect: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onToggleExpandChevron: (e: React.MouseEvent) => void;
  onDragStart: (e: React.DragEvent) => void;
  onMoveToStatus: (status: PaperTriageStatus) => void;
  onPermanentDelete?: () => void;
  renderItemIcon: (item: UnifiedPaperItem) => React.ReactNode;
}

export const TriagePaperRow: React.FC<TriagePaperRowProps> = ({
  item,
  status,
  isSelected,
  isExpanded,
  isEditing,
  renameDraft,
  onRenameDraftChange,
  onSaveRename,
  onCancelRename,
  onSelect,
  onContextMenu,
  onToggleExpandChevron,
  onDragStart,
  onMoveToStatus,
  onPermanentDelete,
  renderItemIcon,
}) => {
  const isPaper = !item.isOther;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onContextMenu={onContextMenu}
      className={`flex items-center justify-between px-2 py-1 text-xs rounded cursor-pointer group transition-colors select-none ${
        isSelected
          ? 'bg-[var(--vs-accent)]/30 text-[var(--vs-fg-active)] border-l-2 border-[var(--vs-accent)]'
          : isExpanded
            ? 'bg-[var(--vs-bg-menu)]/80 text-[var(--vs-fg-active)]'
            : 'text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)]'
      } ${status === 'done' ? 'opacity-80' : ''}`}
    >
      <div className="flex items-center flex-1 min-w-0 mr-1">
        {isPaper && (
          <button
            type="button"
            onClick={onToggleExpandChevron}
            className="w-3.5 h-3.5 mr-1.5 flex items-center justify-center text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded transition-colors shrink-0"
            title={isExpanded ? 'Collapse sections' : 'Expand sections'}
            aria-label={isExpanded ? 'Collapse sections' : 'Expand sections'}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3 text-[var(--vs-fg-info)]" />
            ) : (
              <ChevronRight className="w-3 h-3 opacity-60 group-hover:opacity-100" />
            )}
          </button>
        )}

        {isEditing ? (
          <div className="flex items-center space-x-1 flex-1 min-w-0">
            {renderItemIcon(item)}
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => onRenameDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSaveRename();
                if (e.key === 'Escape') onCancelRename();
              }}
              onBlur={onSaveRename}
              className="bg-[var(--vs-bg-surface)] border border-[var(--vs-accent)] rounded px-1.5 py-0.5 text-xs text-[var(--vs-fg-active)] focus:outline-none flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={onSaveRename}
              className="text-[var(--vs-fg-info)] hover:text-[var(--vs-fg-active)] p-0.5"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSelect}
            className="flex items-center space-x-1.5 flex-1 min-w-0 text-left bg-transparent"
            aria-label={`Select ${item.title}`}
            title={item.title}
          >
            {renderItemIcon(item)}
            <span
              className={`truncate font-normal ${
                status === 'done'
                  ? 'text-[var(--vs-fg-muted)]'
                  : 'text-[var(--vs-fg-primary)] group-hover:text-[var(--vs-fg-active)]'
              }`}
            >
              {item.title}
            </span>
          </button>
        )}
      </div>

      {/* Row quick hover action icons */}
      {!isEditing && (isPaper || status === 'deleted') && (
        <div className="hidden group-hover:flex group-focus-within:flex items-center space-x-1 shrink-0">
          {isPaper && status !== 'done' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('done')}
              title="Mark as Done (D)"
              className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-success)] p-0.5 rounded transition-colors cursor-pointer"
            >
              <Check className="w-3 h-3" />
            </button>
          )}

          {isPaper && status !== 'review' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('review')}
              title="Mark for Review (R)"
              className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-warning)] p-0.5 rounded transition-colors cursor-pointer"
            >
              <Clock className="w-3 h-3" />
            </button>
          )}

          {isPaper && status === 'done' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('pending')}
              title="Move to Pending"
              className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-info)] p-0.5 rounded transition-colors cursor-pointer"
            >
              <Inbox className="w-3 h-3" />
            </button>
          )}

          {status === 'deleted' && (
            <>
              <button
                type="button"
                onClick={() => onMoveToStatus('pending')}
                title="Restore to Pending"
                className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-info)] p-0.5 rounded transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              {onPermanentDelete && (
                <button
                  type="button"
                  onClick={onPermanentDelete}
                  title="Permanently delete from disk"
                  className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] p-0.5 rounded transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
