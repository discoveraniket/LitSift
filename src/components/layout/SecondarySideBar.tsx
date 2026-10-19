import React, { useMemo } from 'react';
import { ChatContainer } from '../chat/ChatContainer';
import { ToolExecutionContext } from '../../agent/tools/registry';
import { ActivePaperContext } from './BottomPanelDataGrid';

interface SecondarySideBarProps {
  width: number;
  isMaximized?: boolean;
  onToggleMaximize?: () => void;
  onResizeStart?: (e: React.MouseEvent) => void;
  onClose: () => void;
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  activePaperContext?: ActivePaperContext | null;
}

export const SecondarySideBar: React.FC<SecondarySideBarProps> = ({
  width: _width,
  isMaximized = false,
  onToggleMaximize,
  onResizeStart: _onResizeStart,
  onClose,
  workspaceDirHandle,
  activePaperContext,
}) => {
  const toolContext: ToolExecutionContext = useMemo(
    () => ({
      workspaceDirHandle,
      activePaperContext,
    }),
    [workspaceDirHandle, activePaperContext]
  );

  return (
    <div className="w-full h-full bg-[#181818] flex flex-col relative z-10 font-sans">
      <ChatContainer
        isMaximized={isMaximized}
        onToggleMaximize={onToggleMaximize}
        onClose={onClose}
        toolContext={toolContext}
      />
    </div>
  );
};

export default SecondarySideBar;
