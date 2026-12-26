import type React from 'react';
import { useState } from 'react';
import { WelcomePage as WbWelcomePage } from '@discoveraniket/workbench-ui';
import { RotateCw } from 'lucide-react';
import type { WorkspaceSwitchError } from '../../hooks/useWorkspaceManager';
import type { WorkspaceRecord } from '../../services/db';
import { formatRelativeWorkspaceTime } from '../../services/workspaceRegistryService';
import {
  loadShowWelcomeOnStartup,
  saveShowWelcomeOnStartup,
} from '../../utils/sessionManager';
import { ShellIcon } from './ShellIcon';
import { WorkspaceSwitchErrorBanner } from './WorkspaceSwitchErrorBanner';

interface WelcomePageProps {
  onOpenFolder: () => void;
  onOpenSearch?: () => void;
  onOpenDataGrid?: () => void;
  onNewFolder?: () => void;
  onNewFile?: () => void;
  recentWorkspaces?: WorkspaceRecord[];
  pendingReconnect?: WorkspaceRecord | null;
  switchError?: WorkspaceSwitchError | null;
  onOpenRecentWorkspace?: (workspaceId: string) => void;
  onReconnectWorkspace?: () => void;
  onRemoveRecentWorkspace?: (workspaceId: string) => void;
  onDismissSwitchError?: () => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onOpenFolder,
  onOpenSearch,
  onOpenDataGrid,
  recentWorkspaces = [],
  pendingReconnect,
  switchError,
  onOpenRecentWorkspace,
  onReconnectWorkspace,
  onRemoveRecentWorkspace,
  onDismissSwitchError,
}) => {
  const [showOnStartup, setShowOnStartup] = useState<boolean>(() =>
    loadShowWelcomeOnStartup(),
  );

  const visibleRecent = recentWorkspaces.slice(0, 8);

  const handleShowOnStartupChange = (checked: boolean) => {
    setShowOnStartup(checked);
    saveShowWelcomeOnStartup(checked);
  };

  const startItems = [
    {
      id: 'open-workspace',
      label: 'Open Workspace…',
      icon: <ShellIcon name="folder-open" className="w-4 h-4" />,
      onClick: onOpenFolder,
    },
    ...(onOpenSearch
      ? [
          {
            id: 'search-import',
            label: 'Search & Import Papers',
            icon: <ShellIcon name="file-search" className="w-4 h-4" />,
            onClick: onOpenSearch,
          },
        ]
      : []),
    ...(onOpenDataGrid
      ? [
          {
            id: 'open-data-grid',
            label: 'Open Data Grid',
            icon: <ShellIcon name="table-2" className="w-4 h-4" />,
            onClick: onOpenDataGrid,
          },
        ]
      : []),
  ];

  const recentItems = onOpenRecentWorkspace
    ? visibleRecent.map((record) => {
        const relativeTime = formatRelativeWorkspaceTime(record.updatedAt);
        const description =
          record.folderName && record.folderName !== record.name
            ? `${record.folderName} · ${relativeTime}`
            : relativeTime;
        return {
          id: record.id,
          label: record.name,
          description,
          onClick: () => onOpenRecentWorkspace(record.id),
        };
      })
    : [];

  return (
    <div className="h-full w-full flex flex-col overflow-y-auto bg-[var(--vs-bg-editor)]">
      {(pendingReconnect || switchError) && (
        <div className="w-full max-w-[880px] mx-auto px-12 pt-6 space-y-3">
          {pendingReconnect && onReconnectWorkspace && (
            <div className="w-full rounded-md border border-[var(--vs-accent)]/50 bg-[var(--vs-accent)]/10 p-3 flex items-center justify-between gap-3 text-left">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--vs-fg-active)] truncate">
                  Resume “{pendingReconnect.name}”
                </div>
                <div className="text-[11px] text-[var(--vs-fg-muted)] mt-0.5">
                  Grant folder permission to reopen your last workspace.
                </div>
              </div>
              <button
                type="button"
                onClick={onReconnectWorkspace}
                className="flex items-center gap-1.5 rounded bg-[var(--vs-accent)] hover:opacity-90 px-3 py-1.5 text-xs font-medium text-[var(--vs-fg-on-accent)] flex-shrink-0 cursor-pointer transition-opacity"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Reconnect</span>
              </button>
            </div>
          )}

          {switchError && (
            <WorkspaceSwitchErrorBanner
              error={switchError}
              onRemoveRecent={onRemoveRecentWorkspace}
              onDismiss={onDismissSwitchError}
              className="w-full p-3"
            />
          )}
        </div>
      )}

      <WbWelcomePage
        title="LitSift"
        startItems={startItems}
        recentItems={recentItems}
        recentEmptyText="No recent workspaces yet."
        showOnStartup={showOnStartup}
        onShowOnStartupChange={handleShowOnStartupChange}
      />
    </div>
  );
};

export default WelcomePage;
