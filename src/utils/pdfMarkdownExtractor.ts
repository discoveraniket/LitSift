/**
 * PDF Markdown Extractor & DOI Resolver Utilities
 * Client-side extraction of DOIs and structured Markdown from PDF documents.
 */

import * as pdfjsLib from 'pdfjs-dist';

export interface ExtractedPdfContent {
  title: string;
  doi?: string;
  markdown: string;
  pageCount: number;
}

/**
 * Sanitizes a candidate DOI string by stripping trailing punctuation and wrapping artifacts.
 */
export function cleanDoi(raw: string): string {
  let cleaned = raw.trim();
  // Strip URL prefixes if present
  cleaned = cleaned.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  cleaned = cleaned.replace(/^doi:\s*/i, '');

  // Strip trailing punctuation often caught by regex (e.g. "10.1016/j.cell.2023.01.002.")
  cleaned = cleaned.replace(/[\s.,;:)]+$/, '');
  return cleaned.trim();
}

/**
 * Extracts a DOI from PDF document metadata or page text content.
 */
export async function extractDoiFromPdf(pdfDoc: pdfjsLib.PDFDocumentProxy): Promise<string | null> {
  const doiRegex = /\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+\b/g;

  // 1. Check embedded PDF document metadata
  try {
    const meta = await pdfDoc.getMetadata();
    const info = meta?.info as Record<string, unknown> | undefined;

    if (info) {
      for (const val of Object.values(info)) {
        if (typeof val === 'string') {
          const match = val.match(doiRegex);
          if (match && match[0]) {
            return cleanDoi(match[0]);
          }
        }
      }
    }

    if (meta?.metadata) {
      const metadataObj = meta.metadata as unknown as { getAll?: () => Record<string, unknown> };
      if (typeof metadataObj.getAll === 'function') {
        const allMeta = metadataObj.getAll();
        for (const val of Object.values(allMeta)) {
          if (typeof val === 'string') {
            const match = val.match(doiRegex);
            if (match && match[0]) {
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
        // Return the first valid cleaned DOI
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

interface TextLine {
  text: string;
  fontSize: number;
  y: number;
}

/**
 * Extracts clean, structured Markdown from a PDF document using layout heuristics.
 */
export async function extractMarkdownFromPdf(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  fallbackTitle: string
): Promise<ExtractedPdfContent> {
  const detectedDoi = await extractDoiFromPdf(pdfDoc);

  let detectedTitle = '';
  const sections: { title?: string; paragraphs: string[] }[] = [];
  let currentParagraph = '';
  let currentSectionTitle: string | undefined = undefined;
  let currentSectionParagraphs: string[] = [];

  // Track font sizes to identify headings
  const fontSizes: number[] = [];

  // Pass 1: Scan Page 1 to estimate Title and base font size
  try {
    const page1 = await pdfDoc.getPage(1);
    const content1 = await page1.getTextContent();
    for (const item of content1.items) {
      if ('str' in item && typeof item.str === 'string' && item.str.trim()) {
        const height = Math.abs((item.transform as number[])[3] || 12);
        fontSizes.push(height);
      }
    }
  } catch {
    // ignore
  }

  // Calculate median body font size
  fontSizes.sort((a, b) => a - b);
  const medianFontSize = fontSizes.length > 0 ? fontSizes[Math.floor(fontSizes.length / 2)] : 11;
  const headingThreshold = medianFontSize * 1.25;

  // Process all pages
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
    try {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();

      // Group items into lines based on Y coordinate proximity
      const items = content.items
        .filter((it) => 'str' in it && typeof it.str === 'string' && it.str.trim())
        .map((it) => {
          const transform = (it as any).transform as number[];
          const x = transform[4];
          const y = transform[5];
          const fontSize = Math.abs(transform[3] || 10);
          return { str: (it as any).str as string, x, y, fontSize };
        });

      // Sort items: Top to Bottom (Y descending), then Left to Right (X ascending)
      items.sort((a, b) => {
        const yDiff = b.y - a.y;
        if (Math.abs(yDiff) > 3) return yDiff;
        return a.x - b.x;
      });

      const lines: TextLine[] = [];
      let currentLine: TextLine | null = null;

      for (const item of items) {
        if (!currentLine) {
          currentLine = { text: item.str, fontSize: item.fontSize, y: item.y };
        } else if (Math.abs(currentLine.y - item.y) <= 3) {
          // Same line: append
          currentLine.text += (currentLine.text.endsWith('-') ? '' : ' ') + item.str;
          currentLine.fontSize = Math.max(currentLine.fontSize, item.fontSize);
        } else {
          // New line
          lines.push({
            text: currentLine.text.trim(),
            fontSize: currentLine.fontSize,
            y: currentLine.y,
          });
          currentLine = { text: item.str, fontSize: item.fontSize, y: item.y };
        }
      }
      if (currentLine && currentLine.text.trim()) {
        lines.push({
          text: currentLine.text.trim(),
          fontSize: currentLine.fontSize,
          y: currentLine.y,
        });
      }

      // Infer paper title from page 1 top-most large font block
      if (pageNum === 1 && !detectedTitle) {
        const titleCandidates = lines.filter((l) => l.fontSize >= medianFontSize * 1.35);
        if (titleCandidates.length > 0) {
          detectedTitle = titleCandidates.slice(0, 3).map((l) => l.text).join(' ').trim();
        }
      }

      // Academic section heading regex patterns
      const academicHeadingRegex = /^(?:[0-9IVXLCDM]+\.?\s*)?(?:Abstract|Introduction|Background|Methods?|Materials? and Methods?|Related Work|Architecture|Implementation|Results?|Discussion|Evaluation|Conclusion|Future Work|Acknowledgements?|References)(?::|\b)/i;

      for (const line of lines) {
        // Skip page numbers or headers
        if (/^\d+$/.test(line.text) || line.text.toLowerCase().includes('downloaded from') || line.text.toLowerCase().includes('copyright')) {
          continue;
        }

        const isHeading =
          line.fontSize >= headingThreshold ||
          (line.text.length < 60 && academicHeadingRegex.test(line.text));

        if (isHeading) {
          if (currentParagraph.trim()) {
            currentSectionParagraphs.push(currentParagraph.trim());
            currentParagraph = '';
          }
          if (currentSectionParagraphs.length > 0 || currentSectionTitle) {
            sections.push({
              title: currentSectionTitle,
              paragraphs: currentSectionParagraphs,
            });
            currentSectionParagraphs = [];
          }
          currentSectionTitle = line.text.replace(/^#+\s*/, '').trim();
        } else {
          // Regular body line: handle hyphenated line breaks
          if (currentParagraph.endsWith('-')) {
            currentParagraph = currentParagraph.slice(0, -1) + line.text;
          } else if (currentParagraph) {
            currentParagraph += ' ' + line.text;
          } else {
            currentParagraph = line.text;
          }

          // If line ends with period or semicolon and looks like paragraph end
          if (line.text.endsWith('.') && line.text.length < 80) {
            currentSectionParagraphs.push(currentParagraph.trim());
            currentParagraph = '';
          }
        }
      }

      if (currentParagraph.trim()) {
        currentSectionParagraphs.push(currentParagraph.trim());
        currentParagraph = '';
      }
    } catch {
      // Continue to next page
    }
  }

  if (currentParagraph.trim()) {
    currentSectionParagraphs.push(currentParagraph.trim());
  }
  if (currentSectionParagraphs.length > 0 || currentSectionTitle) {
    sections.push({
      title: currentSectionTitle,
      paragraphs: currentSectionParagraphs,
    });
  }

  const finalTitle = detectedTitle || fallbackTitle;

  // Build structured Markdown output with frontmatter
  const frontmatterLines: string[] = [
    '---',
    `title: "${finalTitle.replace(/"/g, '\\"')}"`,
  ];
  if (detectedDoi) {
    frontmatterLines.push(`doi: "${detectedDoi}"`);
  }
  frontmatterLines.push('source: "offline-pdf-extraction"');
  frontmatterLines.push('isOfflineConverted: true');
  frontmatterLines.push(`extractedAt: ${Date.now()}`);
  frontmatterLines.push('---');

  const bodyParts: string[] = [
    `# ${finalTitle}\n`,
  ];

  for (const sec of sections) {
    if (sec.title && sec.title !== finalTitle) {
      bodyParts.push(`\n## ${sec.title}\n`);
    }
    for (const p of sec.paragraphs) {
      if (p.trim()) {
        bodyParts.push(`${p.trim()}\n`);
      }
    }
  }

  const markdown = `${frontmatterLines.join('\n')}\n\n${bodyParts.join('\n')}`;

  return {
    title: finalTitle,
    doi: detectedDoi || undefined,
    markdown,
    pageCount: pdfDoc.numPages,
  };
}
