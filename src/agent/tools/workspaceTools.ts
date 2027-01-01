/**
 * Workspace Perception and Management Tools for litsift.
 * Adheres to Atomic-First, flat schemas, constructive self-healing errors,
 * context economy, and defensive runtime input parsing.
 */

import type { AgentTool } from './registry';
import {
  workspaceListFilesTool,
  workspaceReadFileTool,
} from './workspaceTools/readTools';
import {
  workspaceGetManifestTool,
  workspaceRenamePaperTool,
} from './workspaceTools/manifestTools';
import {
  workspaceAppendFileTool,
  workspaceCreateFileTool,
  workspaceSaveNoteTool,
  workspaceWriteFileTool,
} from './workspaceTools/fileWriteTools';
import {
  workspaceCreateFolderTool,
  workspaceDeleteFileTool,
} from './workspaceTools/manageTools';

export {
  workspaceListFilesTool,
  workspaceReadFileTool,
} from './workspaceTools/readTools';

export {
  workspaceGetManifestTool,
  workspaceRenamePaperTool,
} from './workspaceTools/manifestTools';

export {
  workspaceAppendFileTool,
  workspaceCreateFileTool,
  workspaceSaveNoteTool,
  workspaceWriteFileTool,
} from './workspaceTools/fileWriteTools';

export {
  workspaceCreateFolderTool,
  workspaceDeleteFileTool,
} from './workspaceTools/manageTools';

/**
 * All Workspace Perception & Management tools for registration.
 */
export const WORKSPACE_TOOLS: AgentTool[] = [
  workspaceGetManifestTool,
  workspaceListFilesTool,
  workspaceReadFileTool,
  workspaceSaveNoteTool,
  workspaceRenamePaperTool,
  workspaceCreateFileTool,
  workspaceWriteFileTool,
  workspaceAppendFileTool,
  workspaceCreateFolderTool,
  workspaceDeleteFileTool,
];
