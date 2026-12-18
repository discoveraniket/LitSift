/**
 * Canonical LLM-Facing Grid Row & Provenance Projection Utility.
 * Projects internal GridRow objects (opaque column IDs + verbose _provenance anchors)
 * into clean, token-efficient JSON keyed by column name with compact _quotes.
 */

import type { GridColumn, GridRow } from '../services/gridStateService';
import type { ProvenanceAnchor } from '../services/provenanceService';

export type CompactQuoteValue =
  | string
  | {
      quote: string;
      section?: string;
      page?: number;
    };

export interface ProjectGridRowOptions {
  /** Include non-empty verbatim provenance quotes under `_quotes` (default: true). */
  includeQuotes?: boolean;
}

export function extractProvenanceQuoteText(
  anchor?: ProvenanceAnchor | null,
): string | undefined {
  if (!anchor || anchor.quote === undefined || anchor.quote === null) {
    return undefined;
  }
  const raw =
    typeof anchor.quote === 'string'
      ? anchor.quote
      : typeof anchor.quote.exact === 'string'
        ? anchor.quote.exact
        : '';
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function formatCompactAnchor(
  anchor: ProvenanceAnchor,
): CompactQuoteValue | undefined {
  const quoteText = extractProvenanceQuoteText(anchor);
  if (!quoteText) return undefined;

  const section = anchor.section?.trim() || undefined;
  const page =
    typeof anchor.pageNumber === 'number' && anchor.pageNumber > 0
      ? anchor.pageNumber
      : undefined;

  if (!section && page === undefined) {
    return quoteText;
  }
  return {
    quote: quoteText,
    ...(section ? { section } : {}),
    ...(page !== undefined ? { page } : {}),
  };
}

export function projectGridRowForLlm(
  row: GridRow,
  columns: GridColumn[],
  options: ProjectGridRowOptions = {},
): Record<string, unknown> {
  const includeQuotes = options.includeQuotes ?? true;
  const projected: Record<string, unknown> = { id: row.id };

  for (const col of columns) {
    projected[col.name] = row[col.id] ?? '';
  }

  if (includeQuotes && row._provenance && typeof row._provenance === 'object') {
    const quotes: Record<string, CompactQuoteValue> = {};
    const handledColIds = new Set<string>();

    for (const col of columns) {
      const anchor = row._provenance[col.id];
      if (!anchor) continue;
      handledColIds.add(col.id);
      const compact = formatCompactAnchor(anchor);
      if (compact !== undefined) {
        quotes[col.name] = compact;
      }
    }

    for (const [key, anchor] of Object.entries(row._provenance)) {
      if (handledColIds.has(key) || !anchor) continue;
      const compact = formatCompactAnchor(anchor);
      if (compact !== undefined) {
        quotes[anchor.columnName?.trim() || key] = compact;
      }
    }

    if (Object.keys(quotes).length > 0) {
      projected._quotes = quotes;
    }
  }

  return projected;
}

export function projectGridRowsForLlm(
  rows: GridRow[],
  columns: GridColumn[],
  options: ProjectGridRowOptions = {},
): Array<Record<string, unknown>> {
  return rows.map((row) => projectGridRowForLlm(row, columns, options));
}
