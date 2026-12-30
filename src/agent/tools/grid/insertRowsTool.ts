import type { AgentTool } from '../registry';
import {
  loadActiveGridState,
  saveActiveGridState,
  type GridColumn,
  type GridRow,
  type ActiveGridState,
} from '../../../services/gridStateService';
import { isMeaningfulCellValue } from '../../../utils/gridOperations';
import type { ProvenanceAnchor } from '../../../services/provenanceService';
import { revealBottomDataGrid } from './helpers';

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
                    description:
                      'Section title (e.g. "Results", "Materials and Methods").',
                  },
                  pageNumber: {
                    type: 'number',
                    description:
                      'PDF page number where evidence is found (1-based).',
                  },
                  quote: {
                    type: 'string',
                    description:
                      'Required verbatim quote copied from the paper that supports the extracted data.',
                  },
                  prefix: {
                    type: 'string',
                    description:
                      'Optional preceding sentence fragment for disambiguation.',
                  },
                  suffix: {
                    type: 'string',
                    description:
                      'Optional succeeding sentence fragment for disambiguation.',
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
          description:
            'Optional Article DOI to attach as provenance. If omitted, defaults to the active paper tab.',
        },
        paperTitle: {
          type: 'string',
          description:
            'Optional Paper Title to attach as provenance. If omitted, defaults to the active paper tab.',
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
      if (
        inputRows &&
        typeof inputRows === 'object' &&
        !Array.isArray(inputRows)
      ) {
        inputRows = [inputRows];
      }

      if (!Array.isArray(inputRows) || inputRows.length === 0) {
        return {
          success: false,
          error:
            'Missing or empty parameter "rows". Please provide an array of observation objects to insert.',
        };
      }

      // 1. Resolve provenance metadata
      const doi =
        typeof args.paperDoi === 'string' && args.paperDoi.trim()
          ? args.paperDoi.trim()
          : context?.activePaperContext?.doi || '';

      const title =
        typeof args.paperTitle === 'string' && args.paperTitle.trim()
          ? args.paperTitle.trim()
          : context?.activePaperContext?.title ||
            context?.activePaperContext?.fileBase ||
            '';

      const columns = [...state.columns];

      // Identify existing DOI and Title columns (do not force-inject into standalone tables)
      let doiCol = columns.find(
        (c) =>
          c.type === 'doi' ||
          c.name.toLowerCase().includes('doi') ||
          c.id === 'doi',
      );
      let titleCol = columns.find(
        (c) => c.name.toLowerCase().includes('title') || c.id === 'title',
      );

      // If matrix was completely empty (0 columns), initialize with Article DOI provenance
      if (columns.length === 0 && doi) {
        doiCol = {
          id: 'doi',
          name: 'Article DOI',
          type: 'doi',
          isMetadata: true,
        };
        columns.push(doiCol);
      }

      // Collect all keys from input rows and auto-create missing custom columns
      for (const item of inputRows) {
        if (!item || typeof item !== 'object') continue;
        const itemRecord = item as Record<string, unknown>;
        const nestedData = itemRecord.data;
        const candidateKeys =
          nestedData && typeof nestedData === 'object'
            ? Object.keys(nestedData)
            : Object.keys(itemRecord);

        for (const rawKey of candidateKeys) {
          const keyTrimmed = rawKey.trim();
          const lower = keyTrimmed.toLowerCase();
          if (
            !keyTrimmed ||
            lower === 'id' ||
            lower === 'provenance' ||
            lower === '_provenance'
          )
            continue;

          const colExists = columns.some(
            (c) =>
              c.name.toLowerCase() === lower || c.id.toLowerCase() === lower,
          );

          if (!colExists) {
            const isDoi = lower.includes('doi');
            const isTitle = lower.includes('title');
            const newCol: GridColumn = {
              id: isDoi
                ? 'doi'
                : isTitle
                  ? 'title'
                  : `col_${Date.now()}_${columns.length}_${Math.random().toString(36).substring(2, 6)}`,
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
              if (v && typeof v === 'object')
                provObj = v as Record<string, unknown>;
            } else {
              dataObj[k] = v;
            }
          }
        }

        // Fill custom observation values
        for (const [key, val] of Object.entries(dataObj)) {
          const cleanKey = key.trim().toLowerCase();
          const targetCol = columns.find(
            (c) =>
              c.name.toLowerCase() === cleanKey ||
              c.id.toLowerCase() === cleanKey,
          );

          if (targetCol) {
            row[targetCol.id] =
              val !== undefined && val !== null ? String(val) : '';
          }
        }

        // Attach provenance only to cells with their own evidence quote.
        if (provObj) {
          const quoteValue = provObj.quote;
          const anchorQuote =
            typeof quoteValue === 'string'
              ? quoteValue.trim()
              : quoteValue &&
                  typeof quoteValue === 'object' &&
                  'exact' in quoteValue &&
                  typeof quoteValue.exact === 'string'
                ? quoteValue.exact
                : '';

          const anchor: ProvenanceAnchor = {
            doi: doi || undefined,
            fileBase: context?.activePaperContext?.fileBase,
            section:
              typeof provObj.section === 'string'
                ? provObj.section.trim()
                : undefined,
            pageNumber:
              typeof provObj.pageNumber === 'number'
                ? provObj.pageNumber
                : undefined,
            quote: anchorQuote ? { exact: anchorQuote } : undefined,
          };

          const rowProvenance: Record<string, ProvenanceAnchor> = {};

          for (const col of columns) {
            if (
              !col.isMetadata &&
              isMeaningfulCellValue(row[col.id]) &&
              anchor.quote
            ) {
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
            return (
              String(existing[col.id] || '').trim() ===
              String(row[col.id] || '').trim()
            );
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
