/**
 * Workspace Session State Manager
 * Handles persisting and restoring open tabs, active tab, sidebar/panel
 * states, and reader preferences across page reloads.
 */

import { ActivityBarItem } from '../types/layout';
import { ReaderViewFormat } from './paperReaderUtils';

export interface PersistedTab {
  id: string;
  title: string;
  path?: string;
}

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
  preferredReaderFormat?: ReaderViewFormat;
  updatedAt: number;
}

const SESSION_PREFIX = 'litsift2_session_';
const READER_FORMAT_KEY = 'litsift2_preferred_reader_format';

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
export function loadWorkspaceSession(workspaceId: string): WorkspaceSessionState | null {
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
    if (format === 'reading' || format === 'pdf' || format === 'llm' || format === 'json' || format === 'source') {
      return format;
    }
  } catch (err) {
    console.warn('Could not load preferred reader format:', err);
  }
  return null;
}
