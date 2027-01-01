import type { AgentTool } from '../registry';
import { getPaperFileBase } from '../../../utils/paperReaderUtils';
import {
  batchSetPaperStatus,
  getAllPaperStatuses,
  type PaperTriageStatus,
} from '../../../services/paperTriageService';

/**
 * Agent Tool to update the triage status of one or more papers.
 */
export const paperUpdateTriageStatusTool: AgentTool = {
  definition: {
    name: 'paper_update_triage_status',
    description:
      'Update the triage status (pending, done, review, deleted) of one or multiple papers in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        paperIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of paper IDs, filenames, or file bases to update.',
        },
        status: {
          type: 'string',
          enum: ['pending', 'done', 'review', 'deleted'],
          description: 'New triage status to assign.',
        },
      },
      required: ['paperIds', 'status'],
    },
  },
  async execute(args, context) {
    const handle =
      context?.workspaceDirHandle || context?.workspaceDirectoryHandle;
    const workspaceId =
      context?.workspaceId || context?.activeTab?.id || 'default_ws';
    const paperIds = Array.isArray(args.paperIds)
      ? (args.paperIds as string[])
      : [];
    const status = args.status as PaperTriageStatus;

    if (paperIds.length === 0) {
      return { success: false, error: 'paperIds array cannot be empty.' };
    }
    if (!['pending', 'done', 'review', 'deleted'].includes(status)) {
      return {
        success: false,
        error: `Invalid status "${status}". Allowed: pending, done, review, deleted.`,
      };
    }

    const fileBases = paperIds.map((p) => getPaperFileBase(p));
    const changes = await batchSetPaperStatus(
      workspaceId,
      fileBases,
      status,
      handle,
    );

    return {
      success: true,
      updatedCount: changes.length,
      assignedStatus: status,
      affectedPapers: fileBases,
    };
  },
};

/**
 * Agent Tool to retrieve paper triage statuses in the workspace.
 */
export const paperGetTriageStatusTool: AgentTool = {
  definition: {
    name: 'paper_get_triage_status',
    description:
      'Retrieve the current triage status of papers in the workspace, optionally filtering by status.',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'pending', 'done', 'review', 'deleted'],
          description: 'Status filter (default: "all").',
        },
      },
    },
  },
  async execute(args, context) {
    const workspaceId =
      context?.workspaceId || context?.activeTab?.id || 'default_ws';
    const filter = (
      typeof args.status === 'string' ? args.status.toLowerCase() : 'all'
    ) as string;
    const allStatuses = getAllPaperStatuses(workspaceId);

    const filtered: Record<string, PaperTriageStatus> = {};
    for (const [fileBase, st] of Object.entries(allStatuses)) {
      if (filter === 'all' || st === filter) {
        filtered[fileBase] = st;
      }
    }

    return {
      success: true,
      filter,
      totalCount: Object.keys(filtered).length,
      triage: filtered,
    };
  },
};
