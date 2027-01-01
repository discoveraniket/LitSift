import type { AgentTool } from '../registry';
import {
  paperGetMetadataTool,
  paperReadFullContextTool,
} from './metadataAndContextTools';
import {
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
} from './sectionTools';
import {
  paperGetTriageStatusTool,
  paperUpdateTriageStatusTool,
} from './triageTools';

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
