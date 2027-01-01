/**
 * Workspace Perception and Management Tools for litsift.
 * Adheres to Atomic-First, flat schemas, constructive self-healing errors,
 * context economy, and defensive runtime input parsing.
 */

import type { AgentTool } from './registry';
import {
  scanWorkspaceFiles,
  readTextFileHandle,
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  notifyWorkspaceFileChanged,
} from '../../services/fileSystemService';
import {
  workspaceListFilesTool,
  workspaceReadFileTool,
} from './workspaceTools/readTools';
import {
  workspaceGetManifestTool,
  workspaceRenamePaperTool,
} from './workspaceTools/manifestTools';

export {
  workspaceListFilesTool,
  workspaceReadFileTool,
} from './workspaceTools/readTools';

export {
  workspaceGetManifestTool,
  workspaceRenamePaperTool,
} from './workspaceTools/manifestTools';

/**
 * 5. workspace_save_note
 * Creates or updates a markdown research synthesis, screening log, or note file.
 */
export const workspaceSaveNoteTool: AgentTool = {
  definition: {
    name: 'workspace_save_note',
    description:
      'Creates or overwrites a markdown note, synthesis summary, or review document in the workspace folder. Useful for saving literature summaries, screening conclusions, or executive reports.',
    parameters: {
      type: 'object',
      properties: {
        fileName: {
          type: 'string',
          description:
            'Filename for the note (e.g. "synthesis_summary.md", "screening_log.md"). Must end with .md or .txt.',
        },
        content: {
          type: 'string',
          description: 'The markdown text content to write to the note.',
        },
      },
      required: ['fileName', 'content'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    const rawName =
      typeof args.fileName === 'string' ? args.fileName.trim() : '';
    const content = typeof args.content === 'string' ? args.content : '';

    if (!rawName) {
      return {
        success: false,
        error: 'Missing required parameter "fileName".',
      };
    }

    // Strip path traversal and directory separators
    let cleanName = rawName.replace(/[/\\]/g, '').replace(/^[.]+/, '');
    if (
      !cleanName.toLowerCase().endsWith('.md') &&
      !cleanName.toLowerCase().endsWith('.txt')
    ) {
      cleanName = `${cleanName}.md`;
    }

    try {
      const fileHandle = await handle.getFileHandle(cleanName, {
        create: true,
      });
      const writable = await (
        fileHandle as unknown as {
          createWritable: () => Promise<{
            write: (data: string) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }
      ).createWritable();

      await writable.write(content);
      await writable.close();

      // Trigger automatic UI refresh if context hook is present
      if (context?.onRefreshWorkspace) {
        try {
          await context.onRefreshWorkspace();
        } catch {}
      }

      return {
        success: true,
        fileName: cleanName,
        bytesWritten: content.length,
        message: `Successfully saved note to "${cleanName}" in the workspace.`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to save note "${cleanName}": ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 7. workspace_create_file
 * Creates a new document, note, or artifact in the workspace.
 * Defaults to .md (markdown) if no extension is specified for agent co-authoring.
 */
export const workspaceCreateFileTool: AgentTool = {
  definition: {
    name: 'workspace_create_file',
    description:
      'Creates a new document, note, or artifact in the workspace. Defaults to .md (markdown) if no extension is specified. Automatically creates parent directories if needed.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description:
            'Relative path of the file to create (e.g. "synthesis_report.md", "notes/screening_criteria.md").',
        },
        content: {
          type: 'string',
          description:
            'Initial text content to write into the file (optional).',
        },
        overwrite: {
          type: 'boolean',
          description:
            'Whether to overwrite the file if it already exists (default false).',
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

    const filePath = String(args.path || '').trim();
    if (!filePath) {
      return { success: false, error: 'File path cannot be empty.' };
    }

    const initialContent = typeof args.content === 'string' ? args.content : '';
    const overwrite = Boolean(args.overwrite);

    try {
      const res = await createWorkspaceFile(handle, filePath, initialContent, {
        overwrite,
        defaultExtension: '.md',
      });

      notifyWorkspaceFileChanged({
        action: 'create',
        path: res.relativePath,
        isDir: false,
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
        name: res.name,
        message: `Successfully created file "${res.relativePath}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Error creating file: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 8. workspace_write_file
 * Overwrites or replaces complete content of an existing workspace file.
 */
export const workspaceWriteFileTool: AgentTool = {
  definition: {
    name: 'workspace_write_file',
    description:
      'Overwrites or replaces the complete content of an existing workspace file (or creates it if missing). Cannot overwrite internal system files like litsift.json.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description:
            'Relative path of the file to write (e.g. "synthesis.md", "notes/criteria.md").',
        },
        content: {
          type: 'string',
          description: 'Complete text content to write into the file.',
        },
      },
      required: ['path', 'content'],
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

    const filePath = String(args.path || '').trim();
    if (!filePath) {
      return { success: false, error: 'File path cannot be empty.' };
    }

    if (
      filePath.toLowerCase() === 'litsift.json' ||
      filePath.toLowerCase().startsWith('.litsift')
    ) {
      return {
        success: false,
        error:
          'Permission denied: Cannot overwrite protected system metadata via workspace_write_file.',
      };
    }

    const content =
      typeof args.content === 'string'
        ? args.content
        : String(args.content ?? '');

    try {
      const res = await createWorkspaceFile(handle, filePath, content, {
        overwrite: true,
        defaultExtension: '.md',
      });

      notifyWorkspaceFileChanged({
        action: 'write',
        path: res.relativePath,
        isDir: false,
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
        bytesWritten: content.length,
        message: `Successfully wrote ${content.length} characters to "${res.relativePath}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Error writing file: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 9. workspace_append_file
 * Appends text content to an existing file in the workspace.
 */
export const workspaceAppendFileTool: AgentTool = {
  definition: {
    name: 'workspace_append_file',
    description:
      'Appends text content or new sections to an existing file in the workspace (or creates it if not found). Ideal for co-authoring summaries and incremental notes.',
    parameters: {
      type: 'object',
      properties: {
        path: {
          type: 'string',
          description: 'Relative path of the file to append to.',
        },
        content: {
          type: 'string',
          description: 'Content to append to the end of the file.',
        },
        addNewline: {
          type: 'boolean',
          description:
            'Whether to ensure a newline precedes the appended content (default true).',
        },
      },
      required: ['path', 'content'],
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

    const filePath = String(args.path || '').trim();
    if (!filePath) {
      return { success: false, error: 'File path cannot be empty.' };
    }

    if (
      filePath.toLowerCase() === 'litsift.json' ||
      filePath.toLowerCase().startsWith('.litsift')
    ) {
      return {
        success: false,
        error: 'Permission denied: Cannot modify protected system files.',
      };
    }

    const contentToAppend =
      typeof args.content === 'string'
        ? args.content
        : String(args.content ?? '');
    const addNewline = args.addNewline !== false;

    try {
      const files = await scanWorkspaceFiles(handle);
      const normalizedTarget = filePath.replace(/\\/g, '/').toLowerCase();
      const existingFile = files.find(
        (f) =>
          f.kind === 'file' &&
          f.relativePath.replace(/\\/g, '/').toLowerCase() === normalizedTarget,
      );

      let existingText = '';
      if (existingFile?.handle && existingFile.handle.kind === 'file') {
        try {
          existingText = await readTextFileHandle(
            existingFile.handle as FileSystemFileHandle,
          );
        } catch {
          existingText = '';
        }
      }

      let combined = existingText;
      if (combined.length > 0 && addNewline && !combined.endsWith('\n')) {
        combined += '\n\n';
      }
      combined += contentToAppend;

      const res = await createWorkspaceFile(handle, filePath, combined, {
        overwrite: true,
        defaultExtension: '.md',
      });

      notifyWorkspaceFileChanged({
        action: 'write',
        path: res.relativePath,
        isDir: false,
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
        appendedLength: contentToAppend.length,
        totalLength: combined.length,
        message: `Successfully appended ${contentToAppend.length} characters to "${res.relativePath}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Error appending to file: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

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
