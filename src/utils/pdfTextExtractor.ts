import { pdfjsLib } from './pdfHelper';

export type PdfTextExtractionProgress = (
  pageNumber: number,
  pageCount: number,
) => void;

export async function extractPdfText(
  pdfBytes: ArrayBuffer,
  onProgress?: PdfTextExtractionProgress,
): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({ data: pdfBytes.slice(0) });

  try {
    const document = await loadingTask.promise;
    const pageTexts: string[] = [];

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ')
        .trim();

      if (pageText) pageTexts.push(pageText);
      onProgress?.(pageNumber, document.numPages);
    }

    const text = pageTexts.join('\n\n');
    if (!text.trim()) {
      throw new Error(
        'PDF.js found no selectable text. This PDF may be scanned; import OCR-generated text or use a PDF-capable provider.',
      );
    }
    return text;
  } finally {
    await loadingTask.destroy();
  }
}
