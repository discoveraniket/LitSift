import type { AgentTool } from '../registry';
import { workspaceListFilesTool, workspaceReadFileTool } from './readTools';
import {
  workspaceGetManifestTool,
  workspaceRenamePaperTool,
} from './manifestTools';
import {
  workspaceAppendFileTool,
  workspaceCreateFileTool,
  workspaceSaveNoteTool,
  workspaceWriteFileTool,
} from './fileWriteTools';
import {
  workspaceCreateFolderTool,
  workspaceDeleteFileTool,
} from './manageTools';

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
