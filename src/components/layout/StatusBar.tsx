import type React from 'react';
import { useStatusBarState } from '../../hooks/useStatusBarState';
import { buildStatusBarItems } from '../../shell/statusBar';
import type { ShellStatusItem } from '../../types/contributions';
import { SHELL_TONE_TEXT_CLASS, ShellIcon } from './ShellIcon';

interface StatusBarProps {
  folderName?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
}

const StatusItemView: React.FC<{
  item: ShellStatusItem;
  maxWidthClass: string;
}> = ({ item, maxWidthClass }) => {
  const toneClass = item.tone ? SHELL_TONE_TEXT_CLASS[item.tone] : '';
  const interactive = Boolean(item.onClick);
  const textClass = item.monospace ? 'font-mono text-[10.5px]' : 'font-medium';

  return (
    <div
      onClick={item.onClick}
      onKeyDown={
        interactive
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                item.onClick?.();
              }
            }
          : undefined
      }
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      title={item.tooltip || undefined}
      className={`flex items-center space-x-1.5 transition-colors ${toneClass} ${
        interactive ? 'hover:text-white cursor-pointer' : ''
      } ${item.id === 'status-notification' ? 'truncate max-w-[460px] px-1.5 py-0.5 rounded hover:bg-[#222222]' : ''}`}
    >
      <ShellIcon
        name={item.icon}
        tone={item.iconTone}
        spinning={item.spinning}
        className="w-3 h-3 flex-shrink-0"
      />
      <span
        className={`truncate ${maxWidthClass} ${
          item.id === 'status-notification' ? 'text-[10.5px]' : textClass
        }`}
      >
        {item.label}
      </span>
    </div>
  );
};

/**
 * Pure presentation StatusBar consuming `buildStatusBarItems` descriptors
 * and shaped 1:1 to `vs-ui`'s left/right slot structure (plus center notification).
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

  const { left, center, right } = buildStatusBarItems({
    folderName,
    extractionTarget,
    activeModel,
    notification,
    onOpenPapersSidebar: openPapersSidebar,
    onOpenFullDataGrid: openFullDataGrid,
    onOpenSettings: openSettings,
    onNotificationClick: handleNotificationClick,
  });

  return (
    <footer className="h-[22px] bg-transparent text-[#858585] flex items-center justify-between px-3 text-[11px] select-none flex-shrink-0 z-30 font-sans">
      <div className="flex items-center space-x-3 h-full">
        {left.map((item) => (
          <StatusItemView
            key={item.id}
            item={item}
            maxWidthClass={
              item.id === 'workspace-folder' ? 'max-w-[200px]' : 'max-w-[180px]'
            }
          />
        ))}
      </div>

      {center && <StatusItemView item={center} maxWidthClass="max-w-[440px]" />}

      <div className="flex items-center space-x-3 h-full">
        {right.map((item) => (
          <StatusItemView
            key={item.id}
            item={item}
            maxWidthClass="max-w-[160px]"
          />
        ))}
      </div>
    </footer>
  );
};

export default StatusBar;
