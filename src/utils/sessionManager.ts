/**
 * Workspace Session State Manager
 * Handles persisting and restoring open tabs, active tab, sidebar/panel
 * states, and reader preferences across page reloads.
 */

import type { ActivityBarItem, MaximizedPane } from '../types/layout';
import type { ReaderViewFormat } from './paperReaderUtils';
import { savePortableSection } from '../services/workspaceStateService';

export function normalizeMaximizedPane(value: unknown): MaximizedPane {
  return value === 'bottomPanel' || value === 'secondarySideBar' ? value : null;
}

export interface PersistedTab {
  id: string;
  title: string;
  path?: string;
}

export interface WorkbenchLayoutState {
  isActivityBarVisible: boolean;
  isPrimarySidebarOpen: boolean;
  isSecondarySidebarOpen: boolean;
  isBottomPanelOpen: boolean;
  maximizedPane: MaximizedPane;
  activeActivityItem: ActivityBarItem;
  primaryWidth: number;
  secondaryWidth: number;
  panelHeight: number;
}

export const DEFAULT_WORKBENCH_LAYOUT: WorkbenchLayoutState = {
  isActivityBarVisible: true,
  isPrimarySidebarOpen: true,
  isSecondarySidebarOpen: true,
  isBottomPanelOpen: false,
  maximizedPane: null,
  activeActivityItem: 'explorer',
  primaryWidth: 260,
  secondaryWidth: 320,
  panelHeight: 160,
};

export interface WorkspaceSessionState {
  workspaceId: string;
  openTabs: PersistedTab[];
  activeTabId: string;
  activeActivityItem: ActivityBarItem;
  isPrimarySidebarOpen: boolean;
  primaryWidth: number;
  isSecondarySidebarOpen: boolean;
  secondaryWidth: number;
  isBottomPanelOpen: boolean;
  panelHeight: number;
  maximizedPane?: MaximizedPane;
  isActivityBarVisible?: boolean;
  preferredReaderFormat?: ReaderViewFormat;
  updatedAt: number;
}

const SESSION_PREFIX = 'litsift_session_';
const READER_FORMAT_KEY = 'litsift_preferred_reader_format';
const WORKBENCH_LAYOUT_KEY = 'litsift_workbench_layout';
const SHOW_WELCOME_ON_STARTUP_KEY = 'litsift_show_welcome_on_startup';
const SKIP_FORK_CONFIRM_KEY = 'litsift_skip_fork_confirm';

export function loadShowWelcomeOnStartup(): boolean {
  try {
    const raw = localStorage.getItem(SHOW_WELCOME_ON_STARTUP_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveShowWelcomeOnStartup(value: boolean): void {
  try {
    localStorage.setItem(SHOW_WELCOME_ON_STARTUP_KEY, String(value));
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function loadSkipForkConfirm(): boolean {
  try {
    const raw = localStorage.getItem(SKIP_FORK_CONFIRM_KEY);
    return raw === null ? false : raw === 'true';
  } catch {
    return false;
  }
}

export function saveSkipForkConfirm(value: boolean): void {
  try {
    localStorage.setItem(SKIP_FORK_CONFIRM_KEY, String(value));
  } catch {
    // ignore storage quota / privacy errors
  }
}

/**
 * Synchronously load workbench layout from localStorage with safe defaults.
 */
export function loadWorkbenchLayout(): WorkbenchLayoutState {
  try {
    const raw = localStorage.getItem(WORKBENCH_LAYOUT_KEY);
    if (!raw) return { ...DEFAULT_WORKBENCH_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<WorkbenchLayoutState>;
    return {
      isActivityBarVisible:
        typeof parsed.isActivityBarVisible === 'boolean'
          ? parsed.isActivityBarVisible
          : DEFAULT_WORKBENCH_LAYOUT.isActivityBarVisible,
      isPrimarySidebarOpen:
        typeof parsed.isPrimarySidebarOpen === 'boolean'
          ? parsed.isPrimarySidebarOpen
          : DEFAULT_WORKBENCH_LAYOUT.isPrimarySidebarOpen,
      isSecondarySidebarOpen:
        typeof parsed.isSecondarySidebarOpen === 'boolean'
          ? parsed.isSecondarySidebarOpen
          : DEFAULT_WORKBENCH_LAYOUT.isSecondarySidebarOpen,
      isBottomPanelOpen:
        typeof parsed.isBottomPanelOpen === 'boolean'
          ? parsed.isBottomPanelOpen
          : DEFAULT_WORKBENCH_LAYOUT.isBottomPanelOpen,
      maximizedPane: normalizeMaximizedPane(parsed.maximizedPane),
      activeActivityItem:
        parsed.activeActivityItem ||
        DEFAULT_WORKBENCH_LAYOUT.activeActivityItem,
      primaryWidth:
        typeof parsed.primaryWidth === 'number' &&
        parsed.primaryWidth >= 170 &&
        parsed.primaryWidth <= 600
          ? parsed.primaryWidth
          : DEFAULT_WORKBENCH_LAYOUT.primaryWidth,
      secondaryWidth:
        typeof parsed.secondaryWidth === 'number' &&
        parsed.secondaryWidth >= 200 &&
        parsed.secondaryWidth <= 800
          ? parsed.secondaryWidth
          : DEFAULT_WORKBENCH_LAYOUT.secondaryWidth,
      panelHeight:
        typeof parsed.panelHeight === 'number' &&
        parsed.panelHeight >= 80 &&
        parsed.panelHeight <= 600
          ? parsed.panelHeight
          : DEFAULT_WORKBENCH_LAYOUT.panelHeight,
    };
  } catch (err) {
    console.warn('Could not load workbench layout:', err);
    return { ...DEFAULT_WORKBENCH_LAYOUT };
  }
}

/**
 * Synchronously save workbench layout to localStorage.
 */
export function saveWorkbenchLayout(layout: WorkbenchLayoutState): void {
  try {
    localStorage.setItem(WORKBENCH_LAYOUT_KEY, JSON.stringify(layout));
  } catch (err) {
    console.warn('Could not save workbench layout:', err);
  }
}

/**
 * Save workspace session to localStorage.
 */
export function saveWorkspaceSession(session: WorkspaceSessionState): void {
  if (!session.workspaceId) return;
  try {
    const key = `${SESSION_PREFIX}${session.workspaceId}`;
    localStorage.setItem(key, JSON.stringify(session));
  } catch (err) {
    console.warn('Could not save workspace session:', err);
  }
}

/**
 * Load workspace session from localStorage.
 */
export function loadWorkspaceSession(
  workspaceId: string,
): WorkspaceSessionState | null {
  if (!workspaceId) return null;
  try {
    const key = `${SESSION_PREFIX}${workspaceId}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceSessionState;
    if (parsed && Array.isArray(parsed.openTabs)) {
      return parsed;
    }
  } catch (err) {
    console.warn('Could not load workspace session:', err);
  }
  return null;
}

/**
 * Clear a workspace session from localStorage.
 */
export function clearWorkspaceSession(workspaceId: string): void {
  if (!workspaceId) return;
  try {
    const key = `${SESSION_PREFIX}${workspaceId}`;
    localStorage.removeItem(key);
  } catch (err) {
    console.warn('Could not clear workspace session:', err);
  }
}

/**
 * Save globally preferred reader format.
 */
export function savePreferredReaderFormat(format: ReaderViewFormat): void {
  try {
    localStorage.setItem(READER_FORMAT_KEY, format);
    void savePortableSection('readerFormat', format).catch((err: unknown) =>
      console.warn('Could not save portable reader format:', err),
    );
  } catch (err) {
    console.warn('Could not save preferred reader format:', err);
  }
}

/**
 * Load globally preferred reader format.
 */
export function loadPreferredReaderFormat(): ReaderViewFormat | null {
  try {
    const format = localStorage.getItem(READER_FORMAT_KEY);
    if (
      format === 'reading' ||
      format === 'pdf' ||
      format === 'llm' ||
      format === 'json' ||
      format === 'source'
    ) {
      return format;
    }
  } catch (err) {
    console.warn('Could not load preferred reader format:', err);
  }
  return null;
}
