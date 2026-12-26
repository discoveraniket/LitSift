import type React from 'react';
import { useRef, useState } from 'react';
import { buildAppMenuEntries } from '../../shell/menus';
import { buildActivityBarItems } from '../../shell/navigation';
import type { ActivityBarItem } from '../../types/layout';
import { getOpenRecentShortcutLabel } from '../../utils/workspaceShortcuts';
import { FloatingMenu } from './FloatingMenu';
import { MenuList } from './MenuList';
import { ShellIcon } from './ShellIcon';

interface ActivityBarProps {
  activeItem: ActivityBarItem;
  onSelectItem: (item: ActivityBarItem) => void;
  onOpenSettings?: () => void;
  hasWorkspace?: boolean;
  onOpenFolder?: () => void;
  onOpenWorkspacePicker?: () => void;
  onCloseWorkspace?: () => void;
  onDeleteWorkspace?: () => void;
}

/**
 * Pure presentation ActivityBar consuming `buildActivityBarItems` and
 * `buildAppMenuEntries`, shaped 1:1 to `vs-ui`'s `top` / `bottom` slot contract.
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
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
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

  const top = (
    <div className="flex flex-col items-center space-y-1 w-full">
      <button
        ref={menuButtonRef}
        type="button"
        title="Application Menu"
        aria-expanded={isMenuOpen}
        aria-haspopup="menu"
        onClick={() => setIsMenuOpen((prev) => !prev)}
        className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
          isMenuOpen
            ? 'bg-[#383838] text-white'
            : 'text-[#858585] hover:text-white hover:bg-[#383838]/60'
        }`}
      >
        <ShellIcon name="menu" className="w-4 h-4" />
      </button>

      <FloatingMenu
        isOpen={isMenuOpen}
        anchorRef={menuButtonRef}
        onClose={() => setIsMenuOpen(false)}
        align="right-start"
        ariaLabel="Application Menu"
      >
        <MenuList
          entries={appMenuEntries}
          onClose={() => setIsMenuOpen(false)}
        />
      </FloatingMenu>

      {topItems.map((item) => (
        <button
          type="button"
          key={item.id}
          onClick={item.onClick}
          disabled={item.disabled}
          title={item.label}
          className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer relative ${
            item.active
              ? 'bg-[#383838] text-white shadow-sm'
              : 'text-[#858585] hover:text-[#cccccc] hover:bg-[#383838]/50'
          }`}
        >
          <ShellIcon name={item.icon} className="w-5 h-5" />
          {item.badge !== undefined && item.badge !== '' && (
            <span className="absolute top-1 right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#007acc] text-[9px] leading-[14px] text-white text-center font-medium">
              {item.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );

  const bottom = (
    <div className="flex flex-col items-center space-y-1 w-full pb-1">
      {bottomItems.map((item) => (
        <button
          type="button"
          key={item.id}
          onClick={item.onClick}
          disabled={item.disabled}
          title={item.label}
          className={`w-9 h-9 rounded-md flex items-center justify-center text-[#858585] hover:text-[#cccccc] hover:bg-[#383838]/50 transition-colors ${
            item.onClick ? 'cursor-pointer' : ''
          }`}
        >
          <ShellIcon name={item.icon} className="w-5 h-5" />
        </button>
      ))}
    </div>
  );

  return (
    <aside className="w-12 bg-transparent border-r border-[#2b2b2b] flex flex-col justify-between items-center py-1 select-none z-20 flex-shrink-0 font-sans">
      {top}
      {bottom}
    </aside>
  );
};

export default ActivityBar;
