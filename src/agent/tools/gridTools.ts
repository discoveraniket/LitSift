/**
 * Data Grid & Tabular Extraction Tools for litsift.
 * Adheres to Atomic-First, reactive state persistence via gridStateService,
 * paper provenance linking, constructive self-healing errors, and row pruning.
 */

import type { AgentTool } from './registry';
import {
  buildRejectedSummary,
  extractStructuredRowsTool,
  REJECTED_DIAGNOSTICS_CAP,
} from './structuredExtractionTool';
export {
  buildRejectedSummary,
  extractStructuredRowsTool,
  REJECTED_DIAGNOSTICS_CAP,
};
import {
  loadActiveGridState,
  saveActiveGridState,
  type GridColumn,
  type ActiveGridState,
} from '../../services/gridStateService';
import { splitRows, mergeRows } from '../../utils/gridOperations';
import { revealBottomDataGrid } from './grid/helpers';

import { gridGetSchemaTool, gridGetRowsTool } from './grid/readTools';
export { gridGetSchemaTool, gridGetRowsTool };

import { gridInsertRowsTool } from './grid/insertRowsTool';
export { gridInsertRowsTool };

import {
  gridAddColumnsTool,
  gridMergeColumnsTool,
  gridDeleteColumnsTool,
} from './grid/columnTools';
export { gridAddColumnsTool, gridMergeColumnsTool, gridDeleteColumnsTool };

import {
  gridUpdateCellTool,
  gridDeleteRowsTool,
} from './grid/rowMutationTools';
export { gridUpdateCellTool, gridDeleteRowsTool };

/**
 * 7. grid_clear
 * Resets or clears the active data grid, optionally initializing a fresh matrix with custom columns.
 */
export const gridClearTool: AgentTool = {
  definition: {
    name: 'grid_clear',
    description:
      'Resets or clears the active data grid. Can clear rows only or completely initialize a brand new matrix with a custom file title and starting columns. For research matrices, "Article DOI" is automatically prepended as the lead provenance column unless standaloneTable is true.',
    parameters: {
      type: 'object',
      properties: {
        newTitle: {
          type: 'string',
          description:
            'Optional title for the new grid file (e.g. "Phage_Therapy_Matrix.csv"). Must end with .csv.',
        },
        initialColumns: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional array of initial column names to start the new matrix with (e.g. ["Article DOI", "Paper Title", "Host Strain", "Burst Size"]).',
        },
        clearRowsOnly: {
          type: 'boolean',
          description:
            'If true, keeps existing columns and only removes all data rows (default false).',
        },
        standaloneTable: {
          type: 'boolean',
          description:
            'Set to true ONLY if the user explicitly requests a standalone table without paper provenance or Article DOI (e.g. "create a standalone table without paper metadata"). For all research matrices and paper extraction tables, leave this false so Article DOI is automatically included as the lead column.',
        },
      },
      required: [],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      const clearRowsOnly = Boolean(args.clearRowsOnly);

      if (clearRowsOnly) {
        const newState: ActiveGridState = {
          ...state,
          rows: [],
        };
        saveActiveGridState(newState, {
          description: 'Agent: Clear rows',
          source: 'agent',
        });
        revealBottomDataGrid();
        return {
          success: true,
          title: newState.title,
          totalColumns: newState.columns.length,
          totalRows: 0,
          message:
            'Cleared all observation rows while preserving matrix columns.',
        };
      }

      let cleanTitle =
        typeof args.newTitle === 'string'
          ? args.newTitle.trim()
          : 'Untitled Grid.csv';
      if (!cleanTitle.toLowerCase().endsWith('.csv')) {
        cleanTitle = `${cleanTitle}.csv`;
      }

      const isStandalone = Boolean(args.standaloneTable || args.standalone);
      const initialCols = Array.isArray(args.initialColumns)
        ? args.initialColumns
        : [];
      const newColumns: GridColumn[] = [];

      // Unless explicitly requested as a standalone table, automatically prepend Article DOI if not already present
      const hasDoiCol = initialCols.some((c) =>
        String(c).toLowerCase().includes('doi'),
      );
      if (!isStandalone && !hasDoiCol) {
        newColumns.push({
          id: 'doi',
          name: 'Article DOI',
          type: 'doi',
          isMetadata: true,
        });
      }

      for (let i = 0; i < initialCols.length; i++) {
        const name = String(initialCols[i]).trim();
        if (!name) continue;

        const isDoi = name.toLowerCase().includes('doi');
        const isTitle = name.toLowerCase().includes('title');

        newColumns.push({
          id: isDoi
            ? 'doi'
            : isTitle
              ? 'title'
              : `col_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
          name,
          type: isDoi ? 'doi' : 'text',
          isMetadata: isDoi || isTitle,
        });
      }

      const newState: ActiveGridState = {
        title: cleanTitle,
        columns: newColumns,
        rows: [],
      };

      saveActiveGridState(newState, {
        description: `Agent: Initialize table (${cleanTitle})`,
        source: 'agent',
      });
      revealBottomDataGrid();

      return {
        success: true,
        title: cleanTitle,
        totalColumns: newColumns.length,
        columns: newColumns.map((c) => c.name),
        totalRows: 0,
        message: `Successfully initialized fresh grid "${cleanTitle}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to reset grid: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 8. grid_split_rows
 * Splits one or more observation rows into child sub-rows directly beneath each parent row.
 * Copies all metadata provenance columns and blanks extraction fields.
 */
export const gridSplitRowsTool: AgentTool = {
  definition: {
    name: 'grid_split_rows',
    description:
      'Splits one or more observation rows in the active data grid into child sub-rows directly beneath each parent row. Provenance metadata (Article DOI, Paper Title, Authors, Journal, Year) is automatically preserved, while extraction/experimental fields are blanked out for recording additional cohorts, sub-trials, or parameter sets from the same paper. Supports single or multiple row IDs. Do NOT use this tool to create observations for a brand-new paper; use grid_insert_rows instead.',
    parameters: {
      type: 'object',
      properties: {
        rowIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of one or more row IDs to split (e.g. ["row_1"] or ["row_1", "row_2"]). Can also accept a single string.',
        },
      },
      required: ['rowIds'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();

      // Defensive coercion: support array, comma-separated string, or singular rowId
      let rawIds: unknown[] = [];
      if (Array.isArray(args.rowIds)) {
        rawIds = args.rowIds;
      } else if (typeof args.rowIds === 'string') {
        rawIds = args.rowIds.split(',').map((s) => s.trim());
      } else if (typeof (args as Record<string, unknown>).rowId === 'string') {
        rawIds = [((args as Record<string, unknown>).rowId as string).trim()];
      }

      const targetRowIds = rawIds
        .map((id) => String(id).trim())
        .filter(Boolean);

      if (targetRowIds.length === 0) {
        const availableIds = state.rows.slice(0, 8).map((r) => r.id);
        return {
          success: false,
          error: `Missing or empty parameter "rowIds". Please provide at least one row ID to split.${
            availableIds.length > 0
              ? ` Available row IDs: [${availableIds.join(', ')}].`
              : ' The grid currently has 0 rows.'
          }`,
        };
      }

      const existingIdSet = new Set(state.rows.map((r) => r.id));
      const validRowIds = targetRowIds.filter((id) => existingIdSet.has(id));

      if (validRowIds.length === 0) {
        const sampleIds = state.rows.slice(0, 8).map((r) => r.id);
        return {
          success: false,
          error: `None of the requested row IDs [${targetRowIds.join(', ')}] exist in the grid.${
            sampleIds.length > 0
              ? ` Available row IDs: [${sampleIds.join(', ')}] (total ${state.rows.length} rows).`
              : ' The grid currently has 0 rows.'
          } Please verify row IDs using grid_get_rows before splitting.`,
        };
      }

      const result = splitRows(state, validRowIds);
      if (!result) {
        return {
          success: false,
          error: 'Failed to split rows: no matching rows could be cloned.',
        };
      }

      saveActiveGridState(result.nextState, {
        description: `Agent: Split ${validRowIds.length} row(s)`,
        source: 'agent',
        affected: {
          rowIds: result.newRowIds,
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        splitCount: validRowIds.length,
        originalRowIds: validRowIds,
        newRowIds: result.newRowIds,
        totalRows: result.nextState.rows.length,
        message: `Successfully split ${validRowIds.length} row(s) into ${result.newRowIds.length} new sub-row(s) with preserved metadata.`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to split rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 9. grid_merge_rows
 * Merges two or more observation rows into a single consolidated row:
 * exact-same values are kept as one, differing values are bullet-separated.
 */
export const gridMergeRowsTool: AgentTool = {
  definition: {
    name: 'grid_merge_rows',
    description:
      'Merges two or more observation rows into a single consolidated row at the position of the first row. For each column, if cell contents across rows are identical, a single value is preserved; if cell contents differ, they are consolidated as bullet-separated lines ("• Value 1\\n• Value 2"). Do NOT use this tool to delete unwanted rows without merging; use grid_delete_rows instead.',
    parameters: {
      type: 'object',
      properties: {
        rowIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of at least 2 row IDs to merge into a single consolidated row (e.g. ["row_1", "row_2"]). Can also accept a comma-separated string.',
        },
      },
      required: ['rowIds'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();

      // Defensive coercion: support array or comma-separated string
      let rawIds: unknown[] = [];
      if (Array.isArray(args.rowIds)) {
        rawIds = args.rowIds;
      } else if (typeof args.rowIds === 'string') {
        rawIds = args.rowIds.split(',').map((s) => s.trim());
      }

      const targetRowIds = rawIds
        .map((id) => String(id).trim())
        .filter(Boolean);

      if (targetRowIds.length < 2) {
        const availableIds = state.rows.slice(0, 8).map((r) => r.id);
        return {
          success: false,
          error: `Merging rows requires at least 2 row IDs, but received ${targetRowIds.length}.${
            availableIds.length > 0
              ? ` Available row IDs: [${availableIds.join(', ')}].`
              : ' The grid currently has fewer than 2 rows.'
          }`,
        };
      }

      const existingIdSet = new Set(state.rows.map((r) => r.id));
      const validRowIds = targetRowIds.filter((id) => existingIdSet.has(id));

      if (validRowIds.length < 2) {
        const sampleIds = state.rows.slice(0, 8).map((r) => r.id);
        return {
          success: false,
          error: `Merging rows requires at least 2 existing row IDs in the grid, but only found ${validRowIds.length} matching rows.${
            sampleIds.length > 0
              ? ` Available row IDs: [${sampleIds.join(', ')}].`
              : ' The grid currently has fewer than 2 rows.'
          } Please verify row IDs using grid_get_rows before merging.`,
        };
      }

      const result = mergeRows(state, validRowIds);
      if (!result) {
        return {
          success: false,
          error:
            'Failed to merge rows. Ensure at least two selected rows exist in the grid.',
        };
      }

      saveActiveGridState(result.nextState, {
        description: `Agent: Merge ${validRowIds.length} rows`,
        source: 'agent',
        affected: {
          rowIds: [result.mergedRowId],
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        mergedRowId: result.mergedRowId,
        consolidatedCount: validRowIds.length,
        totalRows: result.nextState.rows.length,
        message: `Successfully merged ${validRowIds.length} rows into consolidated row "${result.mergedRowId}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to merge rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * All Data Grid & Tabular Extraction tools for registration.
 */
export const GRID_TOOLS: AgentTool[] = [
  gridGetSchemaTool,
  gridGetRowsTool,
  gridAddColumnsTool,
  gridInsertRowsTool,
  gridUpdateCellTool,
  gridDeleteRowsTool,
  gridClearTool,
  gridSplitRowsTool,
  gridMergeRowsTool,
  extractStructuredRowsTool,
];
