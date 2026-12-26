/**
 * Pure Status Bar contribution builders (left, center notification, right).
 * Zero React, JSX, Lucide, or CSS imports.
 */

import type { StatusBarNotificationState } from '../hooks/useStatusBarState';
import type { ShellStatusItem } from '../types/contributions';

export interface BuildStatusBarItemsOptions {
  folderName?: string;
  extractionTarget: string | null;
  activeModel: string;
  notification: StatusBarNotificationState | null;
  onOpenPapersSidebar: () => void;
  onOpenFullDataGrid: () => void;
  onOpenSettings: () => void;
  onNotificationClick: () => void;
}

export function buildStatusBarItems({
  folderName,
  extractionTarget,
  activeModel,
  notification,
  onOpenPapersSidebar,
  onOpenFullDataGrid,
  onOpenSettings,
  onNotificationClick,
}: BuildStatusBarItemsOptions): {
  left: ShellStatusItem[];
  center: ShellStatusItem | null;
  right: ShellStatusItem[];
} {
  const left: ShellStatusItem[] = [
    {
      id: 'workspace-folder',
      label: folderName || 'No Folder Open',
      tooltip: folderName
        ? `Workspace Folder: ${folderName}`
        : 'No Workspace Folder Open',
      icon: 'folder',
      iconTone: 'info',
      tone: 'default',
      onClick: onOpenPapersSidebar,
    },
  ];

  if (extractionTarget) {
    left.push({
      id: 'extraction-target',
      label: extractionTarget,
      tooltip: `Active Extraction Target: ${extractionTarget}`,
      icon: 'target',
      iconTone: 'accent',
      tone: 'accent',
      monospace: true,
      onClick: onOpenFullDataGrid,
    });
  }

  let center: ShellStatusItem | null = null;
  if (notification) {
    const isError = notification.kind === 'error';
    const isLoading = notification.kind === 'loading';
    center = {
      id: 'status-notification',
      label: notification.message,
      tooltip:
        notification.actionTarget === 'chat'
          ? 'Click to open Agent panel'
          : notification.actionTarget
            ? `Click to open ${notification.actionTarget}`
            : '',
      icon: isLoading ? 'loader' : isError ? 'alert-circle' : 'check',
      iconTone: isLoading ? 'muted' : isError ? 'danger' : 'accent',
      tone: isError ? 'danger' : 'default',
      spinning: isLoading,
      onClick: notification.actionTarget ? onNotificationClick : undefined,
    };
  }

  const right: ShellStatusItem[] = [
    {
      id: 'active-model',
      label: activeModel,
      tooltip: `Active Model: ${activeModel} (Click to configure)`,
      icon: activeModel.includes('gemini') ? 'sparkles' : 'cpu',
      iconTone: activeModel.includes('gemini') ? 'info' : 'warning',
      tone: 'muted',
      monospace: true,
      onClick: onOpenSettings,
    },
  ];

  return { left, center, right };
}
