/**
 * Data Grid & Tabular Extraction Tools for LitSift2.
 * Adheres to Atomic-First, reactive state persistence via gridStateService,
 * paper provenance linking, constructive self-healing errors, and row pruning.
 */

import type { AgentTool } from './registry';
import {
  loadActiveGridState,
  saveActiveGridState,
  GridColumn,
  GridRow,
  ActiveGridState,
} from '../../services/gridStateService';

function revealBottomDataGrid(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('litsift-workbench-navigate', {
        detail: { target: 'bottom_data_grid' },
      })
    );
  }
}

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
      properties: {},
      required: [],
    },
  },
  execute: async () => {
    try {
      const state = loadActiveGridState();
      return {
        success: true,
        title: state.title,
        totalColumns: state.columns.length,
        totalRows: state.rows.length,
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
          description: 'Optional Article DOI to filter rows by (case-insensitive substring).',
        },
        filterByPaper: {
          type: 'string',
          description: 'Optional paper title or filename to filter rows by (case-insensitive substring).',
        },
        limit: {
          type: 'number',
          description: 'Maximum rows to return (default 20, max 100).',
        },
        offset: {
          type: 'number',
          description: 'Pagination offset index (default 0).',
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
          Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(doiQuery))
        );
      }

      if (typeof args.filterByPaper === 'string' && args.filterByPaper.trim()) {
        const paperQuery = args.filterByPaper.trim().toLowerCase();
        matched = matched.filter((r) =>
          Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(paperQuery))
        );
      }

      const limit = typeof args.limit === 'number' ? Math.max(1, Math.min(args.limit, 100)) : 20;
      const offset = typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;
      const sliced = matched.slice(offset, offset + limit);

      return {
        success: true,
        title: state.title,
        totalMatching: matched.length,
        offset,
        limit,
        hasMore: offset + limit < matched.length,
        rows: sliced,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to query grid rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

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
      const colType = (['text', 'number', 'select', 'doi', 'date'].includes(args.type as string)
        ? args.type
        : 'text') as GridColumn['type'];

      if (rawNames.length === 0) {
        return {
          success: false,
          error: 'Missing or empty parameter "columnNames". Please specify at least one column name to add.',
        };
      }

      const added: GridColumn[] = [];
      const updatedColumns = [...state.columns];

      for (let i = 0; i < rawNames.length; i++) {
        const name = String(rawNames[i]).trim();
        if (!name) continue;

        // Deduplication: check if column already exists
        const exists = updatedColumns.some(
          (c) => c.name.toLowerCase() === name.toLowerCase() || c.id.toLowerCase() === name.toLowerCase()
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
        addedColumns: added.map((c) => ({ id: c.id, name: c.name, type: c.type })),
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
 * 4. grid_insert_rows
 * Inserts observation rows with automatic DOI/title provenance linking to active paper.
 */
export const gridInsertRowsTool: AgentTool = {
  definition: {
    name: 'grid_insert_rows',
    description:
      'Inserts one or more observation rows into the active data grid. Automatically attaches provenance metadata (Article DOI and Paper Title) from the active editor tab or parameters. If target columns do not exist yet in the grid, they are automatically created.',
    parameters: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          items: { type: 'object' },
          description:
            'Array of observation row objects containing column-value pairs (e.g. [{"Host Strain": "E. coli B", "Burst Size": 120}]).',
        },
        paperDoi: {
          type: 'string',
          description: 'Optional Article DOI to attach as provenance. If omitted, defaults to the active paper tab.',
        },
        paperTitle: {
          type: 'string',
          description: 'Optional Paper Title to attach as provenance. If omitted, defaults to the active paper tab.',
        },
      },
      required: ['rows'],
    },
  },
  execute: async (args, context) => {
    try {
      const state = loadActiveGridState();
      const inputRows = Array.isArray(args.rows) ? args.rows : [];

      if (inputRows.length === 0) {
        return {
          success: false,
          error: 'Missing or empty parameter "rows". Please provide an array of observation objects to insert.',
        };
      }

      // 1. Resolve provenance metadata
      const doi = (typeof args.paperDoi === 'string' && args.paperDoi.trim())
        ? args.paperDoi.trim()
        : context?.activePaperContext?.doi || '';

      const title = (typeof args.paperTitle === 'string' && args.paperTitle.trim())
        ? args.paperTitle.trim()
        : context?.activePaperContext?.title || context?.activePaperContext?.fileBase || '';

      const columns = [...state.columns];

      // Identify existing DOI and Title columns (do not force-inject into standalone tables)
      let doiCol = columns.find((c) => c.type === 'doi' || c.name.toLowerCase().includes('doi') || c.id === 'doi');
      let titleCol = columns.find((c) => c.name.toLowerCase().includes('title') || c.id === 'title');

      // If matrix was completely empty (0 columns), initialize with Article DOI provenance
      if (columns.length === 0 && doi) {
        doiCol = { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true };
        columns.push(doiCol);
      }

      // Collect all keys from input rows and auto-create missing custom columns
      for (const item of inputRows) {
        if (!item || typeof item !== 'object') continue;
        for (const rawKey of Object.keys(item)) {
          const keyTrimmed = rawKey.trim();
          if (!keyTrimmed || keyTrimmed.toLowerCase() === 'id') continue;

          const colExists = columns.some(
            (c) => c.name.toLowerCase() === keyTrimmed.toLowerCase() || c.id.toLowerCase() === keyTrimmed.toLowerCase()
          );

          if (!colExists) {
            const isDoi = keyTrimmed.toLowerCase().includes('doi');
            const isTitle = keyTrimmed.toLowerCase().includes('title');
            const newCol: GridColumn = {
              id: isDoi ? 'doi' : isTitle ? 'title' : `col_${Date.now()}_${columns.length}_${Math.random().toString(36).substring(2, 6)}`,
              name: keyTrimmed,
              type: isDoi ? 'doi' : 'text',
              isMetadata: isDoi || isTitle,
            };
            columns.push(newCol);
            if (isDoi) doiCol = newCol;
            if (isTitle) titleCol = newCol;
          }
        }
      }

      // 2. Build and populate observation rows
      const insertedRowIds: string[] = [];
      const newRows: GridRow[] = [];

      for (let i = 0; i < inputRows.length; i++) {
        const item = inputRows[i] as Record<string, unknown>;
        if (!item || typeof item !== 'object') continue;

        const rowId = `row_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
        const row: GridRow = { id: rowId };

        // Initialize all columns with blank string
        for (const col of columns) {
          row[col.id] = '';
        }

        // Set provenance
        if (doiCol && doi) row[doiCol.id] = doi;
        if (titleCol && title) row[titleCol.id] = title;

        // Fill custom observation values
        for (const [key, val] of Object.entries(item)) {
          const cleanKey = key.trim().toLowerCase();
          const targetCol = columns.find(
            (c) => c.name.toLowerCase() === cleanKey || c.id.toLowerCase() === cleanKey
          );

          if (targetCol) {
            row[targetCol.id] = val !== undefined && val !== null ? String(val) : '';
          }
        }

        // Idempotency check: avoid identical duplicate rows
        const isDuplicate = state.rows.some((existing) => {
          if (doiCol && doi && existing[doiCol.id] !== doi) return false;
          // Check if non-metadata observation values match
          return columns.every((col) => {
            if (col.isMetadata) return true;
            return String(existing[col.id] || '').trim() === String(row[col.id] || '').trim();
          });
        });

        if (!isDuplicate) {
          newRows.push(row);
          insertedRowIds.push(rowId);
        }
      }

      const newState: ActiveGridState = {
        ...state,
        columns,
        rows: [...state.rows, ...newRows],
      };

      saveActiveGridState(newState, {
        description: `Agent: Insert ${newRows.length} row(s)`,
        source: 'agent',
        affected: {
          rowIds: insertedRowIds,
        },
      });
      revealBottomDataGrid();

      return {
        success: true,
        insertedCount: newRows.length,
        skippedDuplicates: inputRows.length - newRows.length,
        insertedRowIds,
        totalRows: newState.rows.length,
        totalColumns: newState.columns.length,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to insert rows: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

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
          description: 'The unique ID of the row to update (e.g. "row_1710000000_1").',
        },
        column: {
          type: 'string',
          description: 'Column ID (e.g. "col_1") or column name (e.g. "Host Strain").',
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
      const colTarget = typeof args.column === 'string' ? args.column.trim().toLowerCase() : '';
      const newVal = args.value !== undefined && args.value !== null ? String(args.value) : '';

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
            availableIds.length > 0 ? ` Available row IDs: [${availableIds.join(', ')}].` : ' The grid currently has 0 rows.'
          }`,
        };
      }

      const targetCol = state.columns.find(
        (c) => c.id.toLowerCase() === colTarget || c.name.toLowerCase() === colTarget
      );

      if (!targetCol) {
        const availableCols = state.columns.map((c) => `"${c.name}" (${c.id})`);
        return {
          success: false,
          error: `Column "${args.column}" was not found.${
            availableCols.length > 0 ? ` Available columns: [${availableCols.join(', ')}].` : ''
          }`,
        };
      }

      const updatedRows = [...state.rows];
      const previousValue = updatedRows[rowIndex][targetCol.id];
      updatedRows[rowIndex] = {
        ...updatedRows[rowIndex],
        [targetCol.id]: newVal,
      };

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
          description: 'Array of specific row IDs to delete (e.g. ["row_1", "row_2"]).',
        },
        paperDoi: {
          type: 'string',
          description: 'Optional Article DOI to delete all rows associated with a specific paper.',
        },
      },
      required: [],
    },
  },
  execute: async (args) => {
    try {
      const state = loadActiveGridState();
      const idsToDelete = new Set(
        Array.isArray(args.rowIds) ? args.rowIds.map((id) => String(id).trim()).filter(Boolean) : []
      );
      const doiTarget = typeof args.paperDoi === 'string' ? args.paperDoi.trim().toLowerCase() : '';

      if (idsToDelete.size === 0 && !doiTarget) {
        return {
          success: false,
          error: 'Please provide either "rowIds" (e.g. ["row_1"]) or "paperDoi" to identify which rows to delete.',
        };
      }

      const originalCount = state.rows.length;
      const remainingRows = state.rows.filter((r) => {
        if (idsToDelete.has(r.id)) return false;
        if (doiTarget) {
          const hasDoi = Object.values(r).some(
            (v) => typeof v === 'string' && v.toLowerCase().includes(doiTarget)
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
          description: 'Optional title for the new grid file (e.g. "Phage_Therapy_Matrix.csv"). Must end with .csv.',
        },
        initialColumns: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Optional array of initial column names to start the new matrix with (e.g. ["Article DOI", "Paper Title", "Host Strain", "Burst Size"]).',
        },
        clearRowsOnly: {
          type: 'boolean',
          description: 'If true, keeps existing columns and only removes all data rows (default false).',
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
          message: 'Cleared all observation rows while preserving matrix columns.',
        };
      }

      let cleanTitle = typeof args.newTitle === 'string' ? args.newTitle.trim() : 'Untitled Grid.csv';
      if (!cleanTitle.toLowerCase().endsWith('.csv')) {
        cleanTitle = `${cleanTitle}.csv`;
      }

      const isStandalone = Boolean(args.standaloneTable || args.standalone);
      const initialCols = Array.isArray(args.initialColumns) ? args.initialColumns : [];
      const newColumns: GridColumn[] = [];

      // Unless explicitly requested as a standalone table, automatically prepend Article DOI if not already present
      const hasDoiCol = initialCols.some((c) => String(c).toLowerCase().includes('doi'));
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
          id: isDoi ? 'doi' : isTitle ? 'title' : `col_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`,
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
 * All 7 Data Grid & Tabular Extraction tools for registration.
 */
export const GRID_TOOLS: AgentTool[] = [
  gridGetSchemaTool,
  gridGetRowsTool,
  gridAddColumnsTool,
  gridInsertRowsTool,
  gridUpdateCellTool,
  gridDeleteRowsTool,
  gridClearTool,
];
