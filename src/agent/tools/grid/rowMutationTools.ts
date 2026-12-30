import type { AgentTool } from '../registry';
import {
  loadActiveGridState,
  saveActiveGridState,
  type ActiveGridState,
} from '../../../services/gridStateService';
import type { ProvenanceAnchor } from '../../../services/provenanceService';
import { revealBottomDataGrid } from './helpers';

/**
 * 5. grid_update_cell
 * Updates or corrects a specific cell value in an existing row.
 */
export const gridUpdateCellTool: AgentTool = {
  definition: {
    name: 'grid_update_cell',
    description:
      'Updates or corrects a specific cell value in an existing row of the active data grid. Requires rowId and either columnId or columnName.',
    parameters: {
      type: 'object',
      properties: {
        rowId: {
          type: 'string',
          description:
            'The unique ID of the row to update (e.g. "row_1710000000_1").',
        },
        column: {
          type: 'string',
          description:
            'Column ID (e.g. "col_1") or column name (e.g. "Host Strain").',
        },
        value: {
          type: 'string',
          description: 'The new value to assign to the cell.',
        },
      },
      required: ['rowId', 'column', 'value'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      const rowId = typeof args.rowId === 'string' ? args.rowId.trim() : '';
      const colTarget =
        typeof args.column === 'string' ? args.column.trim().toLowerCase() : '';
      const newVal =
        args.value !== undefined && args.value !== null
          ? String(args.value)
          : '';

      if (!rowId || !colTarget) {
        return {
          success: false,
          error: 'Both "rowId" and "column" parameters are required.',
        };
      }

      const rowIndex = state.rows.findIndex((r) => r.id === rowId);
      if (rowIndex === -1) {
        const availableIds = state.rows.map((r) => r.id).slice(0, 6);
        return {
          success: false,
          error: `Row "${rowId}" was not found in the grid.${
            availableIds.length > 0
              ? ` Available row IDs: [${availableIds.join(', ')}].`
              : ' The grid currently has 0 rows.'
          }`,
        };
      }

      const targetCol = state.columns.find(
        (c) =>
          c.id.toLowerCase() === colTarget ||
          c.name.toLowerCase() === colTarget,
      );

      if (!targetCol) {
        const availableCols = state.columns.map((c) => `"${c.name}" (${c.id})`);
        return {
          success: false,
          error: `Column "${args.column}" was not found.${
            availableCols.length > 0
              ? ` Available columns: [${availableCols.join(', ')}].`
              : ''
          }`,
        };
      }

      const updatedRows = [...state.rows];
      const previousValue = updatedRows[rowIndex][targetCol.id];
      const updatedRow = {
        ...updatedRows[rowIndex],
        [targetCol.id]: newVal,
      };
      const provenance = {
        ...((updatedRow._provenance as
          | Record<string, ProvenanceAnchor>
          | undefined) || {}),
      };
      delete provenance[targetCol.id];
      updatedRow._provenance = provenance;
      updatedRows[rowIndex] = updatedRow;

      const newState: ActiveGridState = {
        ...state,
        rows: updatedRows,
      };

      saveActiveGridState(newState, {
        description: `Agent: Update cell (${targetCol.name})`,
        source: 'agent',
        affected: {
          rowIds: [rowId],
          columnIds: [targetCol.id],
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        rowId,
        columnId: targetCol.id,
        columnName: targetCol.name,
        previousValue,
        updatedValue: newVal,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to update cell: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 6. grid_delete_rows
 * Deletes rows by row ID or paper DOI for error correction and pruning.
 */
export const gridDeleteRowsTool: AgentTool = {
  definition: {
    name: 'grid_delete_rows',
    description:
      'Deletes one or more observation rows from the active data grid by row ID or paper DOI. Essential for pruning incorrect, duplicate, or unwanted observations.',
    parameters: {
      type: 'object',
      properties: {
        rowIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of specific row IDs to delete (e.g. ["row_1", "row_2"]).',
        },
        paperDoi: {
          type: 'string',
          description:
            'Optional Article DOI to delete all rows associated with a specific paper.',
        },
      },
      required: [],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      const idsToDelete = new Set(
        Array.isArray(args.rowIds)
          ? args.rowIds.map((id) => String(id).trim()).filter(Boolean)
          : [],
      );
      const doiTarget =
        typeof args.paperDoi === 'string'
          ? args.paperDoi.trim().toLowerCase()
          : '';

      if (idsToDelete.size === 0 && !doiTarget) {
        return {
          success: false,
          error:
            'Please provide either "rowIds" (e.g. ["row_1"]) or "paperDoi" to identify which rows to delete.',
        };
      }

      const originalCount = state.rows.length;
      const remainingRows = state.rows.filter((r) => {
        if (idsToDelete.has(r.id)) return false;
        if (doiTarget) {
          const hasDoi = Object.values(r).some(
            (v) => typeof v === 'string' && v.toLowerCase().includes(doiTarget),
          );
          if (hasDoi) return false;
        }
        return true;
      });

      const deletedCount = originalCount - remainingRows.length;

      const newState: ActiveGridState = {
        ...state,
        rows: remainingRows,
      };

      saveActiveGridState(newState, {
        description: `Agent: Delete ${deletedCount} row(s)`,
        source: 'agent',
        affected: {
          rowIds: Array.from(idsToDelete),
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        deletedCount,
        remainingRows: remainingRows.length,
        message: `Successfully deleted ${deletedCount} row(s) from the grid.`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to delete rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
