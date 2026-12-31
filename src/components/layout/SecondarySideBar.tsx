import type React from 'react';
import { useMemo } from 'react';
import { ChatContainer } from '../chat/ChatContainer';
import type { ToolExecutionContext } from '../../agent/tools/registry';
import type { ActivePaperContext } from '../../types/layout';

interface SecondarySideBarProps {
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onClose: () => void;
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  workspaceId?: string;
  activePaperContext?: ActivePaperContext | null;
  onRefreshFolder?: () => Promise<void> | void;
  onAgentBusyChange?: (isBusy: boolean) => void;
}

export const SecondarySideBar: React.FC<SecondarySideBarProps> = ({
  isMaximized = false,
  onToggleMaximize,
  onClose,
  workspaceDirHandle,
  workspaceId,
  activePaperContext,
  onRefreshFolder,
  onAgentBusyChange,
}) => {
  const toolContext: ToolExecutionContext = useMemo(
    () => ({
      workspaceDirHandle,
      workspaceId,
      activePaperContext,
      onRefreshWorkspace: onRefreshFolder,
    }),
    [workspaceDirHandle, workspaceId, activePaperContext, onRefreshFolder],
  );

  return (
    <div className="w-full h-full bg-[var(--vs-bg-surface)] flex flex-col relative z-10 font-sans">
      <ChatContainer
        isMaximized={isMaximized}
        onToggleMaximize={onToggleMaximize}
        onClose={onClose}
        toolContext={toolContext}
        onAgentBusyChange={onAgentBusyChange}
      />
    </div>
  );
};

export default SecondarySideBar;
