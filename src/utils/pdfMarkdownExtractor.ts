/**
 * PDF DOI Resolver Utilities
 * Client-side extraction and normalization of DOIs from PDF metadata and text layers.
 */

import type * as pdfjsLib from 'pdfjs-dist';

/**
 * Sanitizes a candidate DOI string by stripping trailing punctuation and wrapping artifacts.
 */
export function cleanDoi(raw: string): string {
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  cleaned = cleaned.replace(/^doi:\s*/i, '');
  cleaned = cleaned.replace(/[\s.,;:)]+$/, '');
  return cleaned.trim();
}

/**
 * Extracts a DOI from PDF document metadata or page text content.
 */
export async function extractDoiFromPdf(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
): Promise<string | null> {
  const doiRegex = /\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+\b/g;

  // 1. Check embedded PDF document metadata
  try {
    const meta = await pdfDoc.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;

    if (info) {
      for (const val of Object.values(info)) {
        if (typeof val === 'string') {
          const match = val.match(doiRegex);
          if (match?.[0]) {
            return cleanDoi(match[0]);
          }
        }
      }
    }

    if (meta?.metadata) {
      const metadataObj = meta.metadata as unknown as {
        getAll?: () => Record<string, unknown>;
      };
      if (typeof metadataObj.getAll === 'function') {
        const allMeta = metadataObj.getAll();
        for (const val of Object.values(allMeta)) {
          if (typeof val === 'string') {
            const match = val.match(doiRegex);
            if (match?.[0]) {
              return cleanDoi(match[0]);
            }
          }
        }
      }
    }
  } catch {
    // PDF metadata inspection fallback
  }

  // 2. Scan text content of the first 2 pages (where academic DOIs typically appear)
  const maxScanPages = Math.min(2, pdfDoc.numPages);
  for (let p = 1; p <= maxScanPages; p++) {
    try {
      const page = await pdfDoc.getPage(p);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ('str' in item ? (item.str as string) : ''))
        .join(' ');

      const matches = text.match(doiRegex);
      if (matches && matches.length > 0) {
        for (const raw of matches) {
          const candidate = cleanDoi(raw);
          if (candidate.length > 7 && candidate.includes('/')) {
            return candidate;
          }
        }
      }
    } catch {
      // Continue to next page
    }
  }

  return null;
}
