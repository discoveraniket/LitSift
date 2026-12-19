import { beforeEach, describe, expect, it, vi } from 'vitest';

const { extractPdfTextMock, setStatusBarMessageMock } = vi.hoisted(() => ({
  extractPdfTextMock: vi.fn(),
  setStatusBarMessageMock: vi.fn(),
}));

vi.mock('../src/utils/pdfTextExtractor', () => ({
  extractPdfText: extractPdfTextMock,
}));

vi.mock('../src/components/layout/StatusBar', () => ({
  setStatusBarMessage: setStatusBarMessageMock,
}));

import { resolvePaperDocumentSource } from '../src/agent/adapters/documentIngestionAdapter';
import { agentLogger } from '../src/agent/telemetry/logger';

function makeFile(name: string, text = ''): File {
  const bytes = new TextEncoder().encode('%PDF-test');
  return {
    name,
    size: bytes.byteLength,
    text: async () => text,
    arrayBuffer: async () => bytes.slice().buffer,
  } as File;
}

function makeWorkspace(files: Record<string, File>): FileSystemDirectoryHandle {
  const directory = {
    getFileHandle: async (name: string) => {
      const file = files[name];
      if (!file) throw new Error(`Missing file: ${name}`);
      return { getFile: async () => file };
    },
    getDirectoryHandle: async (name: string) => {
      throw new Error(`Missing directory: ${name}`);
    },
  };
  return directory as unknown as FileSystemDirectoryHandle;
}

const paper = {
  id: 'paper-1',
  pdfPath: 'paper.pdf',
  addedAt: 1,
  updatedAt: 1,
};

describe('resolvePaperDocumentSource PDF fallback', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses existing Markdown before trying PDF.js', async () => {
    const markdown = `# Existing paper\n\n${'Existing text. '.repeat(20)}`;

    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({
        'paper.pdf': makeFile('paper.pdf'),
        'paper.md': makeFile('paper.md', markdown),
      }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'openai-compatible',
      isLocalModel: true,
    });

    expect(result.success).toBe(true);
    expect(result.source?.kind).toBe('text');
    expect(result.source?.sourceDescription).toBe('paper.md');
    expect(extractPdfTextMock).not.toHaveBeenCalled();
  });

  it('uses an existing companion text file before trying PDF.js', async () => {
    const text = 'Existing text. '.repeat(20);

    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({
        'paper.pdf': makeFile('paper.pdf'),
        'paper.txt': makeFile('paper.txt', text),
      }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'openai-compatible',
      isLocalModel: true,
    });

    expect(result.success).toBe(true);
    expect(result.source?.sourceDescription).toBe('paper.txt');
    expect(extractPdfTextMock).not.toHaveBeenCalled();
  });

  it('uses PDF.js as the final local-model fallback and reports status', async () => {
    const infoSpy = vi.spyOn(agentLogger, 'info');
    extractPdfTextMock.mockImplementation(
      async (
        _bytes: ArrayBuffer,
        onProgress?: (pageNumber: number, pageCount: number) => void,
      ) => {
        onProgress?.(1, 2);
        onProgress?.(2, 2);
        return 'Extracted page text.';
      },
    );

    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({ 'paper.pdf': makeFile('paper.pdf') }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'openai-compatible',
      isLocalModel: true,
    });

    expect(result.success).toBe(true);
    expect(result.source).toMatchObject({
      kind: 'text',
      sourceDescription: 'paper.pdf (PDF.js text extraction)',
    });
    expect(result.source?.text).toContain('Extracted page text.');
    expect(extractPdfTextMock).toHaveBeenCalledOnce();
    expect(infoSpy).toHaveBeenCalledWith(
      'PDF',
      expect.stringContaining('page 2/2'),
    );
    expect(setStatusBarMessageMock).toHaveBeenCalledWith(
      'PDF text ready for "paper".',
      expect.objectContaining({ kind: 'success' }),
    );
    infoSpy.mockRestore();
  });

  it('keeps Gemini PDF ingestion direct and does not invoke PDF.js', async () => {
    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({ 'paper.pdf': makeFile('paper.pdf') }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'gemini',
      isLocalModel: false,
    });

    expect(result.success).toBe(true);
    expect(result.source?.kind).toBe('pdf_base64');
    expect(extractPdfTextMock).not.toHaveBeenCalled();
  });

  it('returns an actionable error and status when the PDF has no text', async () => {
    const error = new Error('No selectable text');
    extractPdfTextMock.mockRejectedValue(error);

    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({ 'paper.pdf': makeFile('paper.pdf') }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'openai-compatible',
      isLocalModel: true,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('No selectable text');
    expect(result.error).toContain('add a companion Markdown/text file');
    expect(setStatusBarMessageMock).toHaveBeenLastCalledWith(
      'PDF text extraction failed · Check Output',
      expect.objectContaining({ kind: 'error' }),
    );
  });

  it('does not use PDF.js for hosted text-only providers', async () => {
    const result = await resolvePaperDocumentSource({
      handle: makeWorkspace({ 'paper.pdf': makeFile('paper.pdf') }),
      paperBase: 'paper',
      resolvedPaper: paper,
      provider: 'openai-compatible',
      isLocalModel: false,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('requires text');
    expect(extractPdfTextMock).not.toHaveBeenCalled();
  });
});
