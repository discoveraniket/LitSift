import type React from 'react';
import { useState, useEffect } from 'react';
import {
  X,
  FileText,
  Cpu,
  Loader2,
  AlertCircle,
  Check,
  Sparkles,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { agentLogger } from '../../agent/telemetry/logger';
import { resolveSingleIdentifier } from '../../services/openAccessService';
import { parseJatsToDocument } from '../../services/jatsParser';
import { generateHumanMarkdown } from '../../services/paperFormatService';
import { extractDoiFromPdf } from '../../utils/pdfMarkdownExtractor';
import {
  parsePdfWithHelper,
  checkHelperStatus,
  launchHelper,
  HelperOfflineError,
} from '../../services/pdfHelperClient';
import {
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  findPaperInManifestByPdf,
} from '../../services/fileSystemService';

export interface MarkdownAcquisitionModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileBase: string;
  pdfArrayBuffer?: ArrayBuffer | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onMarkdownAcquired: (markdownContent: string, isOffline: boolean) => void;
}

type AcquisitionStage =
  | 'idle'
  | 'scanning'
  | 'querying-online'
  | 'confirm-offline'
  | 'helper-offline'
  | 'converting-offline'
  | 'importing-online'
  | 'error';

export const MarkdownAcquisitionModal: React.FC<
  MarkdownAcquisitionModalProps
> = ({
  isOpen,
  onClose,
  fileBase,
  pdfArrayBuffer,
  workspaceDirHandle,
  onMarkdownAcquired,
}) => {
  const [stage, setStage] = useState<AcquisitionStage>('idle');
  const [detectedDoi, setDetectedDoi] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        stage !== 'converting-offline' &&
        stage !== 'importing-online'
      ) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, stage, onClose]);

  // Start acquisition lifecycle automatically when modal opens
  useEffect(() => {
    if (!isOpen) {
      setStage('idle');
      setDetectedDoi(null);
      setErrorMessage(null);
      return;
    }

    let isCancelled = false;

    const runAcquisition = async () => {
      agentLogger.info(
        'MarkdownAcquisition',
        `Initiated Markdown acquisition for "${fileBase}"`,
      );
      setStage('scanning');
      setStatusMessage('Inspecting PDF text layer and metadata for DOI...');

      let buffer = pdfArrayBuffer;
      if (!buffer && workspaceDirHandle) {
        try {
          const fh = await workspaceDirHandle.getFileHandle(`${fileBase}.pdf`);
          const file = await fh.getFile();
          buffer = await file.arrayBuffer();
        } catch {
          try {
            const papersDir =
              await workspaceDirHandle.getDirectoryHandle('papers');
            const fh = await papersDir.getFileHandle(`${fileBase}.pdf`);
            const file = await fh.getFile();
            buffer = await file.arrayBuffer();
          } catch {}
        }
      }

      if (!buffer) {
        setStage('confirm-offline');
        setStatusMessage('PDF data not preloaded in memory.');
        return;
      }

      let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
      let doi: string | null = null;

      try {
        const loadingTask = pdfjsLib.getDocument({ data: buffer.slice(0) });
        pdfDoc = await loadingTask.promise;
        if (isCancelled) return;

        doi = await extractDoiFromPdf(pdfDoc);
        if (isCancelled) return;

        if (doi) {
          setDetectedDoi(doi);
          agentLogger.info('MarkdownAcquisition', `Found DOI in PDF: ${doi}`);
        } else {
          agentLogger.info(
            'MarkdownAcquisition',
            `No DOI detected in "${fileBase}"`,
          );
        }
      } catch (pdfErr) {
        agentLogger.warn(
          'MarkdownAcquisition',
          `Could not inspect PDF text: ${pdfErr}`,
        );
      }

      // If DOI found, attempt online resolution via Europe PMC / OpenAlex
      if (doi) {
        setStage('querying-online');
        setStatusMessage(`Querying Europe PMC & OpenAlex for DOI: ${doi}...`);
        agentLogger.info('OpenAccess', `Resolving full-text for DOI: ${doi}`);

        try {
          const resolved = await resolveSingleIdentifier(doi);
          if (isCancelled) return;

          if (resolved) {
            let xmlText: string | undefined;
            if (resolved.xmlUrl) {
              try {
                const xmlResp = await fetch(resolved.xmlUrl);
                if (xmlResp.ok) xmlText = await xmlResp.text();
              } catch {}
            }
            const doc = parseJatsToDocument(resolved, xmlText);
            const markdown = generateHumanMarkdown(doc);
            const hasAbstract = Boolean(
              doc.abstract.trim() || doc.abstractSections.length > 0,
            );
            const isAbstractOnly = doc.bodySections.length === 0 && hasAbstract;

            if (markdown?.trim()) {
              if (doc.bodySections.length === 0 && !hasAbstract) {
                agentLogger.warn(
                  'OpenAccess',
                  `Resolved DOI has neither full text nor abstract: ${doi}`,
                );
              } else {
                const onlineMarkdown = isAbstractOnly
                  ? markdown.replace(/^---\n/, '---\nisAbstractOnly: true\n')
                  : markdown;
                setStage('importing-online');
                setStatusMessage(
                  isAbstractOnly
                    ? 'Found an online abstract. Opening it in the reader...'
                    : 'Found Open Access full text! Importing publisher Markdown...',
                );
                agentLogger.info(
                  'OpenAccess',
                  `Retrieved ${isAbstractOnly ? 'abstract' : 'publisher Open Access Markdown'} for ${fileBase} (${onlineMarkdown.length} bytes)`,
                );

                // Save to markdown/{fileBase}.md
                if (workspaceDirHandle) {
                  await saveMarkdownToWorkspace(
                    workspaceDirHandle,
                    fileBase,
                    onlineMarkdown,
                    false,
                    doi,
                    resolved.title,
                  );
                }

                onMarkdownAcquired(onlineMarkdown, false);
                onClose();
                return;
              }
            } else {
              agentLogger.warn(
                'OpenAccess',
                `No Open Access full-text found online for DOI: ${doi}`,
              );
            }
          } else {
            agentLogger.warn(
              'OpenAccess',
              `No Open Access record found online for DOI: ${doi}`,
            );
          }
        } catch (oaErr) {
          agentLogger.warn(
            'OpenAccess',
            `Online lookup failed for ${doi}: ${oaErr}`,
          );
        }
      }

      // Online lookup not possible or did not yield full text -> Prompt user for offline conversion
      if (!isCancelled) {
        setStage('confirm-offline');
        setStatusMessage(
          doi
            ? `Online full-text was not available for DOI ${doi}.`
            : 'No DOI was detected in this document.',
        );
      }
    };

    runAcquisition();

    return () => {
      isCancelled = true;
    };
  }, [
    isOpen,
    fileBase,
    pdfArrayBuffer,
    workspaceDirHandle,
    onClose,
    onMarkdownAcquired,
  ]);

  const saveMarkdownToWorkspace = async (
    dirHandle: FileSystemDirectoryHandle,
    baseName: string,
    content: string,
    isOffline: boolean,
    doi?: string,
    title?: string,
  ) => {
    try {
      const mdDir = await dirHandle.getDirectoryHandle('markdown', {
        create: true,
      });
      const fh = await mdDir.getFileHandle(`${baseName}.md`, { create: true });
      const writable = await fh.createWritable();
      await writable.write(content);
      await writable.close();

      // Update litsift.json manifest
      const manifest = await readOrCreateWorkspaceManifest(dirHandle);
      if (!manifest.papers) manifest.papers = {};

      const existingEntry = findPaperInManifestByPdf(
        manifest,
        `${baseName}.pdf`,
      );
      if (existingEntry) {
        existingEntry.mdPath = `markdown/${baseName}.md`;
        if (doi) existingEntry.doi = doi;
        if (title) existingEntry.title = title;
        if (isOffline) existingEntry.isOfflineConverted = true;
        existingEntry.updatedAt = Date.now();
      } else {
        const id = `paper-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        manifest.papers[id] = {
          id,
          title: title || baseName,
          pdfPath: `${baseName}.pdf`,
          mdPath: `markdown/${baseName}.md`,
          doi,
          isOfflineConverted: isOffline,
          addedAt: Date.now(),
          updatedAt: Date.now(),
        };
      }

      await saveWorkspaceManifest(dirHandle, manifest);
      agentLogger.info(
        'Workspace',
        `Saved markdown/${baseName}.md to workspace`,
      );
    } catch (err) {
      agentLogger.warn(
        'Workspace',
        `Could not save markdown file to disk: ${err}`,
      );
    }
  };

  // Auto-detect when helper comes online while on helper-offline stage
  useEffect(() => {
    if (stage !== 'helper-offline') return;
    const interval = setInterval(async () => {
      const ready = await checkHelperStatus(800);
      if (ready) {
        clearInterval(interval);
        void handleProceedOffline();
      }
    }, 1500);
    return () => clearInterval(interval);
  }, [stage]);

  const handleProceedOffline = async () => {
    let buffer = pdfArrayBuffer;
    if (!buffer && workspaceDirHandle) {
      try {
        const fh = await workspaceDirHandle.getFileHandle(`${fileBase}.pdf`);
        const file = await fh.getFile();
        buffer = await file.arrayBuffer();
      } catch {
        try {
          const papersDir =
            await workspaceDirHandle.getDirectoryHandle('papers');
          const fh = await papersDir.getFileHandle(`${fileBase}.pdf`);
          const file = await fh.getFile();
          buffer = await file.arrayBuffer();
        } catch {}
      }
    }

    if (!buffer) {
      setErrorMessage('PDF buffer is unavailable for conversion.');
      setStage('error');
      return;
    }

    setStage('converting-offline');
    setStatusMessage('Checking local PyMuPDF4LLM helper connection...');
    const isHelperReady = await checkHelperStatus(1000);
    if (!isHelperReady) {
      setStage('helper-offline');
      return;
    }

    setStatusMessage(
      'Extracting clean Markdown and structured tables via PyMuPDF4LLM...',
    );
    agentLogger.info(
      'MarkdownAcquisition',
      `User confirmed offline PDF-to-Markdown conversion for "${fileBase}"`,
    );

    try {
      const result = await parsePdfWithHelper(buffer);
      agentLogger.info(
        'MarkdownAcquisition',
        `Offline conversion completed: ${result.pageCount} pages parsed`,
      );

      if (workspaceDirHandle) {
        await saveMarkdownToWorkspace(
          workspaceDirHandle,
          fileBase,
          result.markdown,
          true,
          detectedDoi || undefined,
          result.title || fileBase,
        );
      }

      onMarkdownAcquired(result.markdown, true);
      onClose();
    } catch (err) {
      if (err instanceof HelperOfflineError) {
        setStage('helper-offline');
        return;
      }
      const msg = err instanceof Error ? err.message : String(err);
      agentLogger.error(
        'MarkdownAcquisition',
        `Offline conversion failed: ${msg}`,
      );
      setErrorMessage(msg);
      setStage('error');
    }
  };

  const handleDeclineOffline = () => {
    agentLogger.info(
      'MarkdownAcquisition',
      `User declined offline conversion; retaining PDF only for "${fileBase}"`,
    );
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs select-none">
      <div
        className="w-full max-w-md bg-[#252526] border border-[#3c3c3c] rounded-lg shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#1e1e1e] border-b border-[#333333]">
          <div className="flex items-center space-x-2">
            <FileText className="w-4 h-4 text-[#4d9375]" />
            <span className="text-xs font-semibold text-[#cccccc] tracking-wide uppercase">
              Markdown Acquisition
            </span>
          </div>
          {stage !== 'converting-offline' && stage !== 'importing-online' && (
            <button
              type="button"
              onClick={onClose}
              className="text-[#858585] hover:text-white rounded p-0.5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 text-xs">
          <div>
            <span className="text-[10.5px] uppercase font-mono text-[#8b949e]">
              Target Paper
            </span>
            <h3
              className="text-sm font-semibold text-white truncate mt-0.5"
              title={fileBase}
            >
              {fileBase}
            </h3>
          </div>

          {/* Active Progress Stages */}
          {(stage === 'scanning' ||
            stage === 'querying-online' ||
            stage === 'importing-online' ||
            stage === 'converting-offline') && (
            <div className="p-4 rounded-md bg-[#1f1f1f] border border-[#333333] space-y-3">
              <div className="flex items-center space-x-2.5 text-[#58a6ff]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="font-medium text-xs text-[#e6edf3]">
                  {stage === 'scanning' && 'Scanning PDF Metadata...'}
                  {stage === 'querying-online' &&
                    'Connecting to Open Access Repositories...'}
                  {stage === 'importing-online' &&
                    'Importing Publisher Markdown...'}
                  {stage === 'converting-offline' &&
                    'Extracting Local PDF Text & Headings...'}
                </span>
              </div>
              <p className="text-[11.5px] text-[#8b949e] leading-relaxed">
                {statusMessage}
              </p>
              {detectedDoi && (
                <div className="flex items-center space-x-1.5 text-[11px] text-[#7ee787] font-mono pt-1">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">DOI: {detectedDoi}</span>
                </div>
              )}
            </div>
          )}

          {/* User Confirmation Gate for Offline Conversion */}
          {stage === 'confirm-offline' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-md bg-[#1f1f1f] border border-[#383838] space-y-2">
                <div className="flex items-start space-x-2 text-[#d29922]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-semibold text-xs text-[#f0883e]">
                      Online Full-Text Not Available
                    </span>
                    <p className="text-[11.5px] text-[#8b949e] leading-relaxed">
                      {detectedDoi
                        ? `The article with DOI ${detectedDoi} is not freely available in Open Access repositories.`
                        : 'No standard digital identifier was detected in the document text.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#161b22] border border-[#30363d] space-y-2">
                <div className="flex items-center space-x-2 text-[#58a6ff]">
                  <Cpu className="w-4 h-4 shrink-0" />
                  <span className="font-medium text-xs text-[#e6edf3]">
                    Generate via Offline PDF Extraction?
                  </span>
                </div>
                <p className="text-[11px] text-[#8b949e] leading-relaxed">
                  LitSift can parse the PDF text layer and headings client-side
                  into a structured Markdown note. An{' '}
                  <span className="font-medium text-[#e3b341]">
                    "Offline Converted"
                  </span>{' '}
                  badge will be attached to indicate approximate layout.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2.5 pt-2 border-t border-[#333333]">
                <button
                  type="button"
                  onClick={handleDeclineOffline}
                  className="px-3 py-1.5 rounded text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#cccccc] border border-[#363b42] transition-colors cursor-pointer"
                >
                  Keep PDF Only
                </button>
                <button
                  type="button"
                  onClick={handleProceedOffline}
                  className="px-3.5 py-1.5 rounded text-xs font-medium bg-[#238636] hover:bg-[#2ea043] text-white transition-colors cursor-pointer flex items-center space-x-1.5 shadow-sm"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Convert from PDF</span>
                </button>
              </div>
            </div>
          )}

          {/* Helper Offline State with 1-Click Launch */}
          {stage === 'helper-offline' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-md bg-[#2c2417] border border-[#d29922]/40 space-y-2">
                <div className="flex items-start space-x-2 text-[#d29922]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-semibold text-xs text-[#f0883e]">
                      Local PyMuPDF Parser Helper is Offline
                    </span>
                    <p className="text-[11.5px] text-[#cccccc] leading-relaxed">
                      LitSift requires the local Python helper to extract
                      high-fidelity Markdown, two-column layouts, and tables
                      from your PDF.
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-md bg-[#161b22] border border-[#30363d] space-y-2">
                <div className="flex items-center space-x-2 text-[#58a6ff]">
                  <Cpu className="w-4 h-4 shrink-0" />
                  <span className="font-medium text-xs text-[#e6edf3]">
                    Launch via 1-Click
                  </span>
                </div>
                <p className="text-[11px] text-[#8b949e] leading-relaxed">
                  Click below to launch the local helper. The app will
                  auto-detect the connection and continue conversion once
                  started.
                </p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#333333]">
                <button
                  type="button"
                  onClick={handleDeclineOffline}
                  className="px-3 py-1.5 rounded text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#cccccc] border border-[#363b42] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      launchHelper();
                    }}
                    className="px-3.5 py-1.5 rounded text-xs font-medium bg-[#238636] hover:bg-[#2ea043] text-white transition-colors cursor-pointer flex items-center space-x-1.5 shadow-sm"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>🚀 Launch Parser (1-Click)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Error State */}
          {stage === 'error' && (
            <div className="space-y-3">
              <div className="p-3 rounded-md bg-[#381a1a] border border-[#f85149]/30 text-[#f85149] space-y-1">
                <div className="font-semibold text-xs flex items-center space-x-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Conversion Error</span>
                </div>
                <p className="text-[11px] text-[#ff7b72]">{errorMessage}</p>
              </div>
              <div className="flex justify-end space-x-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded text-xs font-medium bg-[#21262d] hover:bg-[#30363d] text-[#cccccc] border border-[#363b42] transition-colors"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleProceedOffline}
                  className="px-3 py-1.5 rounded text-xs font-medium bg-[#007acc] hover:bg-[#0062a3] text-white transition-colors"
                >
                  Retry Conversion
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MarkdownAcquisitionModal;
