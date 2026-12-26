import type React from 'react';
import { useState, useEffect } from 'react';
import { X, FileText, Loader2, AlertCircle, Check } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { agentLogger } from '../../agent/telemetry/logger';
import { resolveSingleIdentifier } from '../../services/openAccessService';
import { parseJatsToDocument } from '../../services/jatsParser';
import { generateHumanMarkdown } from '../../services/paperFormatService';
import { extractDoiFromPdf } from '../../utils/pdfMarkdownExtractor';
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
  onMarkdownAcquired: (markdownContent: string) => void;
}

type AcquisitionStage =
  | 'idle'
  | 'scanning'
  | 'querying-online'
  | 'importing-online'
  | 'unavailable';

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

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stage !== 'importing-online') {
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
        setStage('unavailable');
        setStatusMessage('PDF data is unavailable for DOI lookup.');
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
                    doi,
                    resolved.title,
                  );
                }

                onMarkdownAcquired(onlineMarkdown);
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

      // Online lookup did not yield full text; keep the PDF unchanged.
      if (!isCancelled) {
        setStage('unavailable');
        setStatusMessage(
          doi
            ? `Online full text was not available for DOI ${doi}.`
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
        existingEntry.updatedAt = Date.now();
      } else {
        const id = `paper-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        manifest.papers[id] = {
          id,
          title: title || baseName,
          pdfPath: `${baseName}.pdf`,
          mdPath: `markdown/${baseName}.md`,
          doi,
          isOfflineConverted: false,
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--vs-bg-backdrop)]/60 backdrop-blur-xs select-none">
      <dialog
        open
        aria-modal="true"
        aria-label="Markdown acquisition"
        className="m-0 w-full max-w-md bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] rounded-lg shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[var(--vs-bg-surface)] border-b border-[var(--vs-border-separator)]">
          <div className="flex items-center space-x-2">
            <FileText className="w-4 h-4 text-[var(--vs-fg-success)]" />
            <span className="text-xs font-semibold text-[var(--vs-fg-primary)] tracking-wide uppercase">
              Markdown Acquisition
            </span>
          </div>
          {stage !== 'importing-online' && (
            <button
              type="button"
              onClick={onClose}
              className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] rounded p-0.5 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4 text-xs">
          <div>
            <span className="text-[10.5px] uppercase font-mono text-[var(--vs-fg-muted)]">
              Target Paper
            </span>
            <h3
              className="text-sm font-semibold text-[var(--vs-fg-active)] truncate mt-0.5"
              title={fileBase}
            >
              {fileBase}
            </h3>
          </div>

          {/* Active Progress Stages */}
          {(stage === 'scanning' ||
            stage === 'querying-online' ||
            stage === 'importing-online') && (
            <div className="p-4 rounded-md bg-[var(--vs-bg-editor)] border border-[var(--vs-border-separator)] space-y-3">
              <div className="flex items-center space-x-2.5 text-[var(--vs-fg-info)]">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span className="font-medium text-xs text-[var(--vs-fg-active)]">
                  {stage === 'scanning' && 'Scanning PDF Metadata...'}
                  {stage === 'querying-online' &&
                    'Connecting to Open Access Repositories...'}
                  {stage === 'importing-online' &&
                    'Importing Publisher Markdown...'}
                </span>
              </div>
              <p className="text-[11.5px] text-[var(--vs-fg-muted)] leading-relaxed">
                {statusMessage}
              </p>
              {detectedDoi && (
                <div className="flex items-center space-x-1.5 text-[11px] text-[var(--vs-fg-success)] font-mono pt-1">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">DOI: {detectedDoi}</span>
                </div>
              )}
            </div>
          )}

          {stage === 'unavailable' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-md bg-[var(--vs-bg-editor)] border border-[var(--vs-border-separator)] space-y-2">
                <div className="flex items-start space-x-2 text-[var(--vs-fg-warning)]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-semibold text-xs text-[var(--vs-fg-warning)]">
                      Open Access Full Text Not Available
                    </span>
                    <p className="text-[11.5px] text-[var(--vs-fg-muted)] leading-relaxed">
                      {statusMessage}
                    </p>
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-end pt-2 border-t border-[var(--vs-border-separator)]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded text-xs font-medium bg-[var(--vs-bg-tabbar)] hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-primary)] border border-[var(--vs-border-subtle)] transition-colors cursor-pointer"
                >
                  Keep PDF Only
                </button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
};

export default MarkdownAcquisitionModal;
