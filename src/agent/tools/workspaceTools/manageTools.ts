import type { AgentTool } from '../registry';
import {
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  notifyWorkspaceFileChanged,
} from '../../../services/fileSystemService';

/**
 * 10. workspace_create_folder
 * Creates a new subfolder in the workspace directory.
 */
export const workspaceCreateFolderTool: AgentTool = {
  definition: {
    name: 'workspace_create_folder',
    description:
      'Creates a new subfolder in the workspace directory (including nested subfolders).',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description:
            'Relative path of the directory to create (e.g. "reports", "synthesis/2026").',
        },
      },
      required: ['path'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open.',
      };
    }

    const folderPath = String(args.path || '').trim();
    if (!folderPath) {
      return { success: false, error: 'Folder path cannot be empty.' };
    }

    try {
      const res = await createWorkspaceFolder(handle, folderPath);

      notifyWorkspaceFileChanged({
        action: 'create',
        path: res.relativePath,
        isDir: true,
        source: 'agent',
      });

      if (context?.onRefreshWorkspace) {
        try {
          await context.onRefreshWorkspace();
        } catch {}
      }

      return {
        success: true,
        path: res.relativePath,
        message: `Successfully created folder "${res.relativePath}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Error creating folder: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 11. workspace_delete_file
 * Removes a document or scratch file from disk with safeguards.
 */
export const workspaceDeleteFileTool: AgentTool = {
  definition: {
    name: 'workspace_delete_file',
    description:
      'Deletes a user file or scratch document from the workspace. Cannot delete protected system metadata, root, or .litsift directories.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative path of the file or folder to delete.',
        },
        recursive: {
          type: 'boolean',
          description:
            'If deleting a non-empty folder, whether to delete recursively (default false).',
        },
      },
      required: ['path'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open.',
      };
    }

    const targetPath = String(args.path || '').trim();
    if (!targetPath) {
      return { success: false, error: 'Target path cannot be empty.' };
    }

    const recursive = Boolean(args.recursive);

    try {
      await deleteWorkspaceFileOrFolder(handle, targetPath, { recursive });

      notifyWorkspaceFileChanged({
        action: 'delete',
        path: targetPath,
        source: 'agent',
      });

      if (context?.onRefreshWorkspace) {
        try {
          await context.onRefreshWorkspace();
        } catch {}
      }

      return {
        success: true,
        path: targetPath,
        message: `Successfully deleted "${targetPath}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Error deleting item: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
