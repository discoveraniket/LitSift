import type React from 'react';
import { useState, useEffect, useCallback } from 'react';
import {
  type ReaderViewFormat,
  type ParsedMarkdownFile,
  parsePaperMarkdown,
  getPaperFileBase,
  normalizePaperKey,
  detectAvailableFormats,
  readWorkspaceTextFile,
  type AvailableFormats,
  type PaperMetadata,
} from '../../utils/paperReaderUtils';
import { MarkdownReaderView } from './MarkdownReaderView';
import { PdfReaderView } from './PdfReaderView';
import { PdfAcquisitionModal } from './PdfAcquisitionModal';
import { MarkdownAcquisitionModal } from './MarkdownAcquisitionModal';
import {
  parsePdfWithHelper,
  launchHelper,
  checkHelperStatus,
} from '../../services/pdfHelperClient';
import { mergeAbstractWithExtractedMarkdown } from '../../utils/abstractMarkdownMerge';
import { ensureLocalPdfLlmContext } from '../../services/localPdfLlmContextService';
import { CodeTextView } from './CodeTextView';
import { Loader2, FileText, RefreshCw } from 'lucide-react';
import {
  loadPreferredReaderFormat,
  savePreferredReaderFormat,
} from '../../utils/sessionManager';
import {
  resolveSingleIdentifier,
  downloadPaperToWorkspaceFolder,
  downloadPaperPdfToWorkspace,
} from '../../services/openAccessService';
import {
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  findPaperInManifestByPdf,
  readWorkspaceRelativeFile,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import {
  extractDoiFromFrontMatter,
  extractPmidFromFileBase,
  resolvePaperMetadataWithCache,
} from '../../services/doiMetadataService';
import { loadPaperFrontMatterSnippet } from '../../agent/adapters/documentIngestionAdapter';
import { agentLogger } from '../../agent/telemetry/logger';
import { setStatusBarMessage } from '../layout/StatusBar';

interface PaperReaderContainerProps {
  filePath: string;
  initialContent?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  fileHandle?: FileSystemFileHandle;
  activeFormat?: ReaderViewFormat;
  onFormatChange?: (format: ReaderViewFormat) => void;
  onPaperInfoLoaded?: (info: {
    availableFormats: AvailableFormats;
    metadata: PaperMetadata;
    title: string;
  }) => void;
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

  const setActiveFormat = useCallback(
    (fmt: ReaderViewFormat) => {
      setInternalFormat(fmt);
      onFormatChange?.(fmt);
      if (!isPdf) savePreferredReaderFormat(fmt);
    },
    [isPdf, onFormatChange],
  );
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
  const [parsedMd, setParsedMd] = useState<ParsedMarkdownFile>(
    parsePaperMarkdown(initialContent),
  );
  const [llmContent, setLlmContent] = useState<string | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [jsonContent, setJsonContent] = useState<string | null>(null);
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [loadingPdf, setLoadingPdf] = useState<boolean>(false);
  const [loadingText, setLoadingText] = useState<boolean>(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [isAcquisitionModalOpen, setIsAcquisitionModalOpen] =
    useState<boolean>(false);
  const [isMdAcquisitionModalOpen, setIsMdAcquisitionModalOpen] =
    useState<boolean>(false);
  const [pdfArrayBuffer, setPdfArrayBuffer] = useState<ArrayBuffer | null>(
    null,
  );
  const [isExtractingPdfText, setIsExtractingPdfText] = useState(false);
  const [pdfExtractionError, setPdfExtractionError] = useState<string | null>(
    null,
  );
  const [isLaunchingHelper, setIsLaunchingHelper] = useState<boolean>(false);
  const [assetUrlMap, setAssetUrlMap] = useState<Record<string, string>>({});

  const loadLlmContext = useCallback(async () => {
    if (!workspaceDirHandle) {
      setLlmError('Open a workspace folder to generate or load LLM context.');
      return;
    }
    setLoadingText(true);
    setLlmError(null);
    try {
      const content = await ensureLocalPdfLlmContext(
        workspaceDirHandle,
        fileBase,
      );
      setLlmContent(content);
      setLlmError(null);
      setAvailableFormats((previous) => ({ ...previous, hasLlm: true }));
    } catch (error) {
      setLlmContent(null);
      setLlmError(error instanceof Error ? error.message : String(error));
    } finally {
      setLoadingText(false);
    }
  }, [workspaceDirHandle, fileBase]);

  const handleLaunchHelperForLlm = useCallback(() => {
    setIsLaunchingHelper(true);
    launchHelper();
    let attempts = 0;
    const maxAttempts = 8;
    const interval = setInterval(async () => {
      attempts++;
      const ready = await checkHelperStatus(800);
      if (ready) {
        clearInterval(interval);
        setIsLaunchingHelper(false);
        void loadLlmContext();
      } else if (attempts >= maxAttempts) {
        clearInterval(interval);
        setIsLaunchingHelper(false);
        void loadLlmContext();
      }
    }, 1500);
  }, [loadLlmContext]);

  // Maintain preloaded ArrayBuffer when pdfBlob is available
  useEffect(() => {
    let isCancelled = false;
    if (pdfBlob) {
      pdfBlob
        .arrayBuffer()
        .then((buf) => {
          if (!isCancelled) setPdfArrayBuffer(buf);
        })
        .catch(() => {});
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
            const mdDir =
              await workspaceDirHandle.getDirectoryHandle('markdown');
            const fh = await mdDir.getFileHandle(`${fileBase}.md`);
            const file = await fh.getFile();
            text = await file.text();
          } catch {
            // Look for {fileBase}.md in papers/ (legacy)
            try {
              const papersDir =
                await workspaceDirHandle.getDirectoryHandle('papers');
              const fh = await papersDir.getFileHandle(`${fileBase}.md`);
              const file = await fh.getFile();
              text = await file.text();
            } catch {
              // Look for {fileBase}.md in root workspace
              try {
                const fh = await workspaceDirHandle.getFileHandle(
                  `${fileBase}.md`,
                );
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

  // Reload companion markdown live when updated externally (e.g. MinerU import)
  useEffect(() => {
    if (!workspaceDirHandle) return;
    const expectedMdPath = `markdown/${fileBase}.md`.toLowerCase();

    const handleWsFileChange = async (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (!detail?.path || detail.path.toLowerCase() !== expectedMdPath) return;

      const file = await readWorkspaceRelativeFile(
        workspaceDirHandle,
        `markdown/${fileBase}.md`,
      );
      if (!file) return;
      const text = await file.text();
      setRawMarkdown(text);
      setParsedMd(parsePaperMarkdown(text));
      setLlmContent(null);
      setLlmError(null);
      setAvailableFormats((prev) => ({ ...prev, hasMarkdown: true }));
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleWsFileChange);
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleWsFileChange,
      );
  }, [workspaceDirHandle, fileBase]);

  // Resolve .litsift/assets/... image links into Blob Object URLs
  useEffect(() => {
    if (!workspaceDirHandle || !parsedMd.bodyMarkdown) {
      setAssetUrlMap({});
      return;
    }

    let isCancelled = false;
    const createdUrls: string[] = [];

    const loadAssets = async () => {
      const paths = new Set<string>();
      const regex = /!\[[^\]]*\]\(([^)]+)\)/g;
      let match: RegExpExecArray | null = regex.exec(parsedMd.bodyMarkdown);
      while (match) {
        const src = match[1];
        if (src.startsWith('.litsift/assets/')) {
          paths.add(src);
        }
        match = regex.exec(parsedMd.bodyMarkdown);
      }

      if (paths.size === 0) {
        if (!isCancelled) setAssetUrlMap({});
        return;
      }

      const nextMap: Record<string, string> = {};
      for (const relPath of paths) {
        const file = await readWorkspaceRelativeFile(
          workspaceDirHandle,
          relPath,
        );
        if (file && !isCancelled) {
          const url = URL.createObjectURL(file);
          createdUrls.push(url);
          nextMap[relPath] = url;
        }
      }

      if (!isCancelled) {
        setAssetUrlMap(nextMap);
      }
    };

    void loadAssets();

    return () => {
      isCancelled = true;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [workspaceDirHandle, parsedMd.bodyMarkdown]);

  // Handle auto-downloading open access PDF
  const handleAutoDownload = useCallback(async () => {
    if (!workspaceDirHandle) return;
    setIsDownloadingPdf(true);
    setDownloadError(null);

    try {
      const res = await downloadPaperPdfToWorkspace(
        workspaceDirHandle,
        fileBase,
        {
          doi: parsedMd.metadata.doi,
          pmcid: parsedMd.metadata.pmcid,
          pmid: parsedMd.metadata.pmid,
          title: parsedMd.metadata.title,
          publisherUrl: parsedMd.metadata.publisherUrl,
          oaUrl: parsedMd.metadata.oaUrl,
        },
      );

      if (res.success && res.blob) {
        setPdfBlob(res.blob);
        setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
        setIsAcquisitionModalOpen(false);
        setActiveFormat('pdf');
        onRefreshWorkspace?.();
      } else {
        setDownloadError(
          res.error ||
            'Direct PDF download restricted by repository or publisher.',
        );
        setIsAcquisitionModalOpen(true);
      }
    } catch (e) {
      setDownloadError(e instanceof Error ? e.message : String(e));
      setIsAcquisitionModalOpen(true);
    } finally {
      setIsDownloadingPdf(false);
    }
  }, [
    workspaceDirHandle,
    fileBase,
    parsedMd.metadata,
    onRefreshWorkspace,
    setActiveFormat,
  ]);

  // Handle local PDF attachment
  const handlePdfAttached = useCallback(
    (blob: Blob) => {
      setPdfBlob(blob);
      setAvailableFormats((prev) => ({ ...prev, hasPdf: true }));
      setDownloadError(null);
      setIsAcquisitionModalOpen(false);
      setActiveFormat('pdf');
      onRefreshWorkspace?.();
    },
    [onRefreshWorkspace, setActiveFormat],
  );

  // Handle acquired markdown (from online Open Access retrieval or offline PDF extraction)
  const handleMarkdownAcquired = useCallback(
    (content: string, _isOffline: boolean) => {
      setRawMarkdown(content);
      const parsed = parsePaperMarkdown(content);
      setParsedMd(parsed);
      setLlmContent(null);
      setLlmError(null);
      setAvailableFormats((prev) => ({ ...prev, hasMarkdown: true }));
      setIsMdAcquisitionModalOpen(false);
      setActiveFormat('reading');
      window.dispatchEvent(
        new CustomEvent('litsift-set-paper-format', {
          detail: { fileBase, format: 'reading' },
        }),
      );
      onRefreshWorkspace?.();
    },
    [fileBase, onRefreshWorkspace, setActiveFormat],
  );

  const handleTryPdfExtraction = useCallback(async () => {
    if (isExtractingPdfText) return;
    setIsExtractingPdfText(true);
    setPdfExtractionError(null);

    try {
      let buffer = pdfArrayBuffer;
      if (!buffer && pdfBlob) buffer = await pdfBlob.arrayBuffer();
      if (!buffer && fileHandle) {
        const file = await fileHandle.getFile();
        if (file.name.toLowerCase().endsWith('.pdf'))
          buffer = await file.arrayBuffer();
      }
      if (!buffer && workspaceDirHandle) {
        try {
          const file = await (
            await workspaceDirHandle.getFileHandle(`${fileBase}.pdf`)
          ).getFile();
          buffer = await file.arrayBuffer();
        } catch {
          try {
            const papersDir =
              await workspaceDirHandle.getDirectoryHandle('papers');
            const file = await (
              await papersDir.getFileHandle(`${fileBase}.pdf`)
            ).getFile();
            buffer = await file.arrayBuffer();
          } catch {
            // Report the missing local PDF below.
          }
        }
      }
      if (!buffer)
        throw new Error(
          'The local PDF is unavailable. Open or attach the PDF and retry.',
        );

      const parseResult = await parsePdfWithHelper(buffer);
      const mergedMarkdown = mergeAbstractWithExtractedMarkdown(
        rawMarkdown,
        parseResult.markdown,
      );

      if (workspaceDirHandle) {
        const markdownDir = await workspaceDirHandle.getDirectoryHandle(
          'markdown',
          { create: true },
        );
        const markdownHandle = await markdownDir.getFileHandle(
          `${fileBase}.md`,
          { create: true },
        );
        const writable = await markdownHandle.createWritable();
        await writable.write(mergedMarkdown);
        await writable.close();

        const manifest =
          await readOrCreateWorkspaceManifest(workspaceDirHandle);
        if (!manifest.papers) manifest.papers = {};
        const entry = findPaperInManifestByPdf(manifest, `${fileBase}.pdf`);
        if (entry) {
          entry.mdPath = `markdown/${fileBase}.md`;
          entry.isOfflineConverted = true;
          entry.doi = entry.doi || parsedMd.metadata.doi;
          entry.updatedAt = Date.now();
        } else {
          const now = Date.now();
          const id = `paper-${now}-${Math.random().toString(36).substring(2, 6)}`;
          manifest.papers[id] = {
            id,
            title: parsedMd.metadata.title || fileBase,
            pdfPath: `${fileBase}.pdf`,
            mdPath: `markdown/${fileBase}.md`,
            doi: parsedMd.metadata.doi,
            isOfflineConverted: true,
            addedAt: now,
            updatedAt: now,
          };
        }
        await saveWorkspaceManifest(workspaceDirHandle, manifest);
      }

      setRawMarkdown(mergedMarkdown);
      setParsedMd(parsePaperMarkdown(mergedMarkdown));
      setLlmContent(null);
      setLlmError(null);
      onRefreshWorkspace?.();
    } catch (error) {
      setPdfExtractionError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setIsExtractingPdfText(false);
    }
  }, [
    isExtractingPdfText,
    pdfArrayBuffer,
    pdfBlob,
    fileHandle,
    workspaceDirHandle,
    fileBase,
    parsedMd.metadata.title,
    parsedMd.metadata.doi,
    rawMarkdown,
    onRefreshWorkspace,
  ]);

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
  }, [
    fileBase,
    pdfBlob,
    isDownloadingPdf,
    handlePdfAttached,
    handleAutoDownload,
  ]);

  // Detect which companion representations exist (.pdf, .llm.txt, .json)
  useEffect(() => {
    let isCancelled = false;
    const checkFormats = async () => {
      if (!workspaceDirHandle) return;
      const detected = await detectAvailableFormats(
        workspaceDirHandle,
        fileBase,
      );
      if (!isCancelled) {
        const updated = {
          ...detected,
          hasMarkdown: detected.hasMarkdown || !isPdf,
          hasPdf: detected.hasPdf || isPdf,
        };
        setAvailableFormats(updated);
        if (activeFormat === 'json' && !updated.hasJson) {
          setActiveFormat('reading');
        }
      }
    };
    checkFormats();
    return () => {
      isCancelled = true;
    };
  }, [workspaceDirHandle, fileBase, isPdf, activeFormat, setActiveFormat]);

  useEffect(() => {
    if (activeFormat === 'llm') void loadLlmContext();
  }, [activeFormat, loadLlmContext]);

  // Load representations on demand when format tab changes
  useEffect(() => {
    let isCancelled = false;

    const loadFormatData = async () => {
      if (
        activeFormat === 'json' &&
        jsonContent === null &&
        workspaceDirHandle
      ) {
        setLoadingText(true);
        const text = await readWorkspaceTextFile(
          workspaceDirHandle,
          `.litsift/data/${fileBase}.json`,
        );
        if (!isCancelled) {
          setJsonContent(
            text || '{\n  "error": "BioC JSON format not found"\n}',
          );
          setLoadingText(false);
        }
      } else if (
        (activeFormat === 'pdf' || isPdf || isMdAcquisitionModalOpen) &&
        pdfBlob === null
      ) {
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
                const papersDir =
                  await workspaceDirHandle.getDirectoryHandle('papers');
                for (const cand of candidates) {
                  if (found) break;
                  try {
                    const pdfHandle = await papersDir.getFileHandle(cand);
                    const file = await pdfHandle.getFile();
                    if (!isCancelled) {
                      setPdfBlob(file);
                      setAvailableFormats((prev) => ({
                        ...prev,
                        hasPdf: true,
                      }));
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
  }, [
    activeFormat,
    workspaceDirHandle,
    fileBase,
    fileHandle,
    isPdf,
    isMdAcquisitionModalOpen,
    jsonContent,
    pdfBlob,
    filePath,
  ]);

  // Load and synchronize canonical paper metadata from workspace manifest (litsift.json)
  const [manifestMetadata, setManifestMetadata] = useState<{
    doi?: string;
    title?: string;
  }>({});

  useEffect(() => {
    let isCancelled = false;
    const syncManifestMetadata = async () => {
      if (!workspaceDirHandle) return;
      try {
        const manifest =
          await readOrCreateWorkspaceManifest(workspaceDirHandle);
        const entry = findPaperInManifestByPdf(manifest, fileBase);
        if (!isCancelled && entry) {
          setManifestMetadata((prev) => {
            if (prev.doi === entry.doi && prev.title === entry.title)
              return prev;
            return { doi: entry.doi, title: entry.title };
          });
        }
      } catch {}
    };

    void syncManifestMetadata();

    const handleFileChanged = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (detail?.path === 'litsift.json') {
        void syncManifestMetadata();
      }
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleFileChanged);
    return () => {
      isCancelled = true;
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleFileChanged,
      );
    };
  }, [workspaceDirHandle, fileBase]);

  // Notify parent of available formats and paper metadata (merging parsedMd with manifest)
  useEffect(() => {
    const effectiveMetadata: PaperMetadata = {
      ...parsedMd.metadata,
      doi: parsedMd.metadata.doi || manifestMetadata.doi,
      title: parsedMd.metadata.title || manifestMetadata.title || fileBase,
    };

    onPaperInfoLoaded?.({
      availableFormats,
      metadata: effectiveMetadata,
      title: effectiveMetadata.title || fileBase,
    });
  }, [
    availableFormats,
    parsedMd,
    manifestMetadata,
    fileBase,
    onPaperInfoLoaded,
  ]);

  // Handle re-fetching article from open access sources
  const handleRefetch = async (): Promise<boolean> => {
    if (!workspaceDirHandle) return false;
    const label = manifestMetadata.title || fileBase;
    agentLogger.info(
      'Reader',
      `Re-fetching article "${label}" from Europe PMC...`,
    );
    setStatusBarMessage(`Re-fetching "${fileBase}"...`, {
      kind: 'loading',
      duration: 0,
    });

    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      const targetKey = normalizePaperKey(fileBase);
      const existingEntry = Object.values(manifest.papers || {}).find(
        (p) =>
          normalizePaperKey(getPaperFileBase(p.pdfPath || p.id)) ===
            targetKey ||
          (p.mdPath &&
            normalizePaperKey(getPaperFileBase(p.mdPath)) === targetKey),
      );

      const frontMatterText = await loadPaperFrontMatterSnippet({
        handle: workspaceDirHandle,
        paperBase: fileBase,
        resolvedPaper: existingEntry,
      });

      const id =
        parsedMd.metadata.doi ||
        parsedMd.metadata.pmcid ||
        parsedMd.metadata.pmid ||
        manifestMetadata.doi ||
        existingEntry?.doi ||
        existingEntry?.pmcid ||
        existingEntry?.pmid ||
        extractDoiFromFrontMatter(frontMatterText) ||
        extractPmidFromFileBase(fileBase);

      // Always keep litsift.json availability and bibliographic cache synchronized
      await resolvePaperMetadataWithCache({
        workspaceDirHandle,
        manifest,
        paperEntry: existingEntry,
        doi:
          parsedMd.metadata.doi || manifestMetadata.doi || existingEntry?.doi,
        title:
          parsedMd.metadata.title ||
          manifestMetadata.title ||
          existingEntry?.title,
        fileBase,
        frontMatterText,
        forceRefresh: true,
      });

      if (!id) {
        agentLogger.warn(
          'Reader',
          `Re-fetch skipped: no DOI, PMCID, or PMID found for "${fileBase}"`,
        );
        setStatusBarMessage('Re-fetch skipped: no DOI/PMID found', {
          kind: 'info',
          duration: 4500,
          actionTarget: 'output',
        });
        return false;
      }

      const paper = await resolveSingleIdentifier(id);
      if (!paper) {
        agentLogger.warn('Reader', `Europe PMC returned no record for "${id}"`);
        setStatusBarMessage('Re-fetch: paper not found on Europe PMC', {
          kind: 'info',
          duration: 4500,
          actionTarget: 'output',
        });
        return false;
      }

      const hasFullLocalMarkdown = Boolean(
        parsedMd.metadata.isOfflineConverted ||
          (!parsedMd.metadata.isAbstractOnly &&
            parsedMd.bodyMarkdown.trim().length > 400),
      );
      if (!paper.hasFullTextXml && hasFullLocalMarkdown) {
        agentLogger.warn(
          'Reader',
          `Europe PMC has no full-text XML for "${id}" (Closed Access); metadata synced to litsift.json and local Markdown kept intact.`,
        );
        setStatusBarMessage(
          'Closed Access · Metadata synced (local Markdown kept)',
          {
            kind: 'info',
            duration: 4500,
            actionTarget: 'output',
          },
        );
        return false;
      }

      const dlResult = await downloadPaperToWorkspaceFolder(
        workspaceDirHandle,
        paper,
        {
          preferredFileBase: fileBase,
          existingPaperId: existingEntry?.id,
        },
      );
      if (dlResult.error || !dlResult.mdPath) {
        throw new Error(
          dlResult.error || 'Could not write updated Markdown file',
        );
      }

      const updatedFile = await readWorkspaceRelativeFile(
        workspaceDirHandle,
        dlResult.mdPath,
      );
      if (!updatedFile) {
        throw new Error(`Could not reload ${dlResult.mdPath} after re-fetch`);
      }
      const text = await updatedFile.text();
      setRawMarkdown(text);
      setParsedMd(parsePaperMarkdown(text));
      onRefreshWorkspace?.();

      agentLogger.info(
        'Reader',
        `Re-fetched "${paper.title}" into ${dlResult.mdPath}`,
        {
          doi: paper.doi,
          pmcid: paper.pmcid,
          isOpenAccess: paper.isOpenAccess,
          pdfSaved: dlResult.pdfSaved,
        },
      );
      setStatusBarMessage('Article updated from Europe PMC', {
        kind: 'success',
        duration: 4500,
        actionTarget: 'output',
      });
      return true;
    } catch (e) {
      const errMsg = e instanceof Error ? e.message : String(e);
      agentLogger.error(
        'Reader',
        `Failed to re-fetch paper "${label}": ${errMsg}`,
      );
      setStatusBarMessage('Re-fetch failed · Check Output', {
        kind: 'error',
        duration: 5000,
        actionTarget: 'output',
      });
      return false;
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#1f1f1f] overflow-hidden select-text relative">
      {/* Representation Canvas - directly mounted below Tab Bar */}
      <div className="flex-1 overflow-hidden relative">
        {activeFormat === 'reading' &&
          (rawMarkdown || parsedMd.bodyMarkdown || parsedMd.metadata.title ? (
            <MarkdownReaderView
              parsed={parsedMd}
              onRefetch={handleRefetch}
              onTryPdfExtraction={handleTryPdfExtraction}
              isExtractingPdfText={isExtractingPdfText}
              pdfExtractionError={pdfExtractionError}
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
                This paper does not have an attached PDF yet. You can
                auto-download open access copies or attach your local file.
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
          ))}
        {activeFormat === 'llm' &&
          (loadingText ? (
            <LoadingIndicator message="Preparing LLM context..." />
          ) : llmError ? (
            <div className="flex flex-col items-center justify-center h-full space-y-3 px-6 text-center">
              <p role="alert" className="text-xs text-[#ff7b72] max-w-lg">
                Could not prepare LLM context: {llmError}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadLlmContext()}
                  className="px-3 py-1.5 rounded text-xs bg-[#21262d] border border-[#363b42] text-[#cccccc] hover:bg-[#30363d] cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={handleLaunchHelperForLlm}
                  disabled={isLaunchingHelper || loadingText}
                  className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded text-xs bg-[#238636] border border-[#2ea043] text-white hover:bg-[#2ea043] cursor-pointer disabled:opacity-60"
                  title="Launch local PyMuPDF4LLM helper via 1-click"
                >
                  {isLaunchingHelper && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  <span>
                    {isLaunchingHelper
                      ? 'Launching helper...'
                      : '🚀 Launch Parser (1-Click)'}
                  </span>
                </button>
              </div>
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
