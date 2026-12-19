import type React from 'react';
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
  parsedMarkdown: ParsedMarkdownFile;
  rawMarkdown: string;
  fileBase: string;
  assetUrlMap: Record<string, string>;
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
  parsedMarkdown,
  rawMarkdown,
  fileBase,
  assetUrlMap,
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
}) => (
  <div className="flex-1 overflow-hidden relative">
    {activeFormat === 'reading' &&
      (rawMarkdown ||
      parsedMarkdown.bodyMarkdown ||
      parsedMarkdown.metadata.title ? (
        <MarkdownReaderView
          parsed={parsedMarkdown}
          onRefetch={onRefetch}
          resolveImageUrl={(src) => assetUrlMap[src]}
        />
      ) : (
        <div className="flex flex-col items-center justify-center h-full text-xs text-[#8b949e] space-y-3 select-none">
          <FileText className="w-8 h-8 text-[#555555]" />
          <div className="text-sm font-medium text-[#cccccc]">
            No Markdown Text Available
          </div>
          <p className="text-xs text-[#7d8590] max-w-sm text-center">
            This PDF does not have an accompanying Markdown file in the
            workspace.
          </p>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={onAcquireMarkdown}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#1f6feb] hover:bg-[#388bfd] text-white transition-colors cursor-pointer"
            >
              Acquire or Convert Markdown
            </button>
            <button
              type="button"
              onClick={onBackToPdf}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#58a6ff] border border-[#363b42] transition-colors cursor-pointer"
            >
              Back to PDF View
            </button>
          </div>
        </div>
      ))}
    {activeFormat === 'pdf' &&
      (loadingPdf ? (
        <LoadingIndicator message="Checking PDF..." />
      ) : pdfBlob ? (
        <PdfReaderView
          pdfBlob={pdfBlob}
          fileName={`${fileBase}.pdf`}
          fileBase={fileBase}
        />
      ) : (
        <div className="flex flex-col items-center justify-center h-full text-xs text-[#8b949e] space-y-3 select-none">
          <FileText className="w-8 h-8 text-[#555555]" />
          <div className="text-sm font-medium text-[#cccccc]">
            No PDF Attached
          </div>
          <p className="text-xs text-[#7d8590] max-w-sm text-center">
            This paper does not have an attached PDF yet. You can auto-download
            open access copies or attach your local file.
          </p>
          <button
            type="button"
            onClick={onAcquirePdf}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#58a6ff] border border-[#363b42] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Attach or Download PDF</span>
          </button>
        </div>
      ))}
    {activeFormat === 'llm' &&
      (loadingText ? (
        <LoadingIndicator message="Preparing LLM context..." />
      ) : llmError ? (
        <div className="flex flex-col items-center justify-center h-full space-y-3 px-6 text-center">
          <p role="alert" className="text-xs text-[#ff7b72] max-w-lg">
            Could not prepare LLM context: {llmError}
          </p>
          <button
            type="button"
            onClick={onRetryLlmContext}
            className="px-3 py-1.5 rounded text-xs bg-[#21262d] border border-[#363b42] text-[#cccccc] hover:bg-[#30363d] cursor-pointer"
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

const LoadingIndicator: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex items-center justify-center h-full text-xs text-[#8b949e] space-x-2">
    <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
    <span>{message}</span>
  </div>
);
