import type { AgentTool } from '../registry';
import {
  loadActiveGridState,
  saveActiveGridState,
  type GridColumn,
  type ActiveGridState,
} from '../../../services/gridStateService';
import {
  mergeColumns,
  deleteColumns,
  isMetadataColumn,
} from '../../../utils/gridOperations';
import { revealBottomDataGrid } from './helpers';

/**
 * 3. grid_add_columns
 * Appends new custom columns to the active matrix without duplication.
 */
export const gridAddColumnsTool: AgentTool = {
  definition: {
    name: 'grid_add_columns',
    description:
      'Appends one or more new custom columns to the active data grid. If a column with a matching name already exists, it is not duplicated. Automatically persists to the grid and triggers real-time UI updates.',
    parameters: {
      type: 'object',
      properties: {
        columnNames: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of column names to add (e.g. ["Host Strain", "Plaque Morphology", "Burst Size"]).',
        },
        type: {
          type: 'string',
          enum: ['text', 'number', 'select', 'doi', 'date'],
          description: 'Data type for the new columns (default "text").',
        },
      },
      required: ['columnNames'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      const rawNames = Array.isArray(args.columnNames) ? args.columnNames : [];
      const colType = (
        ['text', 'number', 'select', 'doi', 'date'].includes(
          args.type as string,
        )
          ? args.type
          : 'text'
      ) as GridColumn['type'];

      if (rawNames.length === 0) {
        return {
          success: false,
          error:
            'Missing or empty parameter "columnNames". Please specify at least one column name to add.',
        };
      }

      const added: GridColumn[] = [];
      const updatedColumns = [...state.columns];

      for (let i = 0; i < rawNames.length; i++) {
        const name = String(rawNames[i]).trim();
        if (!name) continue;

        // Deduplication: check if column already exists
        const exists = updatedColumns.some(
          (c) =>
            c.name.toLowerCase() === name.toLowerCase() ||
            c.id.toLowerCase() === name.toLowerCase(),
        );

        if (!exists) {
          const newCol: GridColumn = {
            id: `col_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
            name,
            type: colType,
          };
          updatedColumns.push(newCol);
          added.push(newCol);
        }
      }

      const newState: ActiveGridState = {
        ...state,
        columns: updatedColumns,
      };

      saveActiveGridState(newState, {
        description: `Agent: Add column(s) ${added.map((c) => c.name).join(', ')}`,
        source: 'agent',
        affected: {
          columnIds: added.map((c) => c.id),
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        addedCount: added.length,
        addedColumns: added.map((c) => ({
          id: c.id,
          name: c.name,
          type: c.type,
        })),
        totalColumns: newState.columns.length,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to add columns: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 10. grid_merge_columns
 * Merges two or more columns into a new consolidated column with configurable delimiter
 * (defaults to bullet " • "). Preserves source columns by default (non-destructive).
 */
export const gridMergeColumnsTool: AgentTool = {
  definition: {
    name: 'grid_merge_columns',
    description:
      'Merges two or more columns into a new consolidated column across all rows in the active data grid. If cell contents across the source columns are identical within a row, keeps a single value; otherwise joins differing non-empty values using the specified delimiter (default bullet " • "). By default, source columns are preserved (deleteSourceColumns: false). Do NOT use this tool if you simply want to rename a column; use UI controls instead.',
    parameters: {
      type: 'object',
      properties: {
        columns: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of at least 2 column names or IDs to merge (e.g. ["Dosage", "Frequency"] or ["col_1", "col_2"]). Can also accept a single comma-separated string.',
        },
        newColumnName: {
          type: 'string',
          description:
            'Name for the resulting merged column (e.g. "Dosage & Frequency" or "Regimen").',
        },
        delimiter: {
          type: 'string',
          description:
            'Delimiter string used to join differing column values. Defaults to bullet separator (" • "). Alternatives: pipe (" | "), comma (", "), hyphen (" - ").',
        },
        deleteSourceColumns: {
          type: 'boolean',
          description:
            'Whether to delete the original source columns after merging. Defaults to false (non-destructive).',
        },
      },
      required: ['columns'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();

      // Defensive coercion: support array or comma-separated string
      let rawCols: unknown[] = [];
      if (Array.isArray(args.columns)) {
        rawCols = args.columns;
      } else if (typeof args.columns === 'string') {
        rawCols = args.columns.split(',').map((s) => s.trim());
      }

      const targetColNamesOrIds = rawCols
        .map((c) => String(c).trim())
        .filter(Boolean);

      const matchedCols: GridColumn[] = [];
      const missingCols: string[] = [];

      for (const target of targetColNamesOrIds) {
        const lower = target.toLowerCase();
        const found = state.columns.find(
          (c) => c.id.toLowerCase() === lower || c.name.toLowerCase() === lower,
        );
        if (found) {
          if (!matchedCols.some((m) => m.id === found.id)) {
            matchedCols.push(found);
          }
        } else {
          missingCols.push(target);
        }
      }

      if (matchedCols.length < 2) {
        const availableCols = state.columns.map((c) => `"${c.name}" (${c.id})`);
        return {
          success: false,
          error: `Merging columns requires at least 2 valid columns in the grid, but resolved ${matchedCols.length}.${
            missingCols.length > 0
              ? ` Unrecognized columns: [${missingCols.join(', ')}].`
              : ''
          }${
            availableCols.length > 0
              ? ` Available columns: [${availableCols.join(', ')}].`
              : ' The grid currently has 0 columns.'
          }`,
        };
      }

      const newColName =
        typeof args.newColumnName === 'string' && args.newColumnName.trim()
          ? args.newColumnName.trim()
          : matchedCols.map((c) => c.name).join(' & ');

      const delimiter =
        typeof args.delimiter === 'string' && args.delimiter.length > 0
          ? args.delimiter
          : ' • ';

      const deleteSourceColumns = Boolean(args.deleteSourceColumns);

      const nextState = mergeColumns(state, {
        columnIds: matchedCols.map((c) => c.id),
        newColumnName: newColName,
        delimiter,
        deleteSourceColumns,
      });

      saveActiveGridState(nextState, {
        description: `Agent: Merge columns (${newColName})`,
        source: 'agent',
      });
      revealBottomDataGrid();

      return {
        success: true,
        newColumnName: newColName,
        delimiter,
        deleteSourceColumns,
        sourceColumns: matchedCols.map((c) => c.name),
        totalColumns: nextState.columns.length,
        message: `Successfully merged columns [${matchedCols.map((c) => c.name).join(', ')}] into "${newColName}".`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to merge columns: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 11. grid_delete_columns
 * Deletes one or more columns from the active data grid by column name or ID.
 * Prunes column definitions and removes their values from all rows.
 */
export const gridDeleteColumnsTool: AgentTool = {
  definition: {
    name: 'grid_delete_columns',
    description:
      'Deletes one or more observation columns from the active data grid by column name or ID, and removes their data from all rows. Supports single or multiple columns. Metadata provenance columns (such as "Article DOI" or "Paper Title") are strictly protected and cannot be deleted by the agent.',
    parameters: {
      type: 'object',
      properties: {
        columns: {
          type: 'array',
          items: { type: 'string' },
          description:
            'One or more column names or IDs to delete (e.g. ["Temp_Notes"] or ["col_1", "col_2"]). Can also accept a single column name or ID string.',
        },
      },
      required: ['columns'],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();

      // Defensive coercion: support array, comma-separated string, or singular column
      let rawCols: unknown[] = [];
      if (Array.isArray(args.columns)) {
        rawCols = args.columns;
      } else if (typeof args.columns === 'string') {
        rawCols = args.columns.split(',').map((s) => s.trim());
      } else if (typeof (args as Record<string, unknown>).column === 'string') {
        rawCols = [((args as Record<string, unknown>).column as string).trim()];
      }

      const targetCols = rawCols.map((c) => String(c).trim()).filter(Boolean);

      if (targetCols.length === 0) {
        const availableCols = state.columns.map((c) => `"${c.name}" (${c.id})`);
        return {
          success: false,
          error: `Missing or empty parameter "columns". Please specify at least one column name or ID to delete.${
            availableCols.length > 0
              ? ` Available columns: [${availableCols.join(', ')}].`
              : ''
          }`,
        };
      }

      const matchedCols: GridColumn[] = [];
      const missingCols: string[] = [];

      for (const target of targetCols) {
        const lower = target.toLowerCase();
        const found = state.columns.find(
          (c) => c.id.toLowerCase() === lower || c.name.toLowerCase() === lower,
        );
        if (found) {
          if (!matchedCols.some((m) => m.id === found.id)) {
            matchedCols.push(found);
          }
        } else {
          missingCols.push(target);
        }
      }

      if (matchedCols.length === 0) {
        const availableCols = state.columns.map((c) => `"${c.name}" (${c.id})`);
        return {
          success: false,
          error: `None of the requested columns [${targetCols.join(', ')}] were found in the grid.${
            availableCols.length > 0
              ? ` Available columns: [${availableCols.join(', ')}].`
              : ' The grid currently has 0 columns.'
          }`,
        };
      }

      // Safeguard provenance metadata column against deletion
      const protectedCol = matchedCols.find(
        (c) =>
          isMetadataColumn(c) ||
          c.type === 'doi' ||
          c.id.toLowerCase() === 'doi' ||
          c.name.toLowerCase().includes('doi'),
      );

      if (protectedCol) {
        return {
          success: false,
          error: `Deletion rejected: Column "${protectedCol.name}" is a protected metadata provenance column required for paper citation and literature linking. Provenance metadata columns cannot be deleted by the agent. If you wish to remove it, please delete it manually via the grid interface or initialize a standalone table using grid_clear with standaloneTable: true.`,
        };
      }

      const nextState = deleteColumns(
        state,
        matchedCols.map((c) => c.id),
      );

      saveActiveGridState(nextState, {
        description: `Agent: Delete ${matchedCols.length} column(s)`,
        source: 'agent',
      });
      revealBottomDataGrid();

      return {
        success: true,
        deletedColumns: matchedCols.map((c) => c.name),
        deletedCount: matchedCols.length,
        remainingColumns: nextState.columns.map((c) => c.name),
        message: `Successfully deleted ${matchedCols.length} column(s): [${matchedCols.map((c) => c.name).join(', ')}].`,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to delete columns: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
