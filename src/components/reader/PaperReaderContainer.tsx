import React, { useState, useEffect, useCallback } from 'react';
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
import { PdfAcquisitionModal } from './PdfAcquisitionModal';
import { MarkdownAcquisitionModal } from './MarkdownAcquisitionModal';
import { CodeTextView } from './CodeTextView';
import { Loader2, FileText, RefreshCw } from 'lucide-react';
import { loadPreferredReaderFormat, savePreferredReaderFormat } from '../../utils/sessionManager';
import { 
  resolveSingleIdentifier, 
  downloadPaperToWorkspaceFolder,
  downloadPaperPdfToWorkspace,
} from '../../services/openAccessService';

interface PaperReaderContainerProps {
  filePath: string;
  initialContent?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  fileHandle?: FileSystemFileHandle;
  activeFormat?: ReaderViewFormat;
  onFormatChange?: (format: ReaderViewFormat) => void;
  onPaperInfoLoaded?: (info: { availableFormats: AvailableFormats; metadata: PaperMetadata; title: string }) => void;
  onRefreshWorkspace?: () => void;
}

export const PaperReaderContainer: React.FC<PaperReaderContainerProps> = ({
  filePath,
  initialContent = '',
  workspaceDirHandle,
  fileHandle,
  activeFormat: propActiveFormat,
  onFormatChange,
  onPaperInfoLoaded,
  onRefreshWorkspace,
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
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isAcquisitionModalOpen, setIsAcquisitionModalOpen] = useState<boolean>(false);
  const [isMdAcquisitionModalOpen, setIsMdAcquisitionModalOpen] = useState<boolean>(false);
  const [pdfArrayBuffer, setPdfArrayBuffer] = useState<ArrayBuffer | null>(null);

  // Maintain preloaded ArrayBuffer when pdfBlob is available
  useEffect(() => {
    let isCancelled = false;
    if (pdfBlob) {
      pdfBlob.arrayBuffer().then((buf) => {
        if (!isCancelled) setPdfArrayBuffer(buf);
      }).catch(() => {});
    } else {
      setPdfArrayBuffer(null);
    }
    return () => {
      isCancelled = true;
    };
  }, [pdfBlob]);

  // Sync markdown content or fetch from disk if initialContent is empty (even when opened as PDF)
  useEffect(() => {
    if (initialContent) {
      setRawMarkdown(initialContent);
      setParsedMd(parsePaperMarkdown(initialContent));
      return;
    }

    let isCancelled = false;
    const fetchMarkdown = async () => {
      try {
        let text = '';
        if (fileHandle && !isPdf) {
          const file = await fileHandle.getFile();
          text = await file.text();
        } else if (workspaceDirHandle) {
          // Look for {fileBase}.md in markdown/
          try {
            const mdDir = await workspaceDirHandle.getDirectoryHandle('markdown');
            const fh = await mdDir.getFileHandle(`${fileBase}.md`);
            const file = await fh.getFile();
            text = await file.text();
          } catch {
            // Look for {fileBase}.md in papers/ (legacy)
            try {
              const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
              const fh = await papersDir.getFileHandle(`${fileBase}.md`);
              const file = await fh.getFile();
              text = await file.text();
            } catch {
              // Look for {fileBase}.md in root workspace
              try {
                const fh = await workspaceDirHandle.getFileHandle(`${fileBase}.md`);
                const file = await fh.getFile();
                text = await file.text();
              } catch {
                // Companion markdown not found on disk
              }
            }
          }
        }

        if (!isCancelled && text) {
          setRawMarkdown(text);
          setParsedMd(parsePaperMarkdown(text));
          setAvailableFormats((prev) => ({ ...prev, hasMarkdown: true }));
        }
      } catch (err) {
        console.warn('Could not auto-load companion markdown in reader:', err);
      }
    };

    fetchMarkdown();
    return () => {
      isCancelled = true;
    };
  }, [initialContent, fileHandle, workspaceDirHandle, fileBase, isPdf]);

  // Handle auto-downloading open access PDF
  const handleAutoDownload = useCallback(async () => {
    if (!workspaceDirHandle) return;
    setIsDownloadingPdf(true);
    setDownloadError(null);

    try {
      const res = await downloadPaperPdfToWorkspace(workspaceDirHandle, fileBase, {
        doi: parsedMd.metadata.doi,
        pmcid: parsedMd.metadata.pmcid,
        pmid: parsedMd.metadata.pmid,
        title: parsedMd.metadata.title,
        publisherUrl: parsedMd.metadata.publisherUrl,
        oaUrl: parsedMd.metadata.oaUrl,
      });

      if (res.success && res.blob) {
        setPdfBlob(res.blob);
        setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
        setIsAcquisitionModalOpen(false);
        setActiveFormat('pdf');
        onRefreshWorkspace?.();
      } else {
        setDownloadError(res.error || 'Direct PDF download restricted by repository or publisher.');
        setIsAcquisitionModalOpen(true);
      }
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : String(e));
      setIsAcquisitionModalOpen(true);
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [workspaceDirHandle, fileBase, parsedMd.metadata, onRefreshWorkspace]);

  // Handle local PDF attachment
  const handlePdfAttached = useCallback((blob: Blob) => {
    setPdfBlob(blob);
    setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
    setDownloadError(null);
    setIsAcquisitionModalOpen(false);
    setActiveFormat('pdf');
    onRefreshWorkspace?.();
  }, [onRefreshWorkspace]);

  // Handle acquired markdown (from online Open Access retrieval or offline PDF extraction)
  const handleMarkdownAcquired = useCallback((content: string, _isOffline: boolean) => {
    setRawMarkdown(content);
    const parsed = parsePaperMarkdown(content);
    setParsedMd(parsed);
    setAvailableFormats((prev) => ({ ...prev, hasMarkdown: true }));
    setIsMdAcquisitionModalOpen(false);
    setActiveFormat('reading');
    window.dispatchEvent(
      new CustomEvent('litsift-set-paper-format', {
        detail: { fileBase, format: 'reading' },
      })
    );
    onRefreshWorkspace?.();
  }, [fileBase, onRefreshWorkspace]);

  // Listen to window event if PDF attached from external menu or tab bar, or MD modal requested
  useEffect(() => {
    const handleCustomAttached = (e: Event) => {
      const customEvent = e as CustomEvent<{ fileBase: string; blob: Blob }>;
      if (customEvent.detail && customEvent.detail.fileBase === fileBase) {
        handlePdfAttached(customEvent.detail.blob);
      }
    };

    const handleOpenModal = () => {
      setIsAcquisitionModalOpen(true);
      if (!pdfBlob && !isDownloadingPdf) {
        handleAutoDownload();
      }
    };

    const handleOpenMdModal = () => {
      setIsMdAcquisitionModalOpen(true);
    };

    window.addEventListener('litsift-pdf-attached', handleCustomAttached);
    window.addEventListener('litsift-open-pdf-modal', handleOpenModal);
    window.addEventListener('litsift-open-md-modal', handleOpenMdModal);
    return () => {
      window.removeEventListener('litsift-pdf-attached', handleCustomAttached);
      window.removeEventListener('litsift-open-pdf-modal', handleOpenModal);
      window.removeEventListener('litsift-open-md-modal', handleOpenMdModal);
    };
  }, [fileBase, pdfBlob, isDownloadingPdf, handlePdfAttached, handleAutoDownload]);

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
        if ((activeFormat === 'llm' && !updated.hasLlm) || (activeFormat === 'json' && !updated.hasJson)) {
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
      } else if ((activeFormat === 'pdf' || isPdf || isMdAcquisitionModalOpen) && pdfBlob === null) {
        setLoadingPdf(true);
        let found = false;
        try {
          // 1. Try fileHandle if available
          if (fileHandle) {
            try {
              const file = await fileHandle.getFile();
              if (file.name.toLowerCase().endsWith('.pdf') || isPdf) {
                if (!isCancelled) {
                  setPdfBlob(file);
                  setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
                  found = true;
                }
              }
            } catch {}
          }

          // 2. Try workspaceDirHandle lookup across papers/ and root
          if (!found && workspaceDirHandle) {
            const rawFileName = filePath.split(/[/\\]/).pop() || '';
            const candidates = [
              `${fileBase}.pdf`,
              rawFileName.endsWith('.pdf') ? rawFileName : `${rawFileName}.pdf`,
            ];

            // Search root workspace directory first
            for (const cand of candidates) {
              if (found) break;
              try {
                const pdfHandle = await workspaceDirHandle.getFileHandle(cand);
                const file = await pdfHandle.getFile();
                if (!isCancelled) {
                  setPdfBlob(file);
                  setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
                  found = true;
                  break;
                }
              } catch {}
            }

            // Search inside papers/ (legacy fallback)
            if (!found) {
              try {
                const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
                for (const cand of candidates) {
                  if (found) break;
                  try {
                    const pdfHandle = await papersDir.getFileHandle(cand);
                    const file = await pdfHandle.getFile();
                    if (!isCancelled) {
                      setPdfBlob(file);
                      setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
                      found = true;
                      break;
                    }
                  } catch {}
                }
              } catch {}
            }
          }
        } catch (e) {
          console.warn('PDF resolution error:', e);
        } finally {
          if (!isCancelled) setLoadingPdf(false);
        }
      }
    };

    loadFormatData();
    return () => {
      isCancelled = true;
    };
  }, [activeFormat, workspaceDirHandle, fileBase, fileHandle, isPdf, isMdAcquisitionModalOpen, llmContent, jsonContent, pdfBlob, handleAutoDownload]);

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
    <div className="flex flex-col h-full bg-[#1f1f1f] overflow-hidden select-text relative">
      {/* Representation Canvas - directly mounted below Tab Bar */}
      <div className="flex-1 overflow-hidden relative">
        {activeFormat === 'reading' && (
          rawMarkdown || parsedMd.bodyMarkdown || parsedMd.metadata.title ? (
            <MarkdownReaderView parsed={parsedMd} onRefetch={handleRefetch} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-xs text-[#8b949e] space-y-3 select-none">
              <FileText className="w-8 h-8 text-[#555555]" />
              <div className="text-sm font-medium text-[#cccccc]">No Markdown Text Available</div>
              <p className="text-xs text-[#7d8590] max-w-sm text-center">
                This PDF does not have an accompanying Markdown file in the workspace.
              </p>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setIsMdAcquisitionModalOpen(true)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#1f6feb] hover:bg-[#388bfd] text-white transition-colors cursor-pointer"
                >
                  Acquire or Convert Markdown
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFormat('pdf')}
                  className="px-3 py-1.5 rounded-md text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#58a6ff] border border-[#363b42] transition-colors cursor-pointer"
                >
                  Back to PDF View
                </button>
              </div>
            </div>
          )
        )}
        {activeFormat === 'pdf' && (
          loadingPdf ? (
            <LoadingIndicator message="Checking PDF..." />
          ) : pdfBlob ? (
            <PdfReaderView pdfBlob={pdfBlob} fileName={`${fileBase}.pdf`} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-xs text-[#8b949e] space-y-3 select-none">
              <FileText className="w-8 h-8 text-[#555555]" />
              <div className="text-sm font-medium text-[#cccccc]">No PDF Attached</div>
              <p className="text-xs text-[#7d8590] max-w-sm text-center">
                This paper does not have an attached PDF yet. You can auto-download open access copies or attach your local file.
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsAcquisitionModalOpen(true);
                  if (!isDownloadingPdf) handleAutoDownload();
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#58a6ff] border border-[#363b42] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Attach or Download PDF</span>
              </button>
            </div>
          )
        )}
        {activeFormat === 'llm' && (loadingText ? <LoadingIndicator message="Loading LLM context..." /> : <CodeTextView content={llmContent || ''} language="xml" label={`${fileBase}.llm.txt`} />)}
        {activeFormat === 'json' && (loadingText ? <LoadingIndicator message="Loading BioC JSON..." /> : <CodeTextView content={jsonContent || ''} language="json" label={`${fileBase}.json`} />)}
        {activeFormat === 'source' && <CodeTextView content={rawMarkdown} language="markdown" label={`${fileBase}.md`} />}
      </div>

      {/* Minimal PDF Acquisition Modal */}
      <PdfAcquisitionModal
        isOpen={isAcquisitionModalOpen}
        onClose={() => setIsAcquisitionModalOpen(false)}
        fileBase={fileBase}
        metadata={parsedMd.metadata}
        workspaceDirHandle={workspaceDirHandle}
        isDownloading={isDownloadingPdf}
        downloadError={downloadError}
        onRetryDownload={handleAutoDownload}
        onPdfAttached={handlePdfAttached}
      />

      {/* Minimal Markdown Acquisition Modal */}
      <MarkdownAcquisitionModal
        isOpen={isMdAcquisitionModalOpen}
        onClose={() => setIsMdAcquisitionModalOpen(false)}
        fileBase={fileBase}
        pdfArrayBuffer={pdfArrayBuffer}
        workspaceDirHandle={workspaceDirHandle}
        onMarkdownAcquired={handleMarkdownAcquired}
      />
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
