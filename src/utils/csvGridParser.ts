/**
 * Universal Tabular Parser & Export Utility (Powered by Papa Parse)
 * Handles auto-delimiter sniffing (CSV, TSV, semicolon, pipe), UTF-8/UTF-16 BOM,
 * RFC 4180 quotes, multiline values, header deduplication, and row normalization.
 */

import Papa from 'papaparse';
import type { GridColumn, GridRow } from '../services/gridStateService';

export interface ParsedCsvResult {
  headers: string[];
  rows: string[][];
  delimiter?: string;
}

export interface ParsedGridResult extends ParsedCsvResult {
  columns: GridColumn[];
  gridRows: GridRow[];
}

/**
 * Strips UTF-8 and UTF-16 Byte Order Marks (BOM) from the beginning of text.
 */
export function stripBom(text: string): string {
  if (!text) return '';
  return text.replace(/^[\uFEFF\uFFFE]/, '');
}

/**
 * Cleans, sanitizes, and deduplicates column headers.
 * Empty headers become "Column_N". Duplicate headers become "Name_1", "Name_2".
 */
export function sanitizeHeaders(rawHeaders: string[]): string[] {
  const seenCounts = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    let name = (raw || '').trim();
    if (!name) {
      name = `Column_${idx + 1}`;
    }

    const lower = name.toLowerCase();
    const count = seenCounts.get(lower) || 0;
    seenCounts.set(lower, count + 1);

    if (count > 0) {
      return `${name}_${count}`;
    }
    return name;
  });
}

/**
 * Universal parser for any tabular format (CSV, TSV, DSV, Semicolon).
 * Automatically detects delimiter, normalizes ragged rows, and constructs
 * ready-to-use GridColumn and GridRow structures.
 */
export function parseTabularText(
  raw: string,
  filename?: string,
): ParsedGridResult {
  const clean = stripBom(raw || '');
  if (!clean.trim()) {
    return { headers: [], rows: [], delimiter: ',', columns: [], gridRows: [] };
  }

  // Papa Parse auto-delimiter sniffing (empty string triggers automatic sniffing)
  const parsed = Papa.parse<string[]>(clean, {
    delimiter: '',
    skipEmptyLines: 'greedy',
    header: false,
  });

  const data = parsed.data || [];
  if (data.length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter: parsed.meta?.delimiter || ',',
      columns: [],
      gridRows: [],
    };
  }

  // Row 0 is headers
  const rawHeaders = data[0].map((h) => String(h ?? '').trim());
  const headers = sanitizeHeaders(rawHeaders);
  const colCount = headers.length;
  const detectedDelimiter = parsed.meta?.delimiter || ',';

  // Normalize data rows
  const rows: string[][] = [];
  for (let i = 1; i < data.length; i++) {
    const rawRow = data[i];
    // Skip rows that are completely empty
    if (!rawRow || rawRow.every((val) => !String(val ?? '').trim())) {
      continue;
    }

    const rowCells: string[] = [];
    for (let c = 0; c < colCount; c++) {
      rowCells.push(c < rawRow.length ? String(rawRow[c] ?? '') : '');
    }
    rows.push(rowCells);
  }

  // Build strongly typed GridColumns
  const columns: GridColumn[] = headers.map((headerName, colIdx) => {
    const lower = headerName.toLowerCase();
    const isDoi = lower.includes('doi');
    const isMetadata =
      isDoi ||
      lower.includes('title') ||
      lower.includes('author') ||
      lower.includes('institution') ||
      lower.includes('affiliation') ||
      lower.includes('orcid') ||
      lower.includes('journal') ||
      lower.includes('license') ||
      lower.includes('pmid') ||
      lower.includes('pmcid') ||
      lower.includes('year');

    // Create a safe, unique column identifier
    const safeKey = headerName.replace(/[^a-zA-Z0-9_]/g, '_');
    const colId = `col_${colIdx}_${safeKey}`;

    return {
      id: colId,
      name: headerName,
      type: isDoi ? 'doi' : 'text',
      isMetadata,
      isEssential: isDoi,
    };
  });

  // Build strongly typed GridRows with unique IDs
  const prefix = filename ? filename.replace(/[^a-zA-Z0-9]/g, '_') : 'row';
  const gridRows: GridRow[] = rows.map((cells, rowIdx) => {
    const rowId = `${prefix}_${rowIdx + 1}`;
    const rowObj: GridRow = { id: rowId };
    for (const [colIdx, col] of columns.entries()) {
      rowObj[col.id] = cells[colIdx] ?? '';
    }
    return rowObj;
  });

  return {
    headers,
    rows,
    delimiter: detectedDelimiter,
    columns,
    gridRows,
  };
}

/**
 * Backwards-compatible CSV parser function.
 * Delegates directly to universal parser to immediately benefit from Papa Parse.
 */
export function parseCsvText(raw: string): ParsedCsvResult {
  const result = parseTabularText(raw);
  return {
    headers: result.headers,
    rows: result.rows,
    delimiter: result.delimiter,
  };
}

/**
 * Exports columns and rows to RFC 4180 compliant delimited text (CSV, TSV).
 */
export function exportGridToDelimitedText(
  columns: GridColumn[],
  rows: GridRow[],
  delimiter = ',',
): string {
  if (columns.length === 0) return '';
  const fields = columns.map((c) => c.name);
  const data = rows.map((r) => columns.map((c) => r[c.id] ?? ''));

  return Papa.unparse(
    {
      fields,
      data,
    },
    {
      delimiter,
      newline: '\n',
      quotes: false, // Quotes will only be added where necessary (RFC 4180)
    },
  );
}
