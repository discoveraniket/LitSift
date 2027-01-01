import type { AgentTool } from '../registry';
import {
  readOrCreateWorkspaceManifest,
  renamePaperWithCascade,
} from '../../../services/fileSystemService';
import { getPaperFileBase } from '../../../utils/paperReaderUtils';
import {
  getPaperStatus,
  type PaperTriageStatus,
} from '../../../services/paperTriageService';

/**
 * 1. workspace_get_manifest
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
          description:
            'Filter papers by triage status in the workspace (default: "all"). Useful for finding papers waiting for extraction ("pending").',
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
        error:
          'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const workspaceId =
        context?.workspaceId || context?.activeTab?.id || 'default_ws';
      const triageFilter = (
        typeof args.triageStatus === 'string'
          ? args.triageStatus.toLowerCase()
          : 'all'
      ) as string;
      const limit =
        typeof args.limit === 'number'
          ? Math.max(1, Math.min(args.limit, 100))
          : 50;
      const offset =
        typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;

      const manifest = await readOrCreateWorkspaceManifest(handle);
      const allPapers = Object.values(manifest.papers || {});

      // Enrich papers with triage status and apply filter
      const enriched = allPapers.map((p) => {
        const fileBase = getPaperFileBase(p.pdfPath || p.id);
        const triageStatus: PaperTriageStatus = getPaperStatus(
          workspaceId,
          fileBase,
        );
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

      const filtered =
        triageFilter === 'all'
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
          description:
            'New desired filename for the PDF (e.g. "Author2024_Topic.pdf"). Must end with .pdf.',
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
        error:
          'No active workspace directory is open. Please prompt the user to open a workspace folder first.',
      };
    }

    const currentName =
      typeof args.currentPdfName === 'string' ? args.currentPdfName.trim() : '';
    const newName =
      typeof args.newPdfName === 'string' ? args.newPdfName.trim() : '';

    if (!currentName || !newName) {
      return {
        success: false,
        error:
          'Both "currentPdfName" and "newPdfName" parameters are required.',
      };
    }

    if (
      !currentName.toLowerCase().endsWith('.pdf') ||
      !newName.toLowerCase().endsWith('.pdf')
    ) {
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
            availablePdfs.length > 0
              ? ` Available PDFs in manifest: [${availablePdfs.join(', ')}].`
              : ''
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
