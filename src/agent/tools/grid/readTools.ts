import type { AgentTool } from '../registry';
import { loadActiveGridState } from '../../../services/gridStateService';
import { projectGridRowsForLlm } from '../../../utils/gridRowProjection';
import {
  resolveSchemaContract,
  describeContract,
} from '../../../services/schemaContractService';
import { parseTabularText } from '../../../utils/csvGridParser';
import { agentLogger } from '../../telemetry/logger';

type DirectoryHandleWithEntries = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<FileSystemFileHandle>;
};

/**
 * 1. grid_get_schema
 * Inspects active matrix title, column definitions, and row count.
 */
export const gridGetSchemaTool: AgentTool = {
  definition: {
    name: 'grid_get_schema',
    description:
      'Retrieves the active workspace data grid title, total row count, and list of defined columns (column id, name, data type, and isMetadata flag). Essential for understanding what columns exist before querying or inserting data.',
    parameters: {
      type: 'object',
      properties: {
        targetFilePath: {
          type: 'string',
          description:
            'Optional relative path to a specific CSV/TSV file in the workspace to inspect instead of the default active grid.',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    try {
      const handle = context?.workspaceDirHandle;
      if (handle && args?.targetFilePath) {
        try {
          const targetPath = String(args.targetFilePath);
          const fileHandle = await (
            handle as DirectoryHandleWithEntries
          ).getFileHandle(targetPath);
          const file = await fileHandle.getFile();
          const text = await file.text();
          const parsed = parseTabularText(text, targetPath);
          return {
            success: true,
            title: targetPath,
            filePath: targetPath,
            totalColumns: parsed.columns.length,
            totalRows: parsed.gridRows.length,
            columns: parsed.columns.map((c) => ({
              id: c.id,
              name: c.name,
              type: c.type,
              isMetadata: Boolean(c.isMetadata),
            })),
          };
        } catch (fErr) {
          agentLogger.warn(
            'gridTools',
            `Could not inspect requested file ${args.targetFilePath}:`,
            fErr,
          );
        }
      }

      const state = loadActiveGridState();
      const contract = resolveSchemaContract(state);
      return {
        success: true,
        title: state.title,
        filePath: state.filePath,
        totalColumns: state.columns.length,
        totalRows: state.rows.length,
        rowKey: contract.rowKey,
        granularityMode: contract.granularityMode || 'per_combination',
        schemaContract: describeContract(contract),
        columns: state.columns.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
          isMetadata: Boolean(c.isMetadata),
        })),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to load grid schema: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 2. grid_get_rows
 * Queries rows with optional paper DOI or title filter and pagination.
 */
export const gridGetRowsTool: AgentTool = {
  definition: {
    name: 'grid_get_rows',
    description:
      'Queries observation rows from the active data grid with optional filtering by paper DOI or title, and pagination. Useful for checking existing extractions, verifying data, or identifying row IDs for editing or deletion.',
    parameters: {
      type: 'object',
      properties: {
        filterByDoi: {
          type: 'string',
          description:
            'Optional Article DOI to filter rows by (case-insensitive substring).',
        },
        filterByPaper: {
          type: 'string',
          description:
            'Optional paper title or filename to filter rows by (case-insensitive substring).',
        },
        limit: {
          type: 'number',
          description: 'Maximum rows to return (default 20, max 100).',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset index (default 0).',
        },
        includeQuotes: {
          type: 'boolean',
          description:
            'Include compact verbatim provenance quotes under `_quotes` (default true). Set false for lightweight ID/value scans.',
        },
      },
      required: [],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      let matched = state.rows;

      if (typeof args.filterByDoi === 'string' && args.filterByDoi.trim()) {
        const doiQuery = args.filterByDoi.trim().toLowerCase();
        matched = matched.filter((r) =>
          Object.values(r).some(
            (v) => typeof v === 'string' && v.toLowerCase().includes(doiQuery),
          ),
        );
      }

      if (typeof args.filterByPaper === 'string' && args.filterByPaper.trim()) {
        const paperQuery = args.filterByPaper.trim().toLowerCase();
        matched = matched.filter((r) =>
          Object.values(r).some(
            (v) =>
              typeof v === 'string' && v.toLowerCase().includes(paperQuery),
          ),
        );
      }

      const limit =
        typeof args.limit === 'number'
          ? Math.max(1, Math.min(args.limit, 100))
          : 20;
      const offset =
        typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;
      const includeQuotes =
        typeof args.includeQuotes === 'boolean' ? args.includeQuotes : true;
      const sliced = matched.slice(offset, offset + limit);

      return {
        success: true,
        title: state.title,
        totalMatching: matched.length,
        offset,
        limit,
        hasMore: offset + limit < matched.length,
        rows: projectGridRowsForLlm(sliced, state.columns, { includeQuotes }),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to query grid rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
