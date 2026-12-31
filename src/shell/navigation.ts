/**
 * Pure navigation & chrome control contribution builders
 * (ActivityBar, TitleBar controls, and PrimarySideBar header config).
 * Zero React, JSX, Lucide, or CSS imports.
 */

import type {
  ShellActivityItem,
  ShellHeaderAction,
} from '../types/contributions';
import type { ActivityBarItem } from '../types/layout';

export interface BuildActivityBarItemsOptions {
  activeItem: ActivityBarItem | null;
  onSelectItem: (item: ActivityBarItem) => void;
  onOpenSettings?: () => void;
}

export function buildActivityBarItems({
  activeItem,
  onSelectItem,
  onOpenSettings,
}: BuildActivityBarItemsOptions): {
  top: ShellActivityItem[];
  bottom: ShellActivityItem[];
} {
  return {
    top: [
      {
        id: 'explorer',
        label: 'Explorer (Ctrl+Shift+E)',
        icon: 'files',
        active: activeItem === 'explorer',
        onClick: () => onSelectItem('explorer'),
      },
      {
        id: 'paper-search',
        label: 'Paper Search (Open Access)',
        icon: 'file-search',
        active: activeItem === 'paper-search',
        onClick: () => onSelectItem('paper-search'),
      },
      {
        id: 'data-grid',
        label: 'Data Grid (Experimental Matrix)',
        icon: 'table-2',
        active: activeItem === 'data-grid',
        onClick: () => onSelectItem('data-grid'),
      },
      {
        id: 'pdf-sync',
        label: 'PDF Sync (Markdown & JSON)',
        icon: 'arrow-left-right',
        active: activeItem === 'pdf-sync',
        onClick: () => onSelectItem('pdf-sync'),
      },
    ],
    bottom: [
      {
        id: 'accounts',
        label: 'Accounts',
        icon: 'user',
      },
      {
        id: 'settings',
        label: 'Settings (Workbench Preferences)',
        icon: 'settings',
        onClick: onOpenSettings,
      },
    ],
  };
}

export interface BuildTitleBarControlsOptions {
  showPrimarySideBar: boolean;
  showBottomPanel: boolean;
  showSecondarySideBar: boolean;
  onTogglePrimarySideBar: () => void;
  onToggleBottomPanel: () => void;
  onToggleSecondarySideBar: () => void;
}

export function buildTitleBarControls({
  showPrimarySideBar,
  showBottomPanel,
  showSecondarySideBar,
  onTogglePrimarySideBar,
  onToggleBottomPanel,
  onToggleSecondarySideBar,
}: BuildTitleBarControlsOptions): {
  history: ShellHeaderAction[];
  toggles: ShellHeaderAction[];
} {
  return {
    history: [
      {
        id: 'go-back',
        label: 'Go Back (Alt+LeftArrow)',
        icon: 'arrow-left',
        disabled: true,
      },
      {
        id: 'go-forward',
        label: 'Go Forward (Alt+RightArrow)',
        icon: 'arrow-right',
        disabled: true,
      },
    ],
    toggles: [
      {
        id: 'toggle-primary-sidebar',
        label: 'Toggle Primary Side Bar (Ctrl+B)',
        icon: 'panel-left',
        active: showPrimarySideBar,
        onClick: onTogglePrimarySideBar,
      },
      {
        id: 'toggle-bottom-panel',
        label: 'Toggle Bottom Panel (Ctrl+J)',
        icon: 'panel-bottom',
        active: showBottomPanel,
        onClick: onToggleBottomPanel,
      },
      {
        id: 'toggle-secondary-sidebar',
        label: 'Toggle Secondary Side Bar (Ctrl+Alt+B)',
        icon: 'panel-right',
        active: showSecondarySideBar,
        onClick: onToggleSecondarySideBar,
      },
    ],
  };
}

export interface GetSideBarHeaderConfigOptions {
  activeView: ActivityBarItem;
  workspaceName?: string;
  hasWorkspace: boolean;
  onCreateMatrix: () => void;
  onPickPdfSync: () => void;
  onScanPdfSync: () => void;
  onRefreshExplorer?: () => void;
}

export function getSideBarHeaderConfig({
  activeView,
  workspaceName,
  hasWorkspace,
  onCreateMatrix,
  onPickPdfSync,
  onScanPdfSync,
  onRefreshExplorer,
}: GetSideBarHeaderConfigOptions): {
  title: string;
  doubleClickRename: boolean;
  actions: ShellHeaderAction[];
} {
  let title = 'Side Bar';
  switch (activeView) {
    case 'explorer':
      title = hasWorkspace && workspaceName ? workspaceName : 'Explorer';
      break;
    case 'paper-search':
      title = 'Paper Search';
      break;
    case 'data-grid':
      title = hasWorkspace && workspaceName ? workspaceName : 'Tables';
      break;
    case 'pdf-sync':
      title = 'PDF Sync';
      break;
  }

  const actions: ShellHeaderAction[] = [];

  if (activeView === 'data-grid') {
    actions.push({
      id: 'create-matrix',
      label: 'Create new matrix',
      icon: 'plus',
      onClick: onCreateMatrix,
    });
  }

  if (activeView === 'pdf-sync' && hasWorkspace) {
    actions.push(
      {
        id: 'pdf-sync-pick',
        label: 'Import MinerU .zip or .md',
        icon: 'plus',
        onClick: onPickPdfSync,
      },
      {
        id: 'pdf-sync-scan',
        label: 'Rescan workspace .zip bundles',
        icon: 'refresh',
        onClick: onScanPdfSync,
      },
    );
  }

  if (activeView === 'explorer' && hasWorkspace && onRefreshExplorer) {
    actions.push({
      id: 'refresh-explorer',
      label: 'Refresh Explorer',
      icon: 'refresh',
      onClick: onRefreshExplorer,
    });
  }

  return {
    title,
    doubleClickRename: activeView === 'explorer' && hasWorkspace,
    actions,
  };
}
