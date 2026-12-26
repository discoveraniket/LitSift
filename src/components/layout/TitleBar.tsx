import type React from 'react';
import { TitleBarControls } from '@discoveraniket/workbench-ui';
import { buildTitleBarControls } from '../../shell/navigation';
import { getOpenRecentShortcutLabel } from '../../utils/workspaceShortcuts';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import { ShellIcon } from './ShellIcon';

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
 * TitleBar powered by `@discoveraniket/workbench-ui`'s `TitleBarControls`
 * and pure `buildTitleBarControls` descriptors.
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
  const { history } = buildTitleBarControls({
    showPrimarySideBar,
    showBottomPanel,
    showSecondarySideBar,
    onTogglePrimarySideBar,
    onToggleBottomPanel,
    onToggleSecondarySideBar,
  });

  return (
    <div className="w-full h-full flex items-center justify-between px-3 text-xs text-[var(--vs-fg-primary)] select-none font-sans">
      <div className="flex items-center">
        <LitSiftLogo size={18} showText={false} />
      </div>

      <div className="flex-1 max-w-[560px] mx-4 flex items-center justify-center space-x-2">
        <div className="flex items-center space-x-1 text-[var(--vs-fg-muted)]">
          {history.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.label}
              disabled={item.disabled}
              onClick={item.onClick}
              className="p-1 opacity-40 cursor-not-allowed rounded"
            >
              <ShellIcon name={item.icon} className="w-3.5 h-3.5" />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenWorkspacePicker}
          title={`Switch Workspace / Open Recent (${shortcutLabel})`}
          className="flex-1 max-w-[460px] flex items-center justify-center bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-subtle)] rounded-[var(--vs-radius-md)] px-3 py-1 cursor-pointer transition-colors group"
        >
          <ShellIcon
            name="search"
            className="w-3.5 h-3.5 text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-primary)] mr-2 flex-shrink-0"
          />
          <span className="text-[11px] text-[var(--vs-fg-muted)] group-hover:text-[var(--vs-fg-primary)] truncate">
            {folderName
              ? `${folderName} (${shortcutLabel})`
              : `Open Recent Workspace (${shortcutLabel})`}
          </span>
        </button>
      </div>

      <TitleBarControls
        showPrimarySideBar={showPrimarySideBar}
        primaryToggleLabel="Toggle Primary Side Bar (Ctrl+B)"
        onTogglePrimarySideBar={onTogglePrimarySideBar}
        showBottomPanel={showBottomPanel}
        bottomToggleLabel="Toggle Bottom Panel (Ctrl+J)"
        onToggleBottomPanel={onToggleBottomPanel}
        showSecondarySideBar={showSecondarySideBar}
        secondaryToggleLabel="Toggle Secondary Side Bar (Ctrl+Alt+B)"
        onToggleSecondarySideBar={onToggleSecondarySideBar}
      />
    </div>
  );
};

export default TitleBar;
