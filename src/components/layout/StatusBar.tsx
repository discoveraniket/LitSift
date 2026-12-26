import type React from 'react';
import {
  Folder,
  Target,
  Cpu,
  Sparkles,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import { useStatusBarState } from '../../hooks/useStatusBarState';

interface StatusBarProps {
  folderName?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
}

/**
 * Pure presentation StatusBar shaped 1:1 to `vs-ui`'s left/right slot structure.
 * All subscriptions and navigation logic live in `useStatusBarState`.
 */
export const StatusBar: React.FC<StatusBarProps> = ({
  folderName,
  workspaceDirHandle,
}) => {
  const {
    extractionTarget,
    activeModel,
    notification,
    openPapersSidebar,
    openFullDataGrid,
    openSettings,
    handleNotificationClick,
  } = useStatusBarState(workspaceDirHandle);

  const leftItems = (
    <div className="flex items-center space-x-3 h-full">
      <div
        className="flex items-center space-x-1.5 text-[#cccccc] hover:text-white transition-colors cursor-pointer"
        title={
          folderName
            ? `Workspace Folder: ${folderName}`
            : 'No Workspace Folder Open'
        }
        onClick={openPapersSidebar}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openPapersSidebar();
          }
        }}
        // biome-ignore lint/a11y/useSemanticElements: compact status telemetry control is intentionally styled as a div
        role="button"
        tabIndex={0}
      >
        <Folder className="w-3 h-3 text-[#38bdf8]" />
        <span className="font-medium truncate max-w-[200px]">
          {folderName || 'No Folder Open'}
        </span>
      </div>

      {extractionTarget && (
        <div
          className="flex items-center space-x-1 text-[#4ec9b0] hover:text-[#5eead4] transition-colors cursor-pointer"
          title={`Active Extraction Target: ${extractionTarget}`}
          onClick={openFullDataGrid}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              openFullDataGrid();
            }
          }}
          // biome-ignore lint/a11y/useSemanticElements: compact status telemetry control is intentionally styled as a div
          role="button"
          tabIndex={0}
        >
          <Target className="w-3 h-3" />
          <span className="font-mono text-[10.5px] truncate max-w-[180px]">
            {extractionTarget}
          </span>
        </div>
      )}
    </div>
  );

  const rightItems = (
    <div className="flex items-center space-x-3 h-full">
      <div
        onClick={openSettings}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openSettings();
          }
        }}
        // biome-ignore lint/a11y/useSemanticElements: compact model status control is intentionally styled as a div
        role="button"
        tabIndex={0}
        className="flex items-center space-x-1 text-[#858585] hover:text-[#cccccc] transition-colors cursor-pointer font-mono text-[10.5px]"
        title={`Active Model: ${activeModel} (Click to configure)`}
      >
        {activeModel.includes('gemini') ? (
          <Sparkles className="w-3 h-3 text-[#58a6ff]" />
        ) : (
          <Cpu className="w-3 h-3 text-[#e5c07b]" />
        )}
        <span className="truncate max-w-[160px]">{activeModel}</span>
      </div>
    </div>
  );

  return (
    <footer className="h-[22px] bg-transparent text-[#858585] flex items-center justify-between px-3 text-[11px] select-none flex-shrink-0 z-30 font-sans">
      {leftItems}

      {notification && (
        <div
          onClick={handleNotificationClick}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              handleNotificationClick();
            }
          }}
          role={notification.actionTarget ? 'button' : undefined}
          tabIndex={notification.actionTarget ? 0 : undefined}
          title={
            notification.actionTarget === 'chat'
              ? 'Click to open Agent panel'
              : notification.actionTarget
                ? `Click to open ${notification.actionTarget}`
                : undefined
          }
          className={`flex items-center space-x-1.5 truncate max-w-[460px] px-1.5 py-0.5 rounded transition-colors ${
            notification.actionTarget
              ? 'cursor-pointer hover:bg-[#222222] hover:text-white'
              : ''
          } ${
            notification.kind === 'error' ? 'text-rose-300' : 'text-[#cccccc]'
          }`}
        >
          {notification.kind === 'loading' ? (
            <Loader2 className="w-3 h-3 text-[#858585] animate-spin flex-shrink-0" />
          ) : notification.kind === 'error' ? (
            <AlertCircle className="w-3 h-3 text-rose-400 flex-shrink-0" />
          ) : (
            <Check className="w-3 h-3 text-[#4ec9b0] flex-shrink-0" />
          )}
          <span className="truncate text-[10.5px]">{notification.message}</span>
        </div>
      )}

      {rightItems}
    </footer>
  );
};

export default StatusBar;
