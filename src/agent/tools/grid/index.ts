/**
 * Assembles and exports GRID_TOOLS in exact 12-item order.
 */

import type { AgentTool } from '../registry';
import { extractStructuredRowsTool } from '../structuredExtractionTool';
import { gridGetSchemaTool, gridGetRowsTool } from './readTools';
import { gridInsertRowsTool } from './insertRowsTool';
import {
  gridAddColumnsTool,
  gridMergeColumnsTool,
  gridDeleteColumnsTool,
} from './columnTools';
import { gridUpdateCellTool, gridDeleteRowsTool } from './rowMutationTools';
import {
  gridClearTool,
  gridSplitRowsTool,
  gridMergeRowsTool,
} from './tableTransformTools';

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
  gridMergeColumnsTool,
  gridDeleteColumnsTool,
  extractStructuredRowsTool,
];
