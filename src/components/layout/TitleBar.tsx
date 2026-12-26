import type React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  PanelLeft,
  PanelBottom,
  PanelRight,
  Search,
} from 'lucide-react';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import { getOpenRecentShortcutLabel } from '../../utils/workspaceShortcuts';

export interface TitleBarProps {
  folderName?: string;
  showPrimarySideBar: boolean;
  showBottomPanel: boolean;
  showSecondarySideBar: boolean;
  onTogglePrimarySideBar: () => void;
  onToggleBottomPanel: () => void;
  onToggleSecondarySideBar: () => void;
  onOpenWorkspacePicker?: () => void;
}

/**
 * Pure presentation TitleBar shaped 1:1 to `vs-ui`'s `TitleBarControlsProps`
 * and `left` / `center` / `controls` structure.
 */
export const TitleBar: React.FC<TitleBarProps> = ({
  folderName,
  showPrimarySideBar,
  showBottomPanel,
  showSecondarySideBar,
  onTogglePrimarySideBar,
  onToggleBottomPanel,
  onToggleSecondarySideBar,
  onOpenWorkspacePicker,
}) => {
  const shortcutLabel = getOpenRecentShortcutLabel();

  const left = (
    <div className="flex items-center">
      <LitSiftLogo size={18} showText={false} />
    </div>
  );

  const center = (
    <div className="flex-1 max-w-[560px] mx-4 flex items-center justify-center space-x-2">
      {/* Navigation History: ← and → buttons */}
      <div className="flex items-center space-x-1 text-[#858585]">
        <button
          type="button"
          title="Go Back (Alt+LeftArrow)"
          disabled
          className="p-1 text-[#555555] cursor-not-allowed rounded"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title="Go Forward (Alt+RightArrow)"
          disabled
          className="p-1 text-[#555555] cursor-not-allowed rounded"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Command Center / Switch Workspace Bar */}
      <button
        type="button"
        onClick={onOpenWorkspacePicker}
        title={`Switch Workspace / Open Recent (${shortcutLabel})`}
        className="flex-1 max-w-[460px] flex items-center justify-center bg-[#2b2b2b] hover:bg-[#333333] border border-[#3c3c3c] rounded px-3 py-1 cursor-pointer transition-colors group"
      >
        <Search className="w-3.5 h-3.5 text-[#858585] group-hover:text-[#cccccc] mr-2 flex-shrink-0" />
        <span className="text-[11px] text-[#9d9d9d] group-hover:text-[#cccccc] truncate">
          {folderName
            ? `${folderName} (${shortcutLabel})`
            : `Open Recent Workspace (${shortcutLabel})`}
        </span>
      </button>
    </div>
  );

  const controls = (
    <div className="flex items-center space-x-0.5 text-[#858585]">
      <button
        type="button"
        onClick={onTogglePrimarySideBar}
        title="Toggle Primary Side Bar (Ctrl+B)"
        className={`p-1 rounded transition-colors ${
          showPrimarySideBar
            ? 'text-white bg-[#333333]'
            : 'hover:text-[#cccccc] hover:bg-[#2a2d2e]'
        }`}
      >
        <PanelLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleBottomPanel}
        title="Toggle Bottom Panel (Ctrl+J)"
        className={`p-1 rounded transition-colors ${
          showBottomPanel
            ? 'text-white bg-[#333333]'
            : 'hover:text-[#cccccc] hover:bg-[#2a2d2e]'
        }`}
      >
        <PanelBottom className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleSecondarySideBar}
        title="Toggle Secondary Side Bar (Ctrl+Alt+B)"
        className={`p-1 rounded transition-colors ${
          showSecondarySideBar
            ? 'text-white bg-[#333333]'
            : 'hover:text-[#cccccc] hover:bg-[#2a2d2e]'
        }`}
      >
        <PanelRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  return (
    <header className="h-[35px] bg-[#1f1f1f] flex items-center justify-between px-3 text-xs text-[#cccccc] select-none z-30 flex-shrink-0 font-sans">
      {left}
      {center}
      {controls}
    </header>
  );
};

export default TitleBar;
