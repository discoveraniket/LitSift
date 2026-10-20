import { ActiveGridState, GridColumn, GridRow } from '../services/gridStateService';

/**
 * Common paper metadata column identifiers.
 * In Option A row splitting, metadata columns are preserved while extraction columns are blanked.
 */
const KNOWN_METADATA_KEYS = new Set([
  'doi',
  'title',
  'article doi',
  'paper title',
  'author',
  'authors',
  'corresponding author',
  'author email',
  'institution',
  'author institution',
  'journal',
  'year',
  'publication year',
  'license',
  'pmid',
  'pmcid',
  'orcid',
  'author orcid',
]);

/**
 * Determines whether a column represents paper provenance metadata.
 */
export function isMetadataColumn(col: GridColumn): boolean {
  if (col.isMetadata) return true;
  if (col.type === 'doi') return true;
  const normalizedId = col.id.trim().toLowerCase();
  const normalizedName = col.name.trim().toLowerCase();
  return KNOWN_METADATA_KEYS.has(normalizedId) || KNOWN_METADATA_KEYS.has(normalizedName);
}

/**
 * Generate a unique ID for a grid row or column.
 */
export function generateGridId(prefix: 'row' | 'col' = 'row'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Option A Row Split:
 * Creates a child/sibling row directly beneath the target row.
 * Copies all metadata columns (DOI, Title, Authors, Journal, Year, etc.)
 * Blanks out extraction/experimental fields for the new sub-cohort or experiment.
 */
export function splitRowOptionA(
  state: ActiveGridState,
  targetRowId: string
): { nextState: ActiveGridState; newRowId: string } | null {
  const rowIndex = state.rows.findIndex((r) => r.id === targetRowId);
  if (rowIndex === -1) return null;

  const parentRow = state.rows[rowIndex];
  const newRowId = generateGridId('row');
  const newRow: GridRow = { id: newRowId };

  // Copy metadata fields, blank extraction fields
  for (const col of state.columns) {
    if (isMetadataColumn(col)) {
      newRow[col.id] = parentRow[col.id] ?? '';
    } else {
      newRow[col.id] = '';
    }
  }

  // Insert immediately after parent row
  const nextRows = [...state.rows];
  nextRows.splice(rowIndex + 1, 0, newRow);

  return {
    nextState: {
      ...state,
      rows: nextRows,
    },
    newRowId,
  };
}

export interface MergeColumnsOptions {
  columnIds: string[];
  newColumnName: string;
  delimiter: string;
  deleteSourceColumns?: boolean;
}

/**
 * Merges multiple columns into a single column with a configurable delimiter.
 * Optionally deletes the original source columns.
 */
export function mergeColumns(
  state: ActiveGridState,
  options: MergeColumnsOptions
): ActiveGridState {
  const { columnIds, newColumnName, delimiter, deleteSourceColumns = false } = options;
  if (columnIds.length < 2) return state;

  const selectedColSet = new Set(columnIds);
  const firstIndex = state.columns.findIndex((c) => selectedColSet.has(c.id));
  const insertIndex = firstIndex === -1 ? state.columns.length : firstIndex;

  const newColId = generateGridId('col');
  const newCol: GridColumn = {
    id: newColId,
    name: newColumnName.trim() || 'Merged Column',
    type: 'text',
  };

  // Build new rows
  const nextRows: GridRow[] = state.rows.map((row) => {
    const valuesToJoin: string[] = [];
    for (const colId of columnIds) {
      const val = row[colId];
      if (val !== undefined && val !== null) {
        const str = String(val).trim();
        if (str.length > 0) {
          valuesToJoin.push(str);
        }
      }
    }

    const mergedValue = valuesToJoin.join(delimiter);
    const updatedRow: GridRow = {
      ...row,
      [newColId]: mergedValue,
    };

    if (deleteSourceColumns) {
      for (const colId of columnIds) {
        delete updatedRow[colId];
      }
    }

    return updatedRow;
  });

  // Build new columns
  let nextColumns = [...state.columns];
  if (deleteSourceColumns) {
    nextColumns = nextColumns.filter((c) => !selectedColSet.has(c.id));
    // Determine new insertion position in pruned column array
    const prunedFirstIndex = state.columns
      .slice(0, insertIndex)
      .filter((c) => !selectedColSet.has(c.id)).length;
    nextColumns.splice(prunedFirstIndex, 0, newCol);
  } else {
    nextColumns.splice(insertIndex + 1, 0, newCol);
  }

  return {
    ...state,
    columns: nextColumns,
    rows: nextRows,
  };
}

/**
 * Preview how a specific row will be merged.
 */
export function previewMergedRow(
  row: GridRow,
  columnIds: string[],
  delimiter: string
): string {
  const values: string[] = [];
  for (const colId of columnIds) {
    const val = row[colId];
    if (val !== undefined && val !== null) {
      const str = String(val).trim();
      if (str.length > 0) {
        values.push(str);
      }
    }
  }
  return values.join(delimiter);
}

/**
 * Merges multiple rows into a single consolidated row:
 * - If cell content across rows is exact same, keep one.
 * - Else (if content differs), merge them as bullet-separated items.
 * The consolidated row replaces the selected rows at the position of the first selected row.
 */
export function mergeRows(
  state: ActiveGridState,
  rowIds: string[]
): { nextState: ActiveGridState; mergedRowId: string } | null {
  if (rowIds.length < 2) return null;

  const targetIdSet = new Set(rowIds);
  const selectedRows = state.rows.filter((r) => targetIdSet.has(r.id));
  if (selectedRows.length < 2) return null;

  const firstIndex = state.rows.findIndex((r) => targetIdSet.has(r.id));
  if (firstIndex === -1) return null;

  const mergedRowId = generateGridId('row');
  const mergedRow: GridRow = { id: mergedRowId };

  for (const col of state.columns) {
    const rawValues = selectedRows
      .map((r) => (r[col.id] !== undefined && r[col.id] !== null ? String(r[col.id]).trim() : ''))
      .filter((v) => v.length > 0);

    if (rawValues.length === 0) {
      mergedRow[col.id] = '';
      continue;
    }

    // Deduplicate while preserving first-seen order
    const uniqueValues: string[] = [];
    const seen = new Set<string>();

    for (const val of rawValues) {
      const subItems = val.includes('\n')
        ? val.split('\n').map((s) => s.replace(/^[•\s*-]+/, '').trim()).filter((s) => s.length > 0)
        : [val.replace(/^[•\s*-]+/, '').trim()];

      for (const item of subItems) {
        if (!seen.has(item)) {
          seen.add(item);
          uniqueValues.push(item);
        }
      }
    }

    if (uniqueValues.length === 0) {
      mergedRow[col.id] = '';
    } else if (uniqueValues.length === 1) {
      // Content is exact same across rows: keep one
      mergedRow[col.id] = uniqueValues[0];
    } else {
      // Content differs across rows: merge as bullet separated
      mergedRow[col.id] = uniqueValues.map((v) => `• ${v}`).join('\n');
    }
  }

  // Remove original selected rows, insert consolidated row at original firstIndex
  const nextRows = state.rows.filter((r) => !targetIdSet.has(r.id));
  nextRows.splice(firstIndex, 0, mergedRow);

  return {
    nextState: {
      ...state,
      rows: nextRows,
    },
    mergedRowId,
  };
}

/**
 * Deletes multiple rows by ID.
 */
export function deleteRowsById(state: ActiveGridState, rowIds: string[]): ActiveGridState {
  const toDelete = new Set(rowIds);
  return {
    ...state,
    rows: state.rows.filter((r) => !toDelete.has(r.id)),
  };
}
