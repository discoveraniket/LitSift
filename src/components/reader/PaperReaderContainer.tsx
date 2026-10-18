import React, { useState, useEffect } from 'react';
import { 
  ReaderViewFormat, 
  ParsedMarkdownFile, 
  parsePaperMarkdown, 
  getPaperFileBase, 
  detectAvailableFormats, 
  readWorkspaceTextFile,
  AvailableFormats,
  PaperMetadata,
} from '../../utils/paperReaderUtils';
import { MarkdownReaderView } from './MarkdownReaderView';
import { PdfReaderView } from './PdfReaderView';
import { CodeTextView } from './CodeTextView';
import { Loader2 } from 'lucide-react';
import { loadPreferredReaderFormat, savePreferredReaderFormat } from '../../utils/sessionManager';
import { resolveSingleIdentifier, downloadPaperToWorkspaceFolder } from '../../services/openAccessService';

interface PaperReaderContainerProps {
  filePath: string;
  initialContent?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  fileHandle?: FileSystemFileHandle;
  activeFormat?: ReaderViewFormat;
  onFormatChange?: (format: ReaderViewFormat) => void;
  onPaperInfoLoaded?: (info: { availableFormats: AvailableFormats; metadata: PaperMetadata; title: string }) => void;
}

export const PaperReaderContainer: React.FC<PaperReaderContainerProps> = ({
  filePath,
  initialContent = '',
  workspaceDirHandle,
  fileHandle,
  activeFormat: propActiveFormat,
  onFormatChange,
  onPaperInfoLoaded,
}) => {
  const isPdf = filePath.toLowerCase().endsWith('.pdf');
  const fileBase = getPaperFileBase(filePath);

  const [internalFormat, setInternalFormat] = useState<ReaderViewFormat>(() => {
    if (isPdf) return 'pdf';
    return loadPreferredReaderFormat() || 'reading';
  });

  const activeFormat = propActiveFormat ?? internalFormat;

  const setActiveFormat = (fmt: ReaderViewFormat) => {
    setInternalFormat(fmt);
    onFormatChange?.(fmt);
    if (!isPdf) savePreferredReaderFormat(fmt);
  };
  const [availableFormats, setAvailableFormats] = useState<{
    hasMarkdown: boolean;
    hasPdf: boolean;
    hasLlm: boolean;
    hasJson: boolean;
  }>({
    hasMarkdown: !isPdf,
    hasPdf: isPdf,
    hasLlm: false,
    hasJson: false,
  });

  const [rawMarkdown, setRawMarkdown] = useState<string>(initialContent);
  const [parsedMd, setParsedMd] = useState<ParsedMarkdownFile>(parsePaperMarkdown(initialContent));
  const [llmContent, setLlmContent] = useState<string | null>(null);
  const [jsonContent, setJsonContent] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(false);
  const [loadingText, setLoadingText] = useState<boolean>(false);

  // Sync markdown content or fetch from disk if initialContent is empty
  useEffect(() => {
    if (initialContent) {
      setRawMarkdown(initialContent);
      setParsedMd(parsePaperMarkdown(initialContent));
      return;
    }

    if (isPdf) return;

    let isCancelled = false;
    const fetchMarkdown = async () => {
      try {
        let text = '';
        if (fileHandle) {
          const file = await fileHandle.getFile();
          text = await file.text();
        } else if (workspaceDirHandle) {
          const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
          const fh = await papersDir.getFileHandle(`${fileBase}.md`);
          const file = await fh.getFile();
          text = await file.text();
        }
        if (!isCancelled && text) {
          setRawMarkdown(text);
          setParsedMd(parsePaperMarkdown(text));
        }
      } catch (err) {
        console.warn('Could not auto-load markdown in reader:', err);
      }
    };

    fetchMarkdown();
    return () => {
      isCancelled = true;
    };
  }, [initialContent, fileHandle, workspaceDirHandle, fileBase, isPdf]);

  // Detect which companion representations exist (.pdf, .llm.txt, .json)
  useEffect(() => {
    let isCancelled = false;
    const checkFormats = async () => {
      if (!workspaceDirHandle) return;
      const detected = await detectAvailableFormats(workspaceDirHandle, fileBase);
      if (!isCancelled) {
        const updated = {
          ...detected,
          hasMarkdown: detected.hasMarkdown || !isPdf,
          hasPdf: detected.hasPdf || isPdf,
        };
        setAvailableFormats(updated);
        if ((activeFormat === 'pdf' && !updated.hasPdf) || (activeFormat === 'llm' && !updated.hasLlm) || (activeFormat === 'json' && !updated.hasJson)) {
          setActiveFormat('reading');
        }
      }
    };
    checkFormats();
    return () => {
      isCancelled = true;
    };
  }, [workspaceDirHandle, fileBase, isPdf, activeFormat]);

  // Load representations on demand when format tab changes
  useEffect(() => {
    let isCancelled = false;

    const loadFormatData = async () => {
      if (activeFormat === 'llm' && llmContent === null && workspaceDirHandle) {
        setLoadingText(true);
        const text = await readWorkspaceTextFile(workspaceDirHandle, `.litsift/llm/${fileBase}.llm.txt`);
        if (!isCancelled) {
          setLlmContent(text || '<!-- LLM context file not found or empty -->');
          setLoadingText(false);
        }
      } else if (activeFormat === 'json' && jsonContent === null && workspaceDirHandle) {
        setLoadingText(true);
        const text = await readWorkspaceTextFile(workspaceDirHandle, `.litsift/data/${fileBase}.json`);
        if (!isCancelled) {
          setJsonContent(text || '{\n  "error": "BioC JSON format not found"\n}');
          setLoadingText(false);
        }
      } else if (activeFormat === 'pdf' && pdfBlob === null) {
        setLoadingPdf(true);
        try {
          if (fileHandle && isPdf) {
            const file = await fileHandle.getFile();
            if (!isCancelled) setPdfBlob(file);
          } else if (workspaceDirHandle) {
            const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
            const pdfHandle = await papersDir.getFileHandle(`${fileBase}.pdf`);
            const file = await pdfHandle.getFile();
            if (!isCancelled) setPdfBlob(file);
          }
        } catch (err) {
          console.warn('Could not load companion PDF file:', err);
        } finally {
          if (!isCancelled) setLoadingPdf(false);
        }
      }
    };

    loadFormatData();
    return () => {
      isCancelled = true;
    };
  }, [activeFormat, workspaceDirHandle, fileBase, fileHandle, isPdf, llmContent, jsonContent, pdfBlob]);

  // Notify parent of available formats and paper metadata
  useEffect(() => {
    onPaperInfoLoaded?.({
      availableFormats,
      metadata: parsedMd.metadata,
      title: parsedMd.metadata.title || fileBase,
    });
  }, [availableFormats, parsedMd, fileBase, onPaperInfoLoaded]);

  // Handle re-fetching article from open access sources
  const handleRefetch = async (): Promise<boolean> => {
    if (!workspaceDirHandle) return false;
    const id = parsedMd.metadata.doi || parsedMd.metadata.pmcid || parsedMd.metadata.pmid;
    if (!id) return false;

    try {
      const paper = await resolveSingleIdentifier(id);
      if (paper) {
        await downloadPaperToWorkspaceFolder(workspaceDirHandle, paper);
        const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
        const fh = await papersDir.getFileHandle(`${fileBase}.md`);
        const file = await fh.getFile();
        const text = await file.text();
        setRawMarkdown(text);
        setParsedMd(parsePaperMarkdown(text));
        return true;
      }
    } catch (e) {
      console.error('Failed to refetch paper:', e);
    }
    return false;
  };

  return (
    <div className="flex flex-col h-full bg-[#1f1f1f] overflow-hidden select-text">
      {/* Representation Canvas - directly mounted below Tab Bar */}
      <div className="flex-1 overflow-hidden relative">
        {activeFormat === 'reading' && <MarkdownReaderView parsed={parsedMd} onRefetch={handleRefetch} />}
        {activeFormat === 'pdf' && (loadingPdf ? <LoadingIndicator message="Loading PDF file..." /> : <PdfReaderView pdfBlob={pdfBlob} fileName={`${fileBase}.pdf`} />)}
        {activeFormat === 'llm' && (loadingText ? <LoadingIndicator message="Loading LLM context..." /> : <CodeTextView content={llmContent || ''} language="xml" label={`${fileBase}.llm.txt`} />)}
        {activeFormat === 'json' && (loadingText ? <LoadingIndicator message="Loading BioC JSON..." /> : <CodeTextView content={jsonContent || ''} language="json" label={`${fileBase}.json`} />)}
        {activeFormat === 'source' && <CodeTextView content={rawMarkdown} language="markdown" label={`${fileBase}.md`} />}
      </div>
    </div>
  );
};

const LoadingIndicator: React.FC<{ message: string }> = ({ message }) => (
  <div className="flex items-center justify-center h-full text-xs text-[#8b949e] space-x-2">
    <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
    <span>{message}</span>
  </div>
);

export default PaperReaderContainer;
