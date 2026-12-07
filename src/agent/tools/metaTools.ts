/**
 * Meta-Tools and Tool Suite Definitions for LitSift2.
 * Enables on-demand tool discovery for local and open-weight models,
 * reducing prompt context from ~6.6k to ~420 tokens.
 */

import { AgentTool } from './registry';
import { ToolDefinition } from '../../types/agent';

export type ToolSuiteId = 'workspace' | 'paper' | 'grid' | 'ui';

export interface ToolSuiteMeta {
  id: ToolSuiteId;
  name: string;
  description: string;
  toolNames: string[];
}

export const TOOL_SUITES: Record<ToolSuiteId, ToolSuiteMeta> = {
  workspace: {
    id: 'workspace',
    name: 'Workspace Management',
    description: 'Inspect, read, create, write, rename, and manage files in the research workspace directory.',
    toolNames: [
      'workspace_get_status',
      'workspace_get_manifest',
      'workspace_list_files',
      'workspace_read_file',
      'workspace_save_note',
      'workspace_rename_paper',
      'workspace_create_file',
      'workspace_write_file',
      'workspace_append_file',
      'workspace_create_folder',
      'workspace_delete_file',
    ],
  },
  paper: {
    id: 'paper',
    name: 'Paper Reading & Analysis',
    description: 'Inspect paper metadata, read sections, search full text, and check paper triage status.',
    toolNames: [
      'paper_get_metadata',
      'paper_list_sections',
      'paper_read_section',
      'paper_search_text',
      'paper_read_full_context',
      'paper_update_triage_status',
      'paper_get_triage_status',
    ],
  },
  grid: {
    id: 'grid',
    name: 'Data Grid & Structured Extraction',
    description: 'Extract document data into tables, insert/update/merge rows and columns, and query grid schema.',
    toolNames: [
      'grid_get_schema',
      'grid_get_rows',
      'grid_add_columns',
      'grid_insert_rows',
      'grid_update_cell',
      'grid_delete_rows',
      'grid_clear',
      'grid_split_rows',
      'grid_merge_rows',
      'grid_merge_columns',
      'grid_delete_columns',
      'extract_structured_rows',
    ],
  },
  ui: {
    id: 'ui',
    name: 'UI & Active Tab',
    description: 'Inspect the currently active/open editor tab (e.g. which PDF or file the user is viewing) and navigate workbench panels and sidebars.',
    toolNames: ['ui_navigate', 'ui_get_active_tab'],
  },
};

export const LOAD_TOOL_SUITE_TOOL: AgentTool = {
  definition: {
    name: 'load_tool_suite',
    description:
      'Load specific tool suites into the active execution environment when you need to interact with workspace files, read papers, or modify tabular data grids. Available suites: "workspace", "paper", "grid", "ui".',
    parameters: {
      type: 'object',
      properties: {
        suites: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['workspace', 'paper', 'grid', 'ui'],
          },
          description:
            'One or more tool suite names to load into the execution context (e.g. ["paper", "grid"]).',
        },
      },
      required: ['suites'],
    },
  },
  execute: (args: Record<string, unknown>) => {
    const rawSuites = Array.isArray(args.suites) ? args.suites : [args.suites].filter(Boolean);
    const validSuites: ToolSuiteId[] = rawSuites
      .map((s) => String(s).toLowerCase().trim() as ToolSuiteId)
      .filter((s) => s in TOOL_SUITES);

    if (validSuites.length === 0) {
      return {
        success: false,
        loadedSuites: [],
        message: 'No valid suites specified. Choose from: workspace, paper, grid, ui.',
      };
    }

    const toolNames = Array.from(new Set(validSuites.flatMap((s) => TOOL_SUITES[s].toolNames)));

    return {
      success: true,
      loadedSuites: validSuites,
      unlockedToolsCount: toolNames.length,
      availableTools: toolNames,
      message: `Successfully loaded tool suites: ${validSuites.join(', ')}. ${toolNames.length} tools are now active and ready for invocation in the next step.`,
    };
  },
};

export const META_TOOLS: AgentTool[] = [LOAD_TOOL_SUITE_TOOL];

/**
 * Resolves the full ToolDefinitions corresponding to a list of suite IDs from a tool collection.
 */
export function filterToolsBySuites(
  suiteIds: ToolSuiteId[],
  availableTools: ToolDefinition[]
): ToolDefinition[] {
  const allowedNames = new Set(suiteIds.flatMap((id) => TOOL_SUITES[id]?.toolNames || []));
  return availableTools.filter((t) => allowedNames.has(t.name));
}
