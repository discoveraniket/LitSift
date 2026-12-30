/**
 * Data Grid & Tabular Extraction Tools for litsift.
 * Adheres to Atomic-First, reactive state persistence via gridStateService,
 * paper provenance linking, constructive self-healing errors, and row pruning.
 */

import type { AgentTool } from './registry';
import {
  buildRejectedSummary,
  extractStructuredRowsTool,
  REJECTED_DIAGNOSTICS_CAP,
} from './structuredExtractionTool';
export {
  buildRejectedSummary,
  extractStructuredRowsTool,
  REJECTED_DIAGNOSTICS_CAP,
};

import { gridGetSchemaTool, gridGetRowsTool } from './grid/readTools';
export { gridGetSchemaTool, gridGetRowsTool };

import { gridInsertRowsTool } from './grid/insertRowsTool';
export { gridInsertRowsTool };

import {
  gridAddColumnsTool,
  gridMergeColumnsTool,
  gridDeleteColumnsTool,
} from './grid/columnTools';
export { gridAddColumnsTool, gridMergeColumnsTool, gridDeleteColumnsTool };

import {
  gridUpdateCellTool,
  gridDeleteRowsTool,
} from './grid/rowMutationTools';
export { gridUpdateCellTool, gridDeleteRowsTool };

import {
  gridClearTool,
  gridSplitRowsTool,
  gridMergeRowsTool,
} from './grid/tableTransformTools';
export { gridClearTool, gridSplitRowsTool, gridMergeRowsTool };

/**
 * All Data Grid & Tabular Extraction tools for registration.
 */
export const GRID_TOOLS: AgentTool[] = [
  gridGetSchemaTool,
  gridGetRowsTool,
  gridAddColumnsTool,
  gridInsertRowsTool,
  gridUpdateCellTool,
  gridDeleteRowsTool,
  gridClearTool,
  gridSplitRowsTool,
  gridMergeRowsTool,
  extractStructuredRowsTool,
];
