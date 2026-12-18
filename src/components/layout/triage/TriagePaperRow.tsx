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
      role="button"
      tabIndex={0}
      draggable
      onDragStart={onDragStart}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(event as unknown as React.MouseEvent);
        }
      }}
      onContextMenu={onContextMenu}
      className={`flex items-center justify-between px-2 py-1 text-xs rounded cursor-pointer group transition-colors select-none ${
        isSelected
          ? 'bg-[#007acc]/30 text-white border-l-2 border-[#007acc]'
          : isExpanded
            ? 'bg-[#252526]/80 text-white'
            : 'text-[#cccccc] hover:bg-[#2a2d2e]'
      } ${status === 'done' ? 'opacity-80' : ''}`}
    >
      <div className="flex items-center space-x-1.5 flex-1 min-w-0 mr-1">
        {isPaper && (
          <span
            role="button"
            tabIndex={0}
            onClick={onToggleExpandChevron}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.stopPropagation();
                onToggleExpandChevron(event as unknown as React.MouseEvent);
              }
            }}
            className="w-3.5 h-3.5 flex items-center justify-center text-[#858585] hover:text-white rounded transition-colors shrink-0"
            title={isExpanded ? 'Collapse sections' : 'Expand sections'}
          >
            {isExpanded ? (
              <ChevronDown className="w-3 h-3 text-[#58a6ff]" />
            ) : (
              <ChevronRight className="w-3 h-3 opacity-60 group-hover:opacity-100" />
            )}
          </span>
        )}

        {renderItemIcon(item)}

        {isEditing ? (
          <div
            className="flex items-center space-x-1 flex-1 min-w-0"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <input
              type="text"
              value={renameDraft}
              onChange={(e) => onRenameDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSaveRename();
                if (e.key === 'Escape') onCancelRename();
              }}
              onBlur={onSaveRename}
              className="bg-[#1e1e1e] border border-[#007acc] rounded px-1.5 py-0.5 text-xs text-white focus:outline-none flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={onSaveRename}
              className="text-[#38bdf8] hover:text-white p-0.5"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <span
            className={`truncate font-normal ${
              status === 'done'
                ? 'text-[#a0a0a0]'
                : 'text-[#cccccc] group-hover:text-white'
            }`}
            title={item.title}
          >
            {item.title}
          </span>
        )}
      </div>

      {/* Row quick hover action icons */}
      {!isEditing && isPaper && (
        <div
          className="hidden group-hover:flex items-center space-x-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {status !== 'done' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('done')}
              title="Mark as Done (D)"
              className="text-[#858585] hover:text-[#4caf50] p-0.5 rounded transition-colors cursor-pointer"
            >
              <Check className="w-3 h-3" />
            </button>
          )}

          {status !== 'review' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('review')}
              title="Mark for Review (R)"
              className="text-[#858585] hover:text-[#f59e0b] p-0.5 rounded transition-colors cursor-pointer"
            >
              <Clock className="w-3 h-3" />
            </button>
          )}

          {status === 'done' && (
            <button
              type="button"
              onClick={() => onMoveToStatus('pending')}
              title="Move to Pending"
              className="text-[#858585] hover:text-[#38bdf8] p-0.5 rounded transition-colors cursor-pointer"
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
                className="text-[#858585] hover:text-[#38bdf8] p-0.5 rounded transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              {onPermanentDelete && (
                <button
                  type="button"
                  onClick={onPermanentDelete}
                  title="Permanently delete from disk"
                  className="text-[#858585] hover:text-[#f87171] p-0.5 rounded transition-colors cursor-pointer"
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
