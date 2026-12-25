import type React from 'react';
import { useRef, useState } from 'react';
import {
  Menu,
  Files,
  FileSearch,
  Table2,
  ArrowLeftRight,
  User,
  Settings,
  FolderOpen,
  History,
  Trash2,
  X,
} from 'lucide-react';
import type { ActivityBarItem } from '../../types/layout';
import { getOpenRecentShortcutLabel } from '../../utils/workspaceShortcuts';
import { FloatingMenu, MENU_ITEM_CLASS } from './FloatingMenu';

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
  const topNavItems: Array<{
    id: ActivityBarItem;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'explorer',
      label: 'Explorer (Ctrl+Shift+E)',
      icon: <Files className="w-5 h-5" />,
    },
    {
      id: 'paper-search',
      label: 'Paper Search (Open Access)',
      icon: <FileSearch className="w-5 h-5" />,
    },
    {
      id: 'data-grid',
      label: 'Data Grid (Experimental Matrix)',
      icon: <Table2 className="w-5 h-5" />,
    },
    {
      id: 'pdf-sync',
      label: 'PDF Sync (Markdown & JSON)',
      icon: <ArrowLeftRight className="w-5 h-5" />,
    },
  ];

  return (
    <aside className="w-12 bg-transparent border-r border-[#2b2b2b] flex flex-col justify-between items-center py-1 select-none z-20 flex-shrink-0 font-sans">
      {/* Top action icons with Hamburger Menu at very top */}
      <div className="flex flex-col items-center space-y-1 w-full">
        {/* Application Menu Button (Hamburger) */}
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
          <Menu className="w-4 h-4" />
        </button>

        <FloatingMenu
          isOpen={isMenuOpen}
          anchorRef={menuButtonRef}
          onClose={() => setIsMenuOpen(false)}
          align="right-start"
          ariaLabel="Application Menu"
        >
          <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#858585]">
            File
          </div>
          {onOpenFolder && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsMenuOpen(false);
                onOpenFolder();
              }}
              className={MENU_ITEM_CLASS}
            >
              <FolderOpen className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
              <span>Open Folder…</span>
            </button>
          )}
          {onOpenWorkspacePicker && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsMenuOpen(false);
                onOpenWorkspacePicker();
              }}
              className={MENU_ITEM_CLASS}
            >
              <History className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
              <span>Open Recent…</span>
              <span className="ml-auto pl-4 text-[10px] opacity-70">
                {shortcutLabel}
              </span>
            </button>
          )}
          <div className="my-1 border-t border-[#333333]" />
          {onCloseWorkspace && (
            <button
              type="button"
              role="menuitem"
              disabled={!hasWorkspace}
              onClick={() => {
                setIsMenuOpen(false);
                onCloseWorkspace();
              }}
              className={MENU_ITEM_CLASS}
            >
              <X className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
              <span>Close Workspace</span>
            </button>
          )}
          {onDeleteWorkspace && (
            <button
              type="button"
              role="menuitem"
              disabled={!hasWorkspace}
              onClick={() => {
                setIsMenuOpen(false);
                onDeleteWorkspace();
              }}
              className={`${MENU_ITEM_CLASS} text-[#f87171]`}
            >
              <Trash2 className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#f87171]" />
              <span>Delete Workspace…</span>
            </button>
          )}
        </FloatingMenu>

        {topNavItems.map((item) => {
          const isActive = activeItem === item.id;
          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectItem(item.id)}
              title={item.label}
              className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#383838] text-white shadow-sm'
                  : 'text-[#858585] hover:text-[#cccccc] hover:bg-[#383838]/50'
              }`}
            >
              {item.icon}
            </button>
          );
        })}
      </div>

      {/* Bottom action icons */}
      <div className="flex flex-col items-center space-y-1 w-full pb-1">
        <button
          type="button"
          title="Accounts"
          className="w-9 h-9 rounded-md flex items-center justify-center text-[#858585] hover:text-[#cccccc] hover:bg-[#383838]/50 transition-colors"
        >
          <User className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          title="Settings (Workbench Preferences)"
          className="w-9 h-9 rounded-md flex items-center justify-center text-[#858585] hover:text-[#cccccc] hover:bg-[#383838]/50 transition-colors cursor-pointer"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </aside>
  );
};

export default ActivityBar;
