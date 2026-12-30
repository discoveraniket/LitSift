import type { RawExtractedRow } from './types';
import { navigateWorkbench } from '../../services/workbenchCommandService';
import {
  loadActiveGridState,
  saveActiveGridState,
  type GridRow,
} from '../../services/gridStateService';
import type { ProvenanceAnchor } from '../../services/provenanceService';
import {
  applyMetadataToRow,
  normalizeDoi,
  type ResolvedDoiMetadata,
} from '../../services/doiMetadataService';
import { isMeaningfulCellValue } from '../../utils/gridOperations';

export function insertValidatedRows(
  rows: RawExtractedRow[],
  paperDoi: string,
  paperTitle: string,
  paperFileBase?: string,
  resolvedMetadata?: ResolvedDoiMetadata | null,
  unresolvedMetadataColumns?: string[],
  paperMeta: Record<string, string> = {},
  paperMetaEvidence: Record<string, string> = {},
  rowKeyCols: string[] = [],
): {
  insertedCount: number;
  skippedCount: number;
  insertedRowKeys: Array<Record<string, string>>;
  extractedDoi?: string;
} {
  const state = loadActiveGridState();
  const columns = [...state.columns];

  // Resolve DOI column
  const doiCol = columns.find(
    (c) =>
      c.type === 'doi' ||
      c.name.toLowerCase().includes('doi') ||
      c.id === 'doi',
  );

  // Determine canonical DOI: prefer explicitly passed paperDoi, fallback to discovered DOI from rows
  let canonicalDoi = normalizeDoi(paperDoi);
  if (!canonicalDoi) {
    for (const r of rows) {
      if (r._doi) {
        const cleaned = normalizeDoi(r._doi);
        if (cleaned?.includes('/')) {
          canonicalDoi = cleaned;
          break;
        }
      }
      // Also check if model placed DOI in any column named DOI
      for (const [colName, val] of Object.entries(r.data)) {
        if (colName.toLowerCase().includes('doi')) {
          const cleaned = normalizeDoi(val);
          if (cleaned?.includes('/')) {
            canonicalDoi = cleaned;
            break;
          }
        }
      }
      if (canonicalDoi) break;
    }
  }

  const newRows: GridRow[] = [];
  const insertedRowKeys: Array<Record<string, string>> = [];
  let skippedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const extracted = rows[i];
    const rowId = `row_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
    let row: GridRow = { id: rowId };

    // Initialize all columns with empty string
    for (const col of columns) {
      row[col.id] = '';
    }

    // Set DOI value on row if DOI column exists
    if (doiCol && canonicalDoi) {
      row[doiCol.id] = canonicalDoi;
    }

    // Fill programmatic metadata (Paper Title, Author, Email, Institution, ORCID, Journal, Year, etc.)
    if (resolvedMetadata) {
      row = applyMetadataToRow(row, columns, resolvedMetadata).updatedRow;
    }

    // Attach paper-level LLM fallback metadata (_paperMeta) for unresolved metadata columns
    const metaLookup = new Map<string, { val: string; quote?: string }>();
    for (const [k, v] of Object.entries(paperMeta)) {
      const evKey = Object.keys(paperMetaEvidence).find(
        (ek) => ek.trim().toLowerCase() === k.trim().toLowerCase(),
      );
      metaLookup.set(k.trim().toLowerCase(), {
        val: v,
        quote: evKey ? paperMetaEvidence[evKey] : undefined,
      });
    }

    if (unresolvedMetadataColumns && unresolvedMetadataColumns.length > 0) {
      for (const metaColName of unresolvedMetadataColumns) {
        const col = columns.find(
          (c) =>
            c.name.trim().toLowerCase() === metaColName.trim().toLowerCase(),
        );
        if (!col) continue;
        if (String(row[col.id] ?? '').trim()) continue;
        const matched = metaLookup.get(col.name.trim().toLowerCase());
        row[col.id] = matched?.val?.trim() || 'Not reported';
      }
    }

    // Fill extracted data by matching column names
    for (const col of columns) {
      const value = extracted.data[col.name];
      if (value !== undefined) {
        row[col.id] = value;
      }
    }

    // Ensure DOI column is not overwritten with empty if canonicalDoi is resolved
    if (doiCol && canonicalDoi && !row[doiCol.id]) {
      row[doiCol.id] = canonicalDoi;
    }

    // Attach provenance anchor (_evidence and _paperMetaEvidence → quote)
    const baseAnchor: ProvenanceAnchor = {
      doi: canonicalDoi || undefined,
      fileBase: paperFileBase || undefined,
    };

    const rowProvenance: Record<string, ProvenanceAnchor> = {};
    for (const col of columns) {
      const cellVal = row[col.id];
      if (!isMeaningfulCellValue(cellVal)) continue;

      if (!col.isMetadata) {
        const quote = extracted._evidence[col.name]?.trim();
        if (!quote) continue;
        rowProvenance[col.id] = {
          ...baseAnchor,
          quote: { exact: quote },
          cellValue: String(cellVal),
          columnName: col.name,
        };
      } else {
        const metaMatched = metaLookup.get(col.name.trim().toLowerCase());
        const cellText = String(cellVal).trim();
        if (metaMatched?.quote) {
          rowProvenance[col.id] = {
            ...baseAnchor,
            quote: { exact: metaMatched.quote },
            cellValue: cellText,
            columnName: col.name,
          };
        }
      }
    }
    row._provenance = rowProvenance;

    // Idempotency check: skip if identical row already exists
    const isDuplicate = state.rows.some((existing) => {
      if (doiCol && canonicalDoi && existing[doiCol.id] !== canonicalDoi)
        return false;
      return columns.every((col) => {
        if (col.isMetadata) return true;
        return (
          String(existing[col.id] || '').trim() ===
          String(row[col.id] || '').trim()
        );
      });
    });

    if (isDuplicate) {
      skippedCount++;
      continue;
    }

    const rowKeyTuple: Record<string, string> = {};
    for (const keyCol of rowKeyCols) {
      if (extracted.data[keyCol] !== undefined) {
        rowKeyTuple[keyCol] = extracted.data[keyCol];
      }
    }
    insertedRowKeys.push(rowKeyTuple);
    newRows.push(row);
  }

  if (newRows.length > 0) {
    const newState = {
      ...state,
      rows: [...state.rows, ...newRows],
    };
    saveActiveGridState(newState, {
      description: `Agent: Extract ${newRows.length} row(s) from "${paperTitle || canonicalDoi}"`,
      source: 'agent',
      affected: { rowIds: newRows.map((r) => r.id as string) },
    });

    // Reveal data grid
    navigateWorkbench('bottom_data_grid');
  }

  return {
    insertedCount: newRows.length,
    skippedCount,
    insertedRowKeys,
    extractedDoi: canonicalDoi || undefined,
  };
}
