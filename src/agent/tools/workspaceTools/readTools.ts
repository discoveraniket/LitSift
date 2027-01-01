import type { AgentTool } from '../registry';
import {
  readTextFileHandle,
  scanWorkspaceFiles,
} from '../../../services/fileSystemService';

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
        error:
          'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const filterType =
        typeof args.filter === 'string' ? args.filter.toLowerCase() : 'all';
      const limit =
        typeof args.limit === 'number'
          ? Math.max(1, Math.min(args.limit, 100))
          : 25;
      const offset =
        typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;

      const scanned = await scanWorkspaceFiles(handle);
      const filesOnly = scanned.filter((item) => item.kind === 'file');

      const filtered = filesOnly.filter((item) => {
        const name = item.name.toLowerCase();
        if (filterType === 'pdf') return name.endsWith('.pdf');
        if (filterType === 'markdown') return name.endsWith('.md');
        if (filterType === 'grid') return name.endsWith('.csv');
        if (filterType === 'notes')
          return name.endsWith('.md') || name.endsWith('.txt');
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
          description:
            'Relative path of the text file to read (e.g. "notes.md", "README.md", "matrix.csv").',
        },
        maxLines: {
          type: 'number',
          description:
            'Maximum lines of text to return to conserve tokens (default 100).',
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
        error:
          'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    const rawPath =
      typeof args.filePath === 'string' ? args.filePath.trim() : '';
    if (!rawPath) {
      return {
        success: false,
        error:
          'Missing required parameter "filePath". Please specify the relative path of the file to read.',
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

    const maxLines =
      typeof args.maxLines === 'number'
        ? Math.max(1, Math.min(args.maxLines, 500))
        : 100;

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
      const returnedText = isTruncated
        ? lines.slice(0, maxLines).join('\n')
        : text;

      return {
        success: true,
        filePath: normalized,
        totalLines: lines.length,
        returnedLines: isTruncated ? maxLines : lines.length,
        isTruncated,
        content: returnedText,
        ...(isTruncated
          ? {
              note: `Content was truncated at ${maxLines} lines out of ${lines.length}. Increase maxLines if more lines are needed.`,
            }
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
          candidates.length > 0
            ? ` Available text files: [${candidates.join(', ')}].`
            : ''
        }`,
      };
    }
  },
};
