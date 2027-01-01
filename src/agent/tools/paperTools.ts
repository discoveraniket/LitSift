/**
 * Paper Reading and Section Inspection Tools for litsift.
 * Adheres to Atomic-First, active tab fallback, constructive self-healing errors,
 * token budgeting, and defensive runtime parsing.
 */

import type { AgentTool } from './registry';
import {
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
} from './paperTools/sectionTools';
import {
  paperGetTriageStatusTool,
  paperUpdateTriageStatusTool,
} from './paperTools/triageTools';
import {
  paperGetMetadataTool,
  paperReadFullContextTool,
} from './paperTools/metadataAndContextTools';

export {
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
} from './paperTools/sectionTools';

export {
  paperGetTriageStatusTool,
  paperUpdateTriageStatusTool,
} from './paperTools/triageTools';

export {
  paperGetMetadataTool,
  paperReadFullContextTool,
} from './paperTools/metadataAndContextTools';

/**
 * All Paper Reading, Section Inspection & Triage tools.
 */
export const PAPER_TOOLS: AgentTool[] = [
  paperGetMetadataTool,
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
  paperReadFullContextTool,
  paperUpdateTriageStatusTool,
  paperGetTriageStatusTool,
];
