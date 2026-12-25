import type React from 'react';
import { FolderOpen, RotateCw } from 'lucide-react';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import type { WorkspaceRecord } from '../../services/db';
import type { WorkspaceSwitchError } from '../../hooks/useWorkspaceManager';
import { RecentWorkspaceList } from './RecentWorkspaceList';
import { WorkspaceSwitchErrorBanner } from './WorkspaceSwitchErrorBanner';

interface WelcomePageProps {
  onOpenFolder: () => void;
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
  recentWorkspaces = [],
  pendingReconnect,
  switchError,
  onOpenRecentWorkspace,
  onReconnectWorkspace,
  onRemoveRecentWorkspace,
  onDismissSwitchError,
}) => {
  const visibleRecent = recentWorkspaces.slice(0, 8);

  return (
    <div className="h-full w-full bg-[#1f1f1f] text-[#cccccc] flex flex-col items-center justify-center p-6 select-none font-sans overflow-y-auto">
      <div className="w-full max-w-md flex flex-col items-center text-center space-y-6">
        {/* Brand Icon & Heading */}
        <div className="flex flex-col items-center space-y-3">
          <div className="p-3 rounded-2xl bg-[#181818] border border-[#2b2b2b] shadow-inner">
            <LitSiftLogo size={44} />
          </div>
          <h1 className="text-2xl font-semibold text-white tracking-tight">
            LitSift<span className="text-[#38bdf8]">2</span>
          </h1>
        </div>

        {/* Reconnect Banner (VS Code-style user-gesture permission recovery) */}
        {pendingReconnect && onReconnectWorkspace && (
          <div className="w-full rounded-md border border-[#007acc]/50 bg-[#007acc]/10 p-3 flex items-center justify-between gap-3 text-left">
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                Resume “{pendingReconnect.name}”
              </div>
              <div className="text-[11px] text-[#9d9d9d] mt-0.5">
                Grant folder permission to reopen your last workspace.
              </div>
            </div>
            <button
              type="button"
              onClick={onReconnectWorkspace}
              className="flex items-center gap-1.5 rounded bg-[#007acc] hover:bg-[#0062a3] px-3 py-1.5 text-xs font-medium text-white flex-shrink-0 cursor-pointer transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Reconnect</span>
            </button>
          </div>
        )}

        {/* Switch Error Alert */}
        {switchError && (
          <WorkspaceSwitchErrorBanner
            error={switchError}
            onRemoveRecent={onRemoveRecentWorkspace}
            onDismiss={onDismissSwitchError}
            className="w-full p-3"
          />
        )}

        {/* Primary Action Button */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onOpenFolder}
            className="w-48 h-10 px-5 flex items-center justify-center space-x-2.5 bg-[#007acc] hover:bg-[#0062a3] active:bg-[#00558f] text-white rounded-md text-xs font-medium transition-all shadow-sm cursor-pointer whitespace-nowrap group"
          >
            <FolderOpen className="w-4 h-4 flex-shrink-0 text-white/90 group-hover:scale-105 transition-transform" />
            <span>Open Workspace</span>
          </button>
        </div>

        {/* Recent Workspaces List (VS Code Start page style) */}
        {visibleRecent.length > 0 && onOpenRecentWorkspace && (
          <div className="w-full pt-2 text-left">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#858585] px-2 mb-1.5">
              Recent
            </h2>
            <RecentWorkspaceList
              workspaces={visibleRecent}
              variant="welcome"
              onSelect={onOpenRecentWorkspace}
              onRemove={onRemoveRecentWorkspace}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default WelcomePage;
