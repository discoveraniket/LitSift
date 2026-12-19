import type * as pdfjsLib from 'pdfjs-dist';
import { type TocItem, slugifyHeading } from './tocParser';

interface PdfOutlineItem {
  title?: string;
  dest?: string | unknown[] | null;
  items?: unknown[];
}

/**
 * Extracts native PDF outline bookmarks and resolves destination page numbers.
 * Falls back to basic page milestone items if no outline exists.
 */
export async function extractOutlineFromPdf(
  doc: pdfjsLib.PDFDocumentProxy,
  fallbackToPages = false,
): Promise<TocItem[]> {
  try {
    const outline = await doc.getOutline();
    const results: TocItem[] = [];
    const existingSlugs = new Set<string>();

    if (outline && outline.length > 0) {
      const processItems = async (items: PdfOutlineItem[], level: 2 | 3) => {
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          let pageNumber = 1;

          try {
            let dest = item.dest;
            if (typeof dest === 'string') {
              dest = await doc.getDestination(dest);
            }
            if (Array.isArray(dest) && dest.length > 0) {
              const ref = dest[0] as Parameters<typeof doc.getPageIndex>[0];
              const pageIdx = await doc.getPageIndex(ref);
              pageNumber = pageIdx + 1;
            }
          } catch {
            // Keep default pageNumber 1 on destination resolution error
          }

          const rawTitle = item.title || `Section ${results.length + 1}`;
          const cleanTitle = Array.from(rawTitle)
            .filter((char) => {
              const code = char.charCodeAt(0);
              return code >= 32 && code !== 127;
            })
            .join('')
            .trim();
          const id = slugifyHeading(cleanTitle, existingSlugs);

          results.push({
            id,
            title: cleanTitle,
            level,
            index: results.length,
            pageNumber,
          });

          if (item.items && item.items.length > 0 && level < 3) {
            await processItems(item.items as PdfOutlineItem[], 3);
          }
        }
      };

      await processItems(outline as unknown as PdfOutlineItem[], 2);
      return results;
    }

    // Fallback: If no document outline exists and fallback is enabled, generate page milestones
    if (fallbackToPages && doc.numPages > 1) {
      for (let p = 1; p <= doc.numPages; p++) {
        results.push({
          id: `page-${p}`,
          title: `Page ${p}`,
          level: 2,
          index: p - 1,
          pageNumber: p,
        });
      }
    }

    return results;
  } catch (err) {
    console.warn('Error extracting PDF outline bookmarks:', err);
    return [];
  }
}
