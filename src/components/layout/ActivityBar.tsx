import type React from 'react';
import {
  ActivityBar as WbActivityBar,
  ActivityBarItem as WbActivityBarItem,
  OverflowMenu,
} from '@discoveraniket/workbench-ui';
import { buildAppMenuEntries } from '../../shell/menus';
import { buildActivityBarItems } from '../../shell/navigation';
import type { ActivityBarItem } from '../../types/layout';
import { getOpenRecentShortcutLabel } from '../../utils/workspaceShortcuts';
import { ShellIcon } from './ShellIcon';
import { toWorkbenchMenuEntries } from './workbenchUiAdapters';

interface ActivityBarProps {
  activeItem: ActivityBarItem | null;
  onSelectItem: (item: ActivityBarItem) => void;
  onOpenSettings?: () => void;
  hasWorkspace?: boolean;
  onOpenFolder?: () => void;
  onOpenWorkspacePicker?: () => void;
  onCloseWorkspace?: () => void;
  onDeleteWorkspace?: () => void;
}

/**
 * ActivityBar powered by `@discoveraniket/workbench-ui`'s `ActivityBar`,
 * `ActivityBarItem`, and portal-rendered `OverflowMenu`.
 */
export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeItem,
  onSelectItem,
  onOpenSettings,
  hasWorkspace = false,
  onOpenFolder,
  onOpenWorkspacePicker,
  onCloseWorkspace,
  onDeleteWorkspace,
}) => {
  const shortcutLabel = getOpenRecentShortcutLabel();

  const { top: topItems, bottom: bottomItems } = buildActivityBarItems({
    activeItem,
    onSelectItem,
    onOpenSettings,
  });

  const appMenuEntries = buildAppMenuEntries({
    hasWorkspace,
    shortcutLabel,
    onOpenFolder,
    onOpenWorkspacePicker,
    onCloseWorkspace,
    onDeleteWorkspace,
  });

  return (
    <WbActivityBar
      top={
        <>
          <OverflowMenu
            items={toWorkbenchMenuEntries(appMenuEntries)}
            label="Application Menu"
            placement="right-start"
            size="md"
            triggerIcon={<ShellIcon name="menu" className="w-4 h-4" />}
          />

          {topItems.map((item) => (
            <WbActivityBarItem
              key={item.id}
              icon={<ShellIcon name={item.icon} className="w-5 h-5" />}
              label={item.label}
              active={item.active}
              badge={item.badge}
              disabled={item.disabled}
              onClick={item.onClick}
            />
          ))}
        </>
      }
      bottom={bottomItems.map((item) => (
        <WbActivityBarItem
          key={item.id}
          icon={<ShellIcon name={item.icon} className="w-5 h-5" />}
          label={item.label}
          active={item.active}
          badge={item.badge}
          disabled={item.disabled}
          onClick={item.onClick}
        />
      ))}
    />
  );
};

export default ActivityBar;
