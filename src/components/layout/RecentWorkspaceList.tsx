import type React from 'react';
import { Folder, X } from 'lucide-react';
import type { WorkspaceRecord } from '../../services/db';
import { formatRelativeWorkspaceTime } from '../../services/workspaceRegistryService';

interface RecentWorkspaceListProps {
  workspaces: WorkspaceRecord[];
  variant: 'picker' | 'welcome';
  activeWorkspaceId?: string;
  selectedIndex?: number;
  indexOffset?: number;
  onHoverIndex?: (index: number) => void;
  onSelect: (workspaceId: string) => void;
  onRemove?: (workspaceId: string) => void;
}

export const RecentWorkspaceList: React.FC<RecentWorkspaceListProps> = ({
  workspaces,
  variant,
  activeWorkspaceId,
  selectedIndex,
  indexOffset = 0,
  onHoverIndex,
  onSelect,
  onRemove,
}) => {
  const isPicker = variant === 'picker';
  const removeTitle = isPicker
    ? 'Remove from Recently Opened'
    : 'Remove from Recent';

  return (
    <ul className={isPicker ? '' : 'space-y-0.5'}>
      {workspaces.map((record, idx) => {
        const flatIndex = idx + indexOffset;
        const isSelected = isPicker && selectedIndex === flatIndex;
        const isCurrent = isPicker && record.id === activeWorkspaceId;
        const rowClass = isPicker
          ? isSelected
            ? 'bg-[var(--vs-accent)]/30 text-[var(--vs-fg-active)] px-3 py-1.5'
            : 'hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-primary)] px-3 py-1.5'
          : 'rounded px-2 py-1.5 hover:bg-[var(--vs-bg-hover)]';

        return (
          <li
            key={record.id}
            onMouseEnter={
              isPicker && onHoverIndex
                ? () => onHoverIndex(flatIndex)
                : undefined
            }
            className={`group flex items-center gap-2 transition-colors ${rowClass}`}
          >
            <button
              type="button"
              onClick={() => onSelect(record.id)}
              className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
            >
              <Folder className="w-3.5 h-3.5 text-[var(--vs-fg-warning)] flex-shrink-0" />
              <span
                className={
                  isPicker
                    ? 'font-medium truncate'
                    : 'text-xs text-[var(--vs-fg-info)] group-hover:text-[var(--vs-fg-info)] font-medium truncate'
                }
              >
                {record.name}
              </span>
              {record.folderName && record.folderName !== record.name && (
                <span
                  className={`text-[11px] truncate ${
                    isSelected
                      ? 'text-[var(--vs-fg-active)]/70'
                      : 'text-[var(--vs-fg-muted)]'
                  }`}
                >
                  {record.folderName}
                </span>
              )}
              {isCurrent && (
                <span className="ml-1 rounded bg-[var(--vs-accent)]/30 px-1.5 py-0.5 text-[10px] text-[var(--vs-fg-info)] flex-shrink-0">
                  Current
                </span>
              )}
              <span
                className={`ml-auto text-[10px] flex-shrink-0 ${
                  isSelected
                    ? 'text-[var(--vs-fg-active)]/60'
                    : 'text-[var(--vs-fg-muted)]'
                }`}
              >
                {formatRelativeWorkspaceTime(record.updatedAt)}
              </span>
            </button>
            {onRemove && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(record.id);
                }}
                title={removeTitle}
                aria-label={`Remove ${record.name} from recently opened`}
                className={`p-0.5 rounded opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer ${
                  isSelected
                    ? 'text-[var(--vs-fg-active)]/70 hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
                    : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
                }`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
};
