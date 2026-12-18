import type React from 'react';
import {
  Menu,
  Files,
  FileSearch,
  Table2,
  ArrowLeftRight,
  User,
  Settings,
} from 'lucide-react';
import type { ActivityBarItem } from '../../types/layout';

interface ActivityBarProps {
  activeItem: ActivityBarItem;
  onSelectItem: (item: ActivityBarItem) => void;
  onOpenSettings?: () => void;
}

export const ActivityBar: React.FC<ActivityBarProps> = ({
  activeItem,
  onSelectItem,
  onOpenSettings,
}) => {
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
          type="button"
          title="Application Menu"
          className="w-9 h-9 rounded-md flex items-center justify-center text-[#858585] hover:text-white hover:bg-[#383838]/60 transition-colors cursor-pointer"
        >
          <Menu className="w-4 h-4" />
        </button>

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
