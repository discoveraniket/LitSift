/**
 * Workspace Perception and Management Tools for LitSift2.
 * Adheres to Atomic-First, flat schemas, constructive self-healing errors,
 * context economy, and defensive runtime input parsing.
 */

import type { AgentTool } from './registry';
import {
  readOrCreateWorkspaceManifest,
  scanWorkspaceFiles,
  readTextFileHandle,
  renamePaperWithCascade,
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  notifyWorkspaceFileChanged,
} from '../../services/fileSystemService';
import { getPaperFileBase } from '../../utils/paperReaderUtils';
import { getPaperStatus, type PaperTriageStatus } from '../../services/paperTriageService';

/**
 * 1. workspace_get_status
 * Fast, lightweight snapshot of active project, counts, and focused paper tab.
 */
export const workspaceGetStatusTool: AgentTool = {
  definition: {
    name: 'workspace_get_status',
    description:
      'Retrieves a lightweight environment snapshot including project name, whether a folder is open, total indexed papers, and currently focused paper tab in the editor (title, fileBase, DOI). Do NOT use this tool to inspect all papers; use workspace_get_manifest instead.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  execute: async (_args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: true,
        isOpen: false,
        message: 'No active workspace directory is currently open. The researcher is on the Welcome landing screen.',
      };
    }

    try {
      const manifest = await readOrCreateWorkspaceManifest(handle);
      const papers = Object.values(manifest.papers || {});
      const activePaper = context?.activePaperContext
        ? {
            title: context.activePaperContext.title,
            fileBase: context.activePaperContext.fileBase,
            doi: context.activePaperContext.doi,
          }
        : null;

      return {
        success: true,
        isOpen: true,
        projectName: manifest.name || handle.name,
        totalIndexedPapers: papers.length,
        activePaperTab: activePaper,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Could not read workspace status: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 2. workspace_get_manifest
 * Returns canonical literature catalog from litsift.json with pagination and field projection.
 */
export const workspaceGetManifestTool: AgentTool = {
  definition: {
    name: 'workspace_get_manifest',
    description:
      'Retrieves the canonical catalog of registered papers from litsift.json, including paper IDs, titles, DOIs, publication years, file paths, and triage status. Supports filtering by triageStatus ("pending", "done", "review", "deleted") and pagination via limit and offset. Do NOT use this tool to read paper text; use paper_read_section or paper_get_metadata instead.',
    parameters: {
      type: 'object',
      properties: {
        triageStatus: {
          type: 'string',
          enum: ['all', 'pending', 'done', 'review', 'deleted'],
          description: 'Filter papers by triage status in the workspace (default: "all"). Useful for finding papers waiting for extraction ("pending").',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of papers to return (default 50).',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset index (default 0).',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const workspaceId = context?.workspaceId || context?.activeTab?.id || 'default_ws';
      const triageFilter = (typeof args.triageStatus === 'string' ? args.triageStatus.toLowerCase() : 'all') as string;
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(args.limit, 100)) : 50;
      const offset = typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;

      const manifest = await readOrCreateWorkspaceManifest(handle);
      const allPapers = Object.values(manifest.papers || {});

      // Enrich papers with triage status and apply filter
      const enriched = allPapers.map((p) => {
        const fileBase = getPaperFileBase(p.pdfPath || p.id);
        const triageStatus: PaperTriageStatus = getPaperStatus(workspaceId, fileBase);
        return {
          id: p.id,
          fileBase,
          title: p.title || p.pdfPath,
          doi: p.doi,
          year: p.year,
          pdfPath: p.pdfPath,
          mdPath: p.mdPath,
          hasMarkdown: Boolean(p.mdPath),
          triageStatus,
        };
      });

      const filtered = triageFilter === 'all'
        ? enriched
        : enriched.filter((p) => p.triageStatus === triageFilter);

      const sliced = filtered.slice(offset, offset + limit);

      return {
        success: true,
        projectName: manifest.name || handle.name,
        totalPapers: allPapers.length,
        filteredCount: filtered.length,
        triageFilter,
        offset,
        limit,
        hasMore: offset + limit < filtered.length,
        papers: sliced,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to read workspace manifest: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 3. workspace_list_files
 * Scans actual disk files with filtering and pagination.
 */
export const workspaceListFilesTool: AgentTool = {
  definition: {
    name: 'workspace_list_files',
    description:
      'Scans the physical workspace directory to list files on disk (PDFs, Markdown notes, CSV data grids, JSON schemas). Useful for finding unindexed files or user notes. Do NOT use this tool to read file contents; use workspace_read_file instead.',
    parameters: {
      type: 'object',
      properties: {
        filter: {
          type: 'string',
          enum: ['all', 'pdf', 'markdown', 'grid', 'notes'],
          description:
            'Filter files by type: "pdf" for .pdf, "markdown" for .md, "grid" for .csv, "notes" for .md and .txt, or "all" for all files.',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of files to return (default 25).',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset index (default 0).',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const filterType = typeof args.filter === 'string' ? args.filter.toLowerCase() : 'all';
      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(args.limit, 100)) : 25;
      const offset = typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;

      const scanned = await scanWorkspaceFiles(handle);
      const filesOnly = scanned.filter((item) => item.kind === 'file');

      const filtered = filesOnly.filter((item) => {
        const name = item.name.toLowerCase();
        if (filterType === 'pdf') return name.endsWith('.pdf');
        if (filterType === 'markdown') return name.endsWith('.md');
        if (filterType === 'grid') return name.endsWith('.csv');
        if (filterType === 'notes') return name.endsWith('.md') || name.endsWith('.txt');
        return true;
      });

      const sliced = filtered.slice(offset, offset + limit).map((f) => ({
        name: f.name,
        relativePath: f.relativePath,
        sizeBytes: f.size,
      }));

      return {
        success: true,
        filter: filterType,
        totalMatching: filtered.length,
        offset,
        limit,
        hasMore: offset + limit < filtered.length,
        files: sliced,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to scan workspace files: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 4. workspace_read_file
 * Reads raw text from arbitrary project markdown notes, CSVs, or text files with defensive bounds.
 */
export const workspaceReadFileTool: AgentTool = {
  definition: {
    name: 'workspace_read_file',
    description:
      'Reads the text content of a markdown note, CSV data file, or text document in the workspace folder. Path must be relative to the workspace root (e.g. "notes.md", "criteria.txt", "data.csv"). Do NOT use this tool to read academic papers; use paper_read_section or paper_get_metadata instead.',
    parameters: {
      type: 'object',
      properties: {
        filePath: {
          type: 'string',
          description: 'Relative path of the text file to read (e.g. "notes.md", "README.md", "matrix.csv").',
        },
        maxLines: {
          type: 'number',
          description: 'Maximum lines of text to return to conserve tokens (default 100).',
        },
      },
      required: ['filePath'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    const rawPath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
    if (!rawPath) {
      return {
        success: false,
        error: 'Missing required parameter "filePath". Please specify the relative path of the file to read.',
      };
    }

    // Defensive path sanitation
    const normalized = rawPath.replace(/^[./\\]+/, '').replace(/\\/g, '/');
    if (normalized.includes('..')) {
      return {
        success: false,
        error: 'Path traversal ("..") is not allowed.',
      };
    }

    if (normalized.toLowerCase().endsWith('.pdf')) {
      return {
        success: false,
        error: `Cannot read binary PDF "${rawPath}" as text. To inspect an academic paper, use paper_read_section or paper_get_metadata.`,
      };
    }

    const maxLines = typeof args.maxLines === 'number' ? Math.max(1, Math.min(args.maxLines, 500)) : 100;

    try {
      // Traverse subdirectories if needed
      const parts = normalized.split('/').filter(Boolean);
      let currentDir: FileSystemDirectoryHandle = handle;

      for (let i = 0; i < parts.length - 1; i++) {
        currentDir = await currentDir.getDirectoryHandle(parts[i]);
      }

      const fileName = parts[parts.length - 1];
      const fileHandle = await currentDir.getFileHandle(fileName);
      const text = await readTextFileHandle(fileHandle);
      const lines = text.split(/\r?\n/);

      const isTruncated = lines.length > maxLines;
      const returnedText = isTruncated ? lines.slice(0, maxLines).join('\n') : text;

      return {
        success: true,
        filePath: normalized,
        totalLines: lines.length,
        returnedLines: isTruncated ? maxLines : lines.length,
        isTruncated,
        content: returnedText,
        ...(isTruncated
          ? { note: `Content was truncated at ${maxLines} lines out of ${lines.length}. Increase maxLines if more lines are needed.` }
          : {}),
      };
    } catch {
      // Collect available text files for self-healing error message
      let candidates: string[] = [];
      try {
        const scanned = await scanWorkspaceFiles(handle);
        candidates = scanned
          .filter((f) => f.kind === 'file' && !f.name.endsWith('.pdf'))
          .map((f) => f.relativePath)
          .slice(0, 8);
      } catch {}

      return {
        success: false,
        error: `File "${rawPath}" was not found in the workspace.${
          candidates.length > 0 ? ` Available text files: [${candidates.join(', ')}].` : ''
        }`,
      };
    }
  },
};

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
          description: 'Filename for the note (e.g. "synthesis_summary.md", "screening_log.md"). Must end with .md or .txt.',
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
        error: 'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    let rawName = typeof args.fileName === 'string' ? args.fileName.trim() : '';
    const content = typeof args.content === 'string' ? args.content : '';

    if (!rawName) {
      return {
        success: false,
        error: 'Missing required parameter "fileName".',
      };
    }

    // Strip path traversal and directory separators
    let cleanName = rawName.replace(/[/\\]/g, '').replace(/^[.]+/, '');
    if (!cleanName.toLowerCase().endsWith('.md') && !cleanName.toLowerCase().endsWith('.txt')) {
      cleanName = `${cleanName}.md`;
    }

    try {
      const fileHandle = await handle.getFileHandle(cleanName, { create: true });
      const writable = await (fileHandle as unknown as {
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }).createWritable();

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
 * 6. workspace_rename_paper
 * Renames a paper PDF with automatic cascade synchronization to companion markdown and litsift.json.
 */
export const workspaceRenamePaperTool: AgentTool = {
  definition: {
    name: 'workspace_rename_paper',
    description:
      'Renames a paper PDF in the workspace (e.g. "1-s2.0-S123.pdf" -> "Smith2024_PhageTherapy.pdf"). Automatically cascades to rename its companion Markdown file in markdown/ and updates litsift.json while preserving canonical IDs.',
    parameters: {
      type: 'object',
      properties: {
        currentPdfName: {
          type: 'string',
          description: 'Current filename of the PDF (e.g. "old_paper.pdf").',
        },
        newPdfName: {
          type: 'string',
          description: 'New desired filename for the PDF (e.g. "Author2024_Topic.pdf"). Must end with .pdf.',
        },
      },
      required: ['currentPdfName', 'newPdfName'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    const currentName = typeof args.currentPdfName === 'string' ? args.currentPdfName.trim() : '';
    const newName = typeof args.newPdfName === 'string' ? args.newPdfName.trim() : '';

    if (!currentName || !newName) {
      return {
        success: false,
        error: 'Both "currentPdfName" and "newPdfName" parameters are required.',
      };
    }

    if (!currentName.toLowerCase().endsWith('.pdf') || !newName.toLowerCase().endsWith('.pdf')) {
      return {
        success: false,
        error: 'Both currentPdfName and newPdfName must end with ".pdf".',
      };
    }

    try {
      const res = await renamePaperWithCascade(handle, currentName, newName);
      if (!res.success) {
        // Collect candidate PDFs from manifest for self-healing message
        let availablePdfs: string[] = [];
        try {
          const manifest = await readOrCreateWorkspaceManifest(handle);
          availablePdfs = Object.values(manifest.papers || {})
            .map((p) => p.pdfPath)
            .slice(0, 6);
        } catch {}

        return {
          success: false,
          error: `Could not rename "${currentName}": ${res.error || 'File not found'}.${
            availablePdfs.length > 0 ? ` Available PDFs in manifest: [${availablePdfs.join(', ')}].` : ''
          }`,
        };
      }

      // Trigger automatic UI refresh if context hook is present
      if (context?.onRefreshWorkspace) {
        try {
          await context.onRefreshWorkspace();
        } catch {}
      }

      return {
        success: true,
        oldPdfName: currentName,
        newPdfName: res.newPdfName,
        newMdName: res.newMdName,
        message: `Successfully renamed paper to "${res.newPdfName}" and synchronized companion files.`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Unexpected error renaming paper: ${err instanceof Error ? err.message : String(err)}`,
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
          description: 'Relative path of the file to create (e.g. "synthesis_report.md", "notes/screening_criteria.md").',
        },
        content: {
          type: 'string',
          description: 'Initial text content to write into the file (optional).',
        },
        overwrite: {
          type: 'boolean',
          description: 'Whether to overwrite the file if it already exists (default false).',
        },
      },
      required: ['path'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return { success: false, error: 'No active workspace directory is open.' };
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
          description: 'Relative path of the file to write (e.g. "synthesis.md", "notes/criteria.md").',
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
      return { success: false, error: 'No active workspace directory is open.' };
    }

    const filePath = String(args.path || '').trim();
    if (!filePath) {
      return { success: false, error: 'File path cannot be empty.' };
    }

    if (filePath.toLowerCase() === 'litsift.json' || filePath.toLowerCase().startsWith('.litsift')) {
      return {
        success: false,
        error: 'Permission denied: Cannot overwrite protected system metadata via workspace_write_file.',
      };
    }

    const content = typeof args.content === 'string' ? args.content : String(args.content ?? '');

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
          description: 'Whether to ensure a newline precedes the appended content (default true).',
        },
      },
      required: ['path', 'content'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return { success: false, error: 'No active workspace directory is open.' };
    }

    const filePath = String(args.path || '').trim();
    if (!filePath) {
      return { success: false, error: 'File path cannot be empty.' };
    }

    if (filePath.toLowerCase() === 'litsift.json' || filePath.toLowerCase().startsWith('.litsift')) {
      return {
        success: false,
        error: 'Permission denied: Cannot modify protected system files.',
      };
    }

    const contentToAppend = typeof args.content === 'string' ? args.content : String(args.content ?? '');
    const addNewline = args.addNewline !== false;

    try {
      const files = await scanWorkspaceFiles(handle);
      const normalizedTarget = filePath.replace(/\\/g, '/').toLowerCase();
      const existingFile = files.find(
        (f) => f.kind === 'file' && f.relativePath.replace(/\\/g, '/').toLowerCase() === normalizedTarget
      );

      let existingText = '';
      if (existingFile && existingFile.handle && existingFile.handle.kind === 'file') {
        try {
          existingText = await readTextFileHandle(existingFile.handle as FileSystemFileHandle);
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
          description: 'Relative path of the directory to create (e.g. "reports", "synthesis/2026").',
        },
      },
      required: ['path'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return { success: false, error: 'No active workspace directory is open.' };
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
          description: 'If deleting a non-empty folder, whether to delete recursively (default false).',
        },
      },
      required: ['path'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return { success: false, error: 'No active workspace directory is open.' };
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
  workspaceGetStatusTool,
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
