import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getDocumentMock } = vi.hoisted(() => ({
  getDocumentMock: vi.fn(),
}));

vi.mock('../src/utils/pdfHelper', () => ({
  pdfjsLib: { getDocument: getDocumentMock },
}));

import { extractPdfText } from '../src/utils/pdfTextExtractor';

function configureDocument(pages: string[][]) {
  const document = {
    numPages: pages.length,
    getPage: vi.fn(async (pageNumber: number) => ({
      getTextContent: vi.fn(async () => ({
        items: pages[pageNumber - 1].map((str) => ({ str })),
      })),
    })),
  };
  const loadingTask = {
    promise: Promise.resolve(document),
    destroy: vi.fn().mockResolvedValue(undefined),
  };
  getDocumentMock.mockReturnValue(loadingTask);
  return { document, loadingTask };
}

describe('extractPdfText', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('extracts selectable text from every page and reports progress', async () => {
    const { document, loadingTask } = configureDocument([
      ['First', 'page'],
      ['Second page'],
      ['Final page'],
    ]);
    const onProgress = vi.fn();

    await expect(extractPdfText(new ArrayBuffer(4), onProgress)).resolves.toBe(
      'First page\n\nSecond page\n\nFinal page',
    );

    expect(document.getPage).toHaveBeenCalledTimes(3);
    expect(onProgress.mock.calls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(loadingTask.destroy).toHaveBeenCalledOnce();
  });

  it('rejects PDFs that have no selectable text and releases the document', async () => {
    const { loadingTask } = configureDocument([[], ['  ']]);

    await expect(extractPdfText(new ArrayBuffer(4))).rejects.toThrow(
      'PDF.js found no selectable text.',
    );
    expect(loadingTask.destroy).toHaveBeenCalledOnce();
  });
});
