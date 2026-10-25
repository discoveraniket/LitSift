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
import {
  splitRows,
  mergeRows,
  mergeColumns,
  deleteColumns,
  isMetadataColumn,
} from '../../utils/gridOperations';
import type { ProvenanceAnchor } from '../../services/provenanceService';
import {
  loadSchemaContract,
  saveSchemaContract,
  clearSchemaContract,
  inferContractFromColumns,
  describeContract,
} from '../../services/schemaContractService';
import { runExtractionSubAgent } from '../extractionSubAgent';
import { readOrCreateWorkspaceManifest, readTextFileHandle } from '../../services/fileSystemService';
import { getPaperFileBase } from '../../utils/paperReaderUtils';
import { parsePaperMarkdown } from '../../utils/paperReaderUtils';
import { ensureLocalPdfLlmContext } from '../../services/localPdfLlmContextService';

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
      'Inserts one or more observation rows into the active data grid. NOTE: For structured paper-to-table data extraction, ALWAYS prefer using extract_structured_rows instead. Use grid_insert_rows only for user-directed manual row additions or ad-hoc entries. Provenance metadata (Article DOI and Paper Title) is automatically attached. Provide the exact verbatim supporting quote for each row; never paraphrase or invent a quote. Omit rows without direct textual support.',
    parameters: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              data: {
                type: 'object',
                description:
                  'Key-value pairs of extracted data (e.g. {"Host Strain": "E. coli B", "Burst Size": 120}). Can also be passed directly as flat properties.',
              },
              provenance: {
                type: 'object',
                description:
                  'Verbatim supporting quote from the document. Do not paraphrase or invent evidence.',
                properties: {
                  section: {
                    type: 'string',
                    description: 'Section title (e.g. "Results", "Materials and Methods").',
                  },
                  pageNumber: {
                    type: 'number',
                    description: 'PDF page number where evidence is found (1-based).',
                  },
                  quote: {
                    type: 'string',
                    description:
                      'Required verbatim quote copied from the paper that supports the extracted data.',
                  },
                  prefix: {
                    type: 'string',
                    description: 'Optional preceding sentence fragment for disambiguation.',
                  },
                  suffix: {
                    type: 'string',
                    description: 'Optional succeeding sentence fragment for disambiguation.',
                  },
                },
                required: ['quote'],
              },
            },
          },
          description:
            'Array of observation row objects containing data values and mandatory provenance citation grounding.',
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
      let inputRows = args.rows;

      // Defensive parsing for models that stringify JSON array arguments
      if (typeof inputRows === 'string') {
        try {
          inputRows = JSON.parse(inputRows);
        } catch {
          // Keep as string if parsing fails
        }
      }

      // If model passed a single observation object instead of an array, wrap it
      if (inputRows && typeof inputRows === 'object' && !Array.isArray(inputRows)) {
        inputRows = [inputRows];
      }

      if (!Array.isArray(inputRows) || inputRows.length === 0) {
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
        const candidateKeys =
          (item as any).data && typeof (item as any).data === 'object'
            ? Object.keys((item as any).data)
            : Object.keys(item);

        for (const rawKey of candidateKeys) {
          const keyTrimmed = rawKey.trim();
          const lower = keyTrimmed.toLowerCase();
          if (!keyTrimmed || lower === 'id' || lower === 'provenance' || lower === '_provenance') continue;

          const colExists = columns.some(
            (c) => c.name.toLowerCase() === lower || c.id.toLowerCase() === lower
          );

          if (!colExists) {
            const isDoi = lower.includes('doi');
            const isTitle = lower.includes('title');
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

        // Extract data and provenance objects defensively
        let dataObj: Record<string, unknown> = {};
        let provObj: Record<string, unknown> | null = null;

        if (item.data && typeof item.data === 'object') {
          dataObj = item.data as Record<string, unknown>;
          if (item.provenance && typeof item.provenance === 'object') {
            provObj = item.provenance as Record<string, unknown>;
          } else if (item._provenance && typeof item._provenance === 'object') {
            provObj = item._provenance as Record<string, unknown>;
          }
        } else {
          for (const [k, v] of Object.entries(item)) {
            if (k === 'provenance' || k === '_provenance') {
              if (v && typeof v === 'object') provObj = v as Record<string, unknown>;
            } else {
              dataObj[k] = v;
            }
          }
        }

        // Fill custom observation values
        for (const [key, val] of Object.entries(dataObj)) {
          const cleanKey = key.trim().toLowerCase();
          const targetCol = columns.find(
            (c) => c.name.toLowerCase() === cleanKey || c.id.toLowerCase() === cleanKey
          );

          if (targetCol) {
            row[targetCol.id] = val !== undefined && val !== null ? String(val) : '';
          }
        }

        // Attach provenance only to cells with their own evidence quote.
        if (provObj) {
          const anchorQuote =
            typeof provObj.quote === 'string'
              ? provObj.quote.trim()
              : (provObj.quote as any)?.exact || '';

          const anchor: ProvenanceAnchor = {
            doi: doi || undefined,
            fileBase: context?.activePaperContext?.fileBase,
            section: typeof provObj.section === 'string' ? provObj.section.trim() : undefined,
            pageNumber: typeof provObj.pageNumber === 'number' ? provObj.pageNumber : undefined,
            quote: anchorQuote
              ? { exact: anchorQuote }
              : undefined,
          };

          const rowProvenance: Record<string, ProvenanceAnchor> = {};

          for (const col of columns) {
            if (!col.isMetadata && row[col.id] && anchor.quote) {
              rowProvenance[col.id] = {
                ...anchor,
                cellValue: String(row[col.id]),
                columnName: col.name,
              };
            }
          }

          row._provenance = rowProvenance;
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
      const updatedRow = {
        ...updatedRows[rowIndex],
        [targetCol.id]: newVal,
      };
      const provenance = { ...((updatedRow._provenance as Record<string, ProvenanceAnchor> | undefined) || {}) };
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

      const targetRowIds = rawIds.map((id) => String(id).trim()).filter(Boolean);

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

      const targetRowIds = rawIds.map((id) => String(id).trim()).filter(Boolean);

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
          error: 'Failed to merge rows. Ensure at least two selected rows exist in the grid.',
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

      const targetColNamesOrIds = rawCols.map((c) => String(c).trim()).filter(Boolean);

      const matchedCols: GridColumn[] = [];
      const missingCols: string[] = [];

      for (const target of targetColNamesOrIds) {
        const lower = target.toLowerCase();
        const found = state.columns.find(
          (c) => c.id.toLowerCase() === lower || c.name.toLowerCase() === lower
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
            missingCols.length > 0 ? ` Unrecognized columns: [${missingCols.join(', ')}].` : ''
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
            availableCols.length > 0 ? ` Available columns: [${availableCols.join(', ')}].` : ''
          }`,
        };
      }

      const matchedCols: GridColumn[] = [];
      const missingCols: string[] = [];

      for (const target of targetCols) {
        const lower = target.toLowerCase();
        const found = state.columns.find(
          (c) => c.id.toLowerCase() === lower || c.name.toLowerCase() === lower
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
          c.name.toLowerCase().includes('doi')
      );

      if (protectedCol) {
        return {
          success: false,
          error: `Deletion rejected: Column "${protectedCol.name}" is a protected metadata provenance column required for paper citation and literature linking. Provenance metadata columns cannot be deleted by the agent. If you wish to remove it, please delete it manually via the grid interface or initialize a standalone table using grid_clear with standaloneTable: true.`,
        };
      }

      const nextState = deleteColumns(
        state,
        matchedCols.map((c) => c.id)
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

/**
 * 12. extract_structured_rows
 * Delegates multi-row structured extraction to the Extraction Sub-Agent.
 * Infers row structure automatically from grid column order (left-to-right
 * primacy convention). No domain-specific configuration required.
 */
export const extractStructuredRowsTool: AgentTool = {
  definition: {
    name: 'extract_structured_rows',
    description:
      'PRIMARY TOOL for extracting multi-row structured data from a research paper into the active grid using the Schema Contract inferred from column order. ' +
      'Handles one-to-many row relationships (e.g. one entity tested against multiple conditions), ' +
      'noise filtering (only rows with actual reported data), and entity vs. interaction column scoping. ' +
      'ALWAYS invoke this tool directly whenever asked to extract paper data or populate the grid table, rather than reading sections and inserting manually.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description: 'Paper ID, DOI, or title to extract from. Defaults to the active paper if omitted.',
        },
        resetContract: {
          type: 'boolean',
          description:
            'Set true to re-infer the row structure from the current column layout, ignoring any previously saved contract. ' +
            'Use this when columns have been reordered, added, or removed since the last extraction.',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    try {
      // 1. Load grid schema (preserves left-to-right column order)
      const gridState = loadActiveGridState();

      if (gridState.columns.length === 0) {
        return {
          success: false,
          error: 'The active grid has no columns defined. Please add columns to the grid before extracting data.',
        };
      }

      // 2. Resolve or infer Schema Contract
      const shouldReset = Boolean(args.resetContract);
      if (shouldReset) clearSchemaContract();

      let contract = loadSchemaContract();
      if (!contract) {
        contract = inferContractFromColumns(gridState.columns);
        // Contract will be saved after successful extraction
      }

      if (contract.allColumns.length === 0) {
        return {
          success: false,
          error: 'No extractable columns found in the grid (all columns are metadata). Please add data columns first.',
        };
      }

      // 3. Load paper text
      const handle = context?.workspaceDirHandle;
      if (!handle) {
        return {
          success: false,
          error: 'No active workspace directory is open. Please open a workspace folder first.',
        };
      }

      // Resolve paper from paperId arg or active paper context
      const rawPaperId = typeof args.paperId === 'string' ? args.paperId.trim() : '';
      const activeCtx = context?.activePaperContext;

      let paperDoi = '';
      let paperTitle = '';
      let paperBase = '';
      let paperText = '';
      let llmContextError: string | null = null;

      try {
        const manifest = await readOrCreateWorkspaceManifest(handle);
        const papers = Object.values(manifest.papers || {});
        const queryLower = rawPaperId.toLowerCase();

        let resolved = rawPaperId
          ? papers.find(
              (p) =>
                (p.doi && p.doi.toLowerCase() === queryLower) ||
                (p.title && p.title.toLowerCase().includes(queryLower)) ||
                (p.id && p.id.toLowerCase() === queryLower)
            )
          : undefined;

        // Active tab fallback
        if (!resolved && activeCtx) {
          resolved = papers.find(
            (p) =>
              (activeCtx.doi && p.doi && p.doi.toLowerCase() === activeCtx.doi.toLowerCase()) ||
              (activeCtx.fileBase && p.pdfPath && getPaperFileBase(p.pdfPath).toLowerCase() === activeCtx.fileBase.toLowerCase())
          );
        }

        if (!resolved && !rawPaperId && activeCtx?.fileBase) {
          // Synthetic entry for a paper open but not yet in manifest
          paperDoi = activeCtx.doi || '';
          paperTitle = activeCtx.title || activeCtx.fileBase;
        } else if (resolved) {
          paperDoi = resolved.doi || '';
          paperTitle = resolved.title || resolved.id;
        } else {
          const candidates = papers.map((p) => p.title || p.id).slice(0, 5);
          return {
            success: false,
            error: `Paper "${rawPaperId || '(active)'}" was not found in the workspace.${candidates.length > 0 ? ` Available: [${candidates.join(', ')}]` : ''}`,
          };
        }

        // Load canonical LLM context, generating it lazily for locally extracted PDFs.
        paperBase = resolved
          ? (resolved.pdfPath ? getPaperFileBase(resolved.pdfPath) : resolved.id)
          : (activeCtx?.fileBase || '');

        // Ensure both direct agent reads and grid extraction share the same context artifact.
        try {
          paperText = await ensureLocalPdfLlmContext(handle, paperBase, resolved);
        } catch (error) {
          llmContextError = error instanceof Error ? error.message : String(error);
          // Fallback to markdown/
          try {
            const mdDir = await handle.getDirectoryHandle('markdown');
            const fh = await mdDir.getFileHandle(`${paperBase}.md`);
            paperText = await readTextFileHandle(fh);
          } catch {
            // Fallback to papers/
            try {
              const papersDir = await handle.getDirectoryHandle('papers');
              const fh = await papersDir.getFileHandle(`${paperBase}.md`);
              paperText = await readTextFileHandle(fh);
            } catch {
              return {
                success: false,
                error: `Could not load text for paper "${paperTitle}". Ensure the paper has been processed and its markdown file exists in the workspace.`,
              };
            }
          }
        }
      } catch (err: unknown) {
        return {
          success: false,
          error: `Failed to load paper: ${err instanceof Error ? err.message : String(err)}`,
        };
      }

      if (llmContextError && parsePaperMarkdown(paperText).metadata.isOfflineConverted) {
        return {
          success: false,
          error: `Could not prepare local PDF LLM context: ${llmContextError}. Check that the PDF and companion Markdown are available, then retry extraction.`,
        };
      }

      if (!paperText || paperText.trim().length < 100) {
        return {
          success: false,
          error: `The paper text for "${paperTitle}" appears to be empty or too short. Please ensure the paper has been fully processed.`,
        };
      }

      // 4. Run the extraction sub-agent
      const result = await runExtractionSubAgent({
        paperText,
        paperDoi,
        paperTitle,
        paperFileBase: paperBase,
        contract,
        apiKey: (args._apiKey as string | undefined) || (context?.apiKey as string | undefined),
        endpointUrl: (args._endpointUrl as string | undefined) || (context?.endpointUrl as string | undefined),
        model: (args._model as string | undefined) || (context?.model as string | undefined),
        signal: context?.signal as AbortSignal | undefined,
        onThinking: context?.onThinking as ((delta: string) => void) | undefined,
      });

      // 5. Save contract on success (persist for future papers)
      if (result.success) {
        saveSchemaContract(contract);
      }

      // 6. Return structured summary for the orchestrator to narrate
      return {
        success: result.success,
        rowKeyDescription: result.rowKeyDescription,
        contractInferred: describeContract(contract),
        entityLevelColumns: contract.entityLevelColumns,
        interactionLevelColumns: contract.interactionLevelColumns,
        insertedCount: result.insertedCount,
        skippedDuplicates: result.skippedCount,
        retries: result.retries,
        paper: { doi: paperDoi, title: paperTitle },
        metrics: result.metrics,
        ...(result.errorSummary ? { errorSummary: result.errorSummary } : {}),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Extraction failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * All 12 Data Grid & Tabular Extraction tools for registration.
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
  gridMergeColumnsTool,
  gridDeleteColumnsTool,
  extractStructuredRowsTool,
];
