/**
 * UI & Workbench Navigation Tools for LitSift2.
 * Allows the agent to explicitly focus or reveal specific panels, sidebars,
 * and workspaces (e.g. bottom data grid, telemetry console, full spreadsheet)
 * in response to user requests.
 */

import type { AgentTool } from './registry';

export type WorkbenchNavigationTarget =
  | 'bottom_data_grid'
  | 'bottom_output'
  | 'full_data_grid'
  | 'search_sidebar'
  | 'papers_sidebar'
  | 'close_bottom_panel';

export const uiNavigateTool: AgentTool = {
  definition: {
    name: 'ui_navigate',
    description:
      'Brings specific workbench panels or workspaces into user view. Use when the user asks to see, open, or focus a specific panel or workspace (such as the bottom data grid, telemetry logs, full spreadsheet, or search sidebar).',
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          description:
            'The workbench panel or view to focus. Allowed values: "bottom_data_grid" (open bottom panel on Data Grid tab), "bottom_output" (open bottom panel on Output/telemetry logs), "full_data_grid" (switch central workspace to full-screen spreadsheet), "search_sidebar" (open search in primary sidebar), "papers_sidebar" (open papers list in primary sidebar), "close_bottom_panel" (close bottom panel).',
        },
      },
      required: ['target'],
    },
  },
  execute: async (args) => {
    const rawTarget = typeof args?.target === 'string' ? args.target.trim().toLowerCase() : '';

    let normalizedTarget: WorkbenchNavigationTarget | null = null;
    if (
      rawTarget === 'bottom_data_grid' ||
      rawTarget === 'bottom_output' ||
      rawTarget === 'full_data_grid' ||
      rawTarget === 'search_sidebar' ||
      rawTarget === 'papers_sidebar' ||
      rawTarget === 'close_bottom_panel'
    ) {
      normalizedTarget = rawTarget as WorkbenchNavigationTarget;
    } else if (
      rawTarget.includes('grid') &&
      (rawTarget.includes('bottom') || rawTarget.includes('panel') || rawTarget === 'data_grid' || rawTarget === 'grid')
    ) {
      normalizedTarget = 'bottom_data_grid';
    } else if (
      rawTarget.includes('output') ||
      rawTarget.includes('log') ||
      rawTarget.includes('telemetry') ||
      rawTarget.includes('console')
    ) {
      normalizedTarget = 'bottom_output';
    } else if (
      rawTarget.includes('full') ||
      rawTarget.includes('workspace') ||
      rawTarget.includes('sheet') ||
      rawTarget.includes('spreadsheet')
    ) {
      normalizedTarget = 'full_data_grid';
    } else if (rawTarget.includes('search')) {
      normalizedTarget = 'search_sidebar';
    } else if (rawTarget.includes('paper') || rawTarget.includes('corpus') || rawTarget.includes('file')) {
      normalizedTarget = 'papers_sidebar';
    } else if (rawTarget.includes('close') || rawTarget.includes('hide')) {
      normalizedTarget = 'close_bottom_panel';
    }

    if (!normalizedTarget) {
      return {
        success: false,
        error: `Unknown navigation target "${args?.target}". Valid targets are: "bottom_data_grid", "bottom_output", "full_data_grid", "search_sidebar", "papers_sidebar", "close_bottom_panel".`,
      };
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('litsift-workbench-navigate', {
          detail: { target: normalizedTarget },
        })
      );
    }

    return {
      success: true,
      target: normalizedTarget,
      message: `Navigated workbench view to "${normalizedTarget}".`,
    };
  },
};

export interface ActiveTabSnapshot {
  id: string;
  title: string;
  type: string;
  filePath?: string;
  paperId?: string;
  openTabs: Array<{ id: string; title: string; type: string }>;
}

let currentActiveTabSnapshot: ActiveTabSnapshot | null = null;

export function setActiveTabSnapshot(snapshot: ActiveTabSnapshot | null): void {
  currentActiveTabSnapshot = snapshot;
}

export function getActiveTabSnapshot(): ActiveTabSnapshot | null {
  return currentActiveTabSnapshot;
}

export const uiGetActiveTabTool: AgentTool = {
  definition: {
    name: 'ui_get_active_tab',
    description:
      'Returns information about the tab the user is currently viewing in the central editor (id, title, type, filePath, paperId, and list of open tabs). Use this when the user asks about "this paper", "the current PDF", "what I am viewing", or "the open tab".',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  execute: async () => {
    if (!currentActiveTabSnapshot) {
      return {
        success: false,
        error: 'No active tab state is currently available.',
      };
    }

    return {
      success: true,
      activeTab: currentActiveTabSnapshot,
    };
  },
};

export const UI_TOOLS: AgentTool[] = [uiNavigateTool, uiGetActiveTabTool];
