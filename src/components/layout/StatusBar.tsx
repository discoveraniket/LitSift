import type React from 'react';
import {
  StatusBar as WbStatusBar,
  StatusBarItem as WbStatusBarItem,
} from '@discoveraniket/workbench-ui';
import { useStatusBarState } from '../../hooks/useStatusBarState';
import { buildStatusBarItems } from '../../shell/statusBar';
import type { ShellStatusItem } from '../../types/contributions';
import { SHELL_TONE_TEXT_CLASS, ShellIcon } from './ShellIcon';

interface StatusBarProps {
  folderName?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
}

const renderStatusItem = (item: ShellStatusItem, maxWidthClass: string) => {
  const toneClass = item.tone ? SHELL_TONE_TEXT_CLASS[item.tone] : '';
  const textClass = item.monospace ? 'font-mono text-[10.5px]' : '';

  return (
    <WbStatusBarItem
      key={item.id}
      label={item.tooltip || item.label}
      icon={
        <ShellIcon
          name={item.icon}
          tone={item.iconTone}
          spinning={item.spinning}
          className="w-3 h-3"
        />
      }
      onClick={item.onClick}
      className={toneClass}
    >
      <span className={`truncate ${maxWidthClass} ${textClass}`}>
        {item.label}
      </span>
    </WbStatusBarItem>
  );
};

/**
 * StatusBar powered by `@discoveraniket/workbench-ui`'s `StatusBar`
 * (`left`, `center`, `right`) and `StatusBarItem`.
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
    <WbStatusBar
      left={left.map((item) =>
        renderStatusItem(
          item,
          item.id === 'workspace-folder' ? 'max-w-[200px]' : 'max-w-[180px]',
        ),
      )}
      center={center ? renderStatusItem(center, 'max-w-[440px]') : undefined}
      right={right.map((item) => renderStatusItem(item, 'max-w-[160px]'))}
    />
  );
};

export default StatusBar;
