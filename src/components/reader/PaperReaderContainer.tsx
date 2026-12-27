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
import { PdfAcquisitionModal } from './PdfAcquisitionModal';
import { MarkdownAcquisitionModal } from './MarkdownAcquisitionModal';
import { ensureLocalPdfLlmContext } from '../../services/localPdfLlmContextService';
import { PaperReaderCanvas } from './PaperReaderCanvas';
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
import { setStatusBarMessage } from '../../services/statusService';
import { useWorkspaceAssetUrls } from '../../hooks/useWorkspaceAssetUrls';
import { ForkPaperModal } from './ForkPaperModal';
import {
  executeMarkdownFork,
  prepareMarkdownFork,
  type ForkPreparation,
} from '../../services/markdownForkService';
import {
  loadSkipForkConfirm,
  saveSkipForkConfirm,
} from '../../utils/sessionManager';

interface PaperReaderContainerProps {
  filePath: string;
  initialContent?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  fileHandle?: FileSystemFileHandle;
  activeFormat?: ReaderViewFormat;
  isSplitView?: boolean;
  isDeletedOnDisk?: boolean;
  onCloseTab?: () => void;
  onFormatChange?: (format: ReaderViewFormat) => void;
  onPaperInfoLoaded?: (info: {
    availableFormats: AvailableFormats;
    metadata: PaperMetadata;
    title: string;
  }) => void;
  onRefreshWorkspace?: () => void;
  onOpenForkedFile?: (result: {
    path: string;
    name: string;
    content: string;
    handle: FileSystemFileHandle;
  }) => void;
}

export const PaperReaderContainer: React.FC<PaperReaderContainerProps> = ({
  filePath,
  initialContent = '',
  workspaceDirHandle,
  fileHandle,
  activeFormat: propActiveFormat,
  isSplitView = false,
  isDeletedOnDisk = false,
  onCloseTab,
  onFormatChange,
  onPaperInfoLoaded,
  onRefreshWorkspace,
  onOpenForkedFile,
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

  const [isForkModalOpen, setIsForkModalOpen] = useState<boolean>(false);
  const [forkPrep, setForkPrep] = useState<ForkPreparation | null>(null);

  const { resolveImageUrl } = useWorkspaceAssetUrls({
    workspaceDirHandle,
    markdown: parsedMd.bodyMarkdown || rawMarkdown,
  });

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

  // Asset URLs are resolved by useWorkspaceAssetUrls above.

  const runForkExecution = useCallback(
    async (preparation: ForkPreparation, copyAssets: boolean) => {
      if (!workspaceDirHandle) return;
      const result = await executeMarkdownFork({
        workspaceDirHandle,
        preparation,
        copyAssets,
      });
      onRefreshWorkspace?.();
      onOpenForkedFile?.({
        path: result.relativePath,
        name: result.fileName,
        content: result.content,
        handle: result.handle,
      });
      setIsForkModalOpen(false);
      setForkPrep(null);
      const missingNote =
        result.missingAssets.length > 0
          ? ` (${result.missingAssets.length} missing image${result.missingAssets.length === 1 ? '' : 's'})`
          : '';
      setStatusBarMessage(`Created ${result.fileName}${missingNote}`, {
        kind: result.missingAssets.length > 0 ? 'info' : 'success',
        duration: 4500,
      });
    },
    [workspaceDirHandle, onRefreshWorkspace, onOpenForkedFile],
  );

  const handleRequestFork = useCallback(async () => {
    if (!workspaceDirHandle) {
      setStatusBarMessage(
        'Open a workspace folder to create an editable copy',
        {
          kind: 'info',
          duration: 4000,
        },
      );
      return;
    }
    const markdownToFork = rawMarkdown || parsedMd.bodyMarkdown;
    if (!markdownToFork) {
      setStatusBarMessage('No companion Markdown available to copy', {
        kind: 'info',
        duration: 4000,
      });
      return;
    }

    let manifestPdfPath: string | undefined;
    let originId: string | undefined = parsedMd.metadata.id;
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      const entry = findPaperInManifestByPdf(manifest, `${fileBase}.pdf`);
      if (entry) {
        manifestPdfPath = entry.pdfPath;
        originId = entry.id || originId;
      }
    } catch {
      // Proceed with path-based fallback
    }

    const pdfPath = manifestPdfPath ?? (isPdf ? filePath : undefined);
    const preparation = await prepareMarkdownFork({
      workspaceDirHandle,
      filePath,
      pdfPath,
      markdownContent: markdownToFork,
      originId,
    });

    const skipNotice = loadSkipForkConfirm();
    const needsDecision =
      preparation.relativeAssets.length > 0 || preparation.usedRootFallback;

    if (skipNotice && !needsDecision) {
      try {
        await runForkExecution(preparation, false);
      } catch (err) {
        setStatusBarMessage(
          err instanceof Error ? err.message : 'Failed to create editable copy',
          { kind: 'error', duration: 5000 },
        );
      }
      return;
    }

    setForkPrep(preparation);
    setIsForkModalOpen(true);
  }, [
    workspaceDirHandle,
    rawMarkdown,
    parsedMd.bodyMarkdown,
    parsedMd.metadata.id,
    fileBase,
    filePath,
    isPdf,
    runForkExecution,
  ]);

  useEffect(() => {
    const handleForkEvent = () => {
      void handleRequestFork();
    };
    window.addEventListener('litsift-fork-paper-md', handleForkEvent);
    return () =>
      window.removeEventListener('litsift-fork-paper-md', handleForkEvent);
  }, [handleRequestFork]);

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

  // Handle Markdown acquired from an online Open Access source.
  const handleMarkdownAcquired = useCallback(
    (content: string) => {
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

  if (isDeletedOnDisk) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] px-6 text-center select-none">
        <div className="max-w-md space-y-3 p-6 rounded-xl bg-[var(--vs-bg-surface)] border border-[var(--vs-border-subtle)]">
          <div className="text-sm font-semibold text-rose-400">
            This file was deleted from disk
          </div>
          <div className="text-xs text-[var(--vs-fg-muted)] leading-relaxed">
            <span className="font-mono text-[var(--vs-fg-primary)]">
              {filePath}
            </span>{' '}
            is no longer in the workspace folder. Extracted rows in the Data
            Grid are preserved.
          </div>
          {onCloseTab && (
            <button
              type="button"
              onClick={onCloseTab}
              className="mt-2 px-3.5 py-1.5 rounded bg-[var(--vs-bg-hover)] hover:bg-[var(--vs-bg-active)] text-xs text-[var(--vs-fg-active)] cursor-pointer transition-colors"
            >
              Close Tab
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-[var(--vs-bg-editor)] overflow-hidden select-text relative">
      <PaperReaderCanvas
        activeFormat={activeFormat}
        isSplitView={isSplitView}
        parsedMarkdown={parsedMd}
        rawMarkdown={rawMarkdown}
        fileBase={fileBase}
        resolveImageUrl={resolveImageUrl}
        onRefetch={handleRefetch}
        onAcquireMarkdown={() => setIsMdAcquisitionModalOpen(true)}
        onBackToPdf={() => setActiveFormat('pdf')}
        loadingPdf={loadingPdf}
        pdfBlob={pdfBlob}
        onAcquirePdf={() => {
          setIsAcquisitionModalOpen(true);
          if (!isDownloadingPdf) void handleAutoDownload();
        }}
        loadingText={loadingText}
        llmError={llmError}
        onRetryLlmContext={() => void loadLlmContext()}
        llmContent={llmContent}
        jsonContent={jsonContent}
      />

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

      {/* Fork Immutable Companion Markdown Modal */}
      <ForkPaperModal
        isOpen={isForkModalOpen}
        preparation={forkPrep}
        skipNoticeAlreadySet={loadSkipForkConfirm()}
        onClose={() => {
          setIsForkModalOpen(false);
          setForkPrep(null);
        }}
        onConfirm={async ({ copyAssets, dontShowAgain }) => {
          if (dontShowAgain) {
            saveSkipForkConfirm(true);
          }
          if (!forkPrep) return;
          await runForkExecution(forkPrep, copyAssets);
        }}
      />
    </div>
  );
};

export default PaperReaderContainer;
