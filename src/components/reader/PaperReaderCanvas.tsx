import type React from 'react';
import { useCallback, useRef, useState } from 'react';
import { FileText, Loader2, RefreshCw } from 'lucide-react';
import type {
  ParsedMarkdownFile,
  ReaderViewFormat,
} from '../../utils/paperReaderUtils';
import { CodeTextView } from './CodeTextView';
import { MarkdownReaderView } from './MarkdownReaderView';
import { PdfReaderView } from './PdfReaderView';

interface PaperReaderCanvasProps {
  activeFormat: ReaderViewFormat;
  isSplitView?: boolean;
  parsedMarkdown: ParsedMarkdownFile;
  rawMarkdown: string;
  fileBase: string;
  resolveImageUrl: (src: string) => string | undefined;
  onRefetch: () => Promise<boolean>;
  onAcquireMarkdown: () => void;
  onBackToPdf: () => void;
  loadingPdf: boolean;
  pdfBlob: Blob | null;
  onAcquirePdf: () => void;
  loadingText: boolean;
  llmError: string | null;
  onRetryLlmContext: () => void;
  llmContent: string | null;
  jsonContent: string | null;
}

export const PaperReaderCanvas: React.FC<PaperReaderCanvasProps> = ({
  activeFormat,
  isSplitView = false,
  parsedMarkdown,
  rawMarkdown,
  fileBase,
  resolveImageUrl,
  onRefetch,
  onAcquireMarkdown,
  onBackToPdf,
  loadingPdf,
  pdfBlob,
  onAcquirePdf,
  loadingText,
  llmError,
  onRetryLlmContext,
  llmContent,
  jsonContent,
}) => {
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState(50);

  const handleDividerMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.min(75, Math.max(25, pct)));
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      document.body.classList.remove('cursor-col-resize');
    };

    document.body.classList.add('cursor-col-resize');
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, []);

  const renderMarkdownPane = () =>
    rawMarkdown ||
    parsedMarkdown.bodyMarkdown ||
    parsedMarkdown.metadata.title ? (
      <MarkdownReaderView
        parsed={parsedMarkdown}
        onRefetch={onRefetch}
        resolveImageUrl={resolveImageUrl}
      />
    ) : (
      <div className="flex flex-col items-center justify-center h-full text-xs text-[var(--vs-fg-muted)] space-y-3 select-none p-4">
        <FileText className="w-8 h-8 opacity-60" />
        <div className="text-sm font-medium text-[var(--vs-fg-primary)]">
          No Markdown Text Available
        </div>
        <p className="text-xs text-[var(--vs-fg-muted)] max-w-sm text-center">
          This PDF does not have an accompanying Markdown file in the workspace.
        </p>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={onAcquireMarkdown}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--vs-accent)] hover:opacity-90 text-[var(--vs-fg-on-accent)] transition-opacity cursor-pointer"
          >
            Acquire or Convert Markdown
          </button>
          {!isSplitView && (
            <button
              type="button"
              onClick={onBackToPdf}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--vs-bg-menu)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-info)] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
            >
              Back to PDF View
            </button>
          )}
        </div>
      </div>
    );

  const renderPdfPane = () =>
    loadingPdf ? (
      <LoadingIndicator message="Checking PDF..." />
    ) : pdfBlob ? (
      <PdfReaderView
        pdfBlob={pdfBlob}
        fileName={`${fileBase}.pdf`}
        fileBase={fileBase}
      />
    ) : (
      <div className="flex flex-col items-center justify-center h-full text-xs text-[var(--vs-fg-muted)] space-y-3 select-none p-4">
        <FileText className="w-8 h-8 opacity-60" />
        <div className="text-sm font-medium text-[var(--vs-fg-primary)]">
          No PDF Attached
        </div>
        <p className="text-xs text-[var(--vs-fg-muted)] max-w-sm text-center">
          This paper does not have an attached PDF yet. You can auto-download
          open access copies or attach your local file.
        </p>
        <button
          type="button"
          onClick={onAcquirePdf}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--vs-bg-menu)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-info)] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Attach or Download PDF</span>
        </button>
      </div>
    );

  if (isSplitView && (activeFormat === 'reading' || activeFormat === 'pdf')) {
    return (
      <div
        ref={splitContainerRef}
        className="flex-1 flex h-full min-h-0 overflow-hidden relative"
      >
        <section
          aria-label="PDF pane"
          style={{ width: `${splitRatio}%` }}
          className="h-full min-w-0 overflow-hidden relative"
        >
          {renderPdfPane()}
        </section>

        <div
          title="Drag to resize split view (Double-click to reset to 50/50)"
          onMouseDown={handleDividerMouseDown}
          onDoubleClick={() => setSplitRatio(50)}
          className="w-[4px] h-full shrink-0 cursor-col-resize bg-[var(--vs-border-subtle)] hover:bg-[var(--vs-accent)] active:bg-[var(--vs-accent)] transition-colors z-10"
        />

        <section
          aria-label="Markdown pane"
          style={{ width: `${100 - splitRatio}%` }}
          className="h-full min-w-0 overflow-hidden relative"
        >
          {renderMarkdownPane()}
        </section>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-hidden relative">
      {activeFormat === 'reading' && renderMarkdownPane()}
      {activeFormat === 'pdf' && renderPdfPane()}
      {activeFormat === 'llm' &&
        (loadingText ? (
          <LoadingIndicator message="Preparing LLM context..." />
        ) : llmError ? (
          <div className="flex flex-col items-center justify-center h-full space-y-3 px-6 text-center">
            <p
              role="alert"
              className="text-xs text-[var(--vs-fg-danger)] max-w-lg"
            >
              Could not prepare LLM context: {llmError}
            </p>
            <button
              type="button"
              onClick={onRetryLlmContext}
              className="px-3 py-1.5 rounded text-xs bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-hover)] cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <div className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1">
              <CodeTextView
                content={llmContent || ''}
                language="xml"
                label={`${fileBase}.llm.txt`}
              />
            </div>
          </div>
        ))}
      {activeFormat === 'json' &&
        (loadingText ? (
          <LoadingIndicator message="Loading BioC JSON..." />
        ) : (
          <CodeTextView
            content={jsonContent || ''}
            language="json"
            label={`${fileBase}.json`}
          />
        ))}
      {activeFormat === 'source' && (
        <CodeTextView
          content={rawMarkdown}
          language="markdown"
          label={`${fileBase}.md`}
        />
      )}
    </div>
  );
};

const LoadingIndicator: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex items-center justify-center h-full text-xs text-[var(--vs-fg-muted)] space-x-2">
    <Loader2 className="w-4 h-4 animate-spin text-[var(--vs-fg-info)]" />
    <span>{message}</span>
  </div>
);
