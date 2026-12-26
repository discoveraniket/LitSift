import type React from 'react';
import { useState, useRef, useEffect } from 'react';
import {
  X,
  FileUp,
  ExternalLink,
  RefreshCw,
  Loader2,
  AlertCircle,
  Globe,
} from 'lucide-react';
import type { PaperMetadata } from '../../utils/paperReaderUtils';
import { saveLocalPdfToWorkspace } from '../../services/openAccessService';
import { agentLogger } from '../../agent/telemetry/logger';

export interface PdfAcquisitionModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileBase: string;
  metadata?: PaperMetadata;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  isDownloading: boolean;
  downloadError?: string | null;
  onRetryDownload: () => void;
  onPdfAttached: (blob: Blob) => void;
}

export const PdfAcquisitionModal: React.FC<PdfAcquisitionModalProps> = ({
  isOpen,
  onClose,
  fileBase,
  metadata,
  workspaceDirHandle,
  isDownloading,
  downloadError,
  onRetryDownload,
  onPdfAttached,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isSavingLocal, setIsSavingLocal] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const publisherUrl =
    metadata?.publisherUrl ||
    (metadata?.doi ? `https://doi.org/${metadata.doi}` : metadata?.oaUrl);
  const title = metadata?.title || fileBase;

  const handleProcessFile = async (file: File) => {
    if (
      !file.name.toLowerCase().endsWith('.pdf') &&
      file.type !== 'application/pdf'
    ) {
      setLocalError('Please select a valid .pdf file.');
      agentLogger.warn(
        'PDF',
        `Invalid file dropped: ${file.name} is not a PDF`,
      );
      return;
    }

    setLocalError(null);
    setIsSavingLocal(true);

    try {
      if (workspaceDirHandle) {
        const res = await saveLocalPdfToWorkspace(
          workspaceDirHandle,
          fileBase,
          file,
        );
        if (!res.success) {
          setLocalError(res.error || 'Failed to save PDF to workspace');
          return;
        }
      }
      onPdfAttached(file);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLocalError(msg);
    } finally {
      setIsSavingLocal(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragOver(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      await handleProcessFile(file);
    }
  };

  const handleFileInputChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      await handleProcessFile(file);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-in fade-in duration-150">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close PDF attachment dialog"
        className="absolute inset-0 border-0 bg-[var(--vs-bg-backdrop)]/60 p-0 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <dialog
        open
        aria-modal="true"
        aria-label={
          isDownloading ? 'Downloading PDF' : 'Attach or download PDF'
        }
        className="relative z-10 m-0 bg-[var(--vs-bg-menu)] border border-[var(--vs-border-separator)] rounded-xl shadow-2xl w-full max-w-md overflow-hidden flex flex-col text-xs text-[var(--vs-fg-primary)]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--vs-border-separator)] bg-[var(--vs-bg-surface)]">
          <div className="flex flex-col min-w-0 pr-2">
            <span className="font-semibold text-sm text-[var(--vs-fg-active)]">
              {isDownloading ? 'Downloading PDF...' : 'Attach or Download PDF'}
            </span>
            <span
              className="text-[11px] text-[var(--vs-fg-muted)] truncate mt-0.5"
              title={title}
            >
              {title}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)] transition-colors flex-shrink-0"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 flex flex-col space-y-3.5">
          {/* State 1: In-flight auto-downloading */}
          {isDownloading ? (
            <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-border-separator)] rounded-lg p-5 flex flex-col items-center text-center space-y-2.5">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--vs-fg-info)]" />
              <div className="text-xs font-medium text-[var(--vs-fg-active)]">
                Searching Open Access Repositories...
              </div>
              <p className="text-[11px] text-[var(--vs-fg-muted)] max-w-xs leading-relaxed">
                Checking Europe PMC and open access resolvers. Stream telemetry
                is streaming in the <strong>Output</strong> panel below.
              </p>
            </div>
          ) : (
            <>
              {/* Paywall / Download Restricted Banner */}
              {downloadError && (
                <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-fg-danger)]/35 rounded-lg p-3 flex items-start space-x-2.5 text-xs text-[var(--vs-fg-danger)]">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-[var(--vs-fg-danger)]" />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-[var(--vs-fg-danger)]">
                      Direct download restricted
                    </div>
                    <div className="text-[11px] text-[var(--vs-fg-active)]/80 mt-0.5 line-clamp-2">
                      {downloadError}
                    </div>
                    {publisherUrl && (
                      <div className="mt-2">
                        <a
                          href={publisherUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center space-x-1.5 px-2.5 py-1 bg-[var(--vs-bg-surface)] hover:bg-[var(--vs-bg-surface)]/80 border border-[var(--vs-fg-danger)]/50 rounded text-xs text-[var(--vs-fg-active)] transition-colors"
                        >
                          <Globe className="w-3.5 h-3.5 text-[var(--vs-fg-info)]" />
                          <span>Open Publisher Webpage</span>
                          <ExternalLink className="w-3 h-3 opacity-70" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Local Error */}
              {localError && (
                <div className="bg-[var(--vs-bg-surface)] border border-[var(--vs-fg-danger)]/40 rounded-lg p-2.5 text-xs text-[var(--vs-fg-danger)]">
                  {localError}
                </div>
              )}

              {/* Drag & Drop PDF Dropzone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border border-dashed rounded-lg p-5 flex flex-col items-center justify-center cursor-pointer transition-all ${
                  isDragOver
                    ? 'border-[var(--vs-fg-info)] bg-[var(--vs-bg-surface)]/50'
                    : 'border-[var(--vs-border-subtle)] bg-[var(--vs-bg-surface)] hover:border-[var(--vs-fg-info)]/60 hover:bg-[var(--vs-bg-surface)]/80'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf"
                  className="hidden"
                  onChange={handleFileInputChange}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isSavingLocal}
                  className="flex w-full flex-col items-center bg-transparent text-center disabled:cursor-wait"
                >
                  <div className="w-8 h-8 rounded-full bg-[var(--vs-bg-surface)] flex items-center justify-center text-[var(--vs-fg-info)] mb-2">
                    {isSavingLocal ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileUp className="w-4 h-4" />
                    )}
                  </div>
                  <div className="text-xs font-medium text-[var(--vs-fg-active)] mb-0.5">
                    {isSavingLocal
                      ? 'Attaching PDF...'
                      : 'Drop local PDF here or click to browse'}
                  </div>
                  <div className="text-[11px] text-[var(--vs-fg-muted)]">
                    Saves to{' '}
                    <span className="font-mono text-[var(--vs-fg-muted)]">
                      papers/{fileBase}.pdf
                    </span>
                  </div>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--vs-border-separator)] bg-[var(--vs-bg-surface)]">
          <div>
            {!isDownloading && (
              <button
                type="button"
                onClick={onRetryDownload}
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[var(--vs-bg-hover)] hover:bg-[var(--vs-bg-active)] text-[var(--vs-fg-primary)] hover:text-[var(--vs-fg-active)] border border-[var(--vs-border-separator)] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3 text-[var(--vs-fg-info)]" />
                <span>Auto-Download OA</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded text-xs font-medium bg-transparent hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer"
          >
            {isDownloading ? 'Dismiss' : 'Cancel'}
          </button>
        </div>
      </dialog>
    </div>
  );
};
