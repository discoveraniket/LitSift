import type React from 'react';
import { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  StretchHorizontal,
  Maximize2,
} from 'lucide-react';

interface PdfFloatingControlsProps {
  currentPage: number;
  numPages: number;
  scale: number;
  fitMode: 'width' | 'page' | 'custom';
  onPageChange: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onToggleFit: () => void;
}

export const PdfFloatingControls: React.FC<PdfFloatingControlsProps> = ({
  currentPage,
  numPages,
  scale,
  fitMode,
  onPageChange,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleFit,
}) => {
  const [pageInput, setPageInput] = useState<string>(String(currentPage));
  const [isEditingPage, setIsEditingPage] = useState<boolean>(false);

  useEffect(() => {
    if (!isEditingPage) {
      setPageInput(String(currentPage));
    }
  }, [currentPage, isEditingPage]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIsEditingPage(false);
    const parsed = Number.parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= numPages) {
      onPageChange(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  if (numPages <= 0) return null;

  const isFitActive = fitMode === 'width' || fitMode === 'page';
  const fitTooltip =
    fitMode === 'width'
      ? 'Fitted to Width (Click to Fit Page)'
      : fitMode === 'page'
        ? 'Fitted to Page (Click to Fit Width)'
        : 'Fit to Width';

  return (
    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-[var(--vs-bg-surface)]/85 hover:bg-[var(--vs-bg-surface)]/95 backdrop-blur-md border border-[var(--vs-bg-surface)]/80 shadow-[0_8px_30px_rgb(0,0,0,0.5)] text-[var(--vs-fg-primary)] text-xs transition-all duration-200 select-none">
      {/* Page Navigation */}
      <div className="flex items-center space-x-1">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          className="p-1 rounded-full hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
          title="Previous page"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <form
          onSubmit={handlePageSubmit}
          className="flex items-center space-x-1 px-1"
        >
          {isEditingPage ? (
            <input
              type="text"
              // biome-ignore lint/a11y/noAutofocus: page editing starts from an explicit page-number click
              autoFocus
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={handlePageSubmit}
              className="w-8 text-center bg-[var(--vs-bg-surface)] border border-[var(--vs-fg-info)] rounded px-0.5 text-[11px] font-mono text-[var(--vs-fg-active)] focus:outline-none"
            />
          ) : (
            <span
              onClick={() => setIsEditingPage(true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setIsEditingPage(true);
                }
              }}
              // biome-ignore lint/a11y/useSemanticElements: page indicator is an inline control inside a form
              role="button"
              tabIndex={0}
              className="cursor-pointer hover:text-[var(--vs-fg-info)] text-[11px] font-mono px-1 rounded hover:bg-[var(--vs-bg-surface)] transition-colors"
              title="Click to jump to page"
            >
              {currentPage}
            </span>
          )}
          <span className="text-[11px] font-mono text-[var(--vs-fg-muted)]">
            / {numPages}
          </span>
        </form>

        <button
          type="button"
          disabled={currentPage >= numPages}
          onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
          className="p-1 rounded-full hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
          title="Next page"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Divider */}
      <div className="h-3.5 w-[1px] bg-[var(--vs-bg-surface)] mx-0.5" />

      {/* Zoom Controls */}
      <div className="flex items-center space-x-1">
        <button
          type="button"
          onClick={onZoomOut}
          className="p-1 rounded-full hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer"
          title="Zoom out"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          className="text-[11px] font-mono text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-info)] w-11 text-center py-0.5 rounded hover:bg-[var(--vs-bg-hover)] transition-colors cursor-pointer"
          title="Reset zoom to 100%"
        >
          {Math.round(scale * 100)}%
        </button>

        <button
          type="button"
          onClick={onZoomIn}
          className="p-1 rounded-full hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] transition-colors cursor-pointer"
          title="Zoom in"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Divider */}
      <div className="h-3.5 w-[1px] bg-[var(--vs-bg-surface)] mx-0.5" />

      {/* Unified Responsive Fit Toggle Button */}
      <button
        type="button"
        onClick={onToggleFit}
        className={`p-1 rounded-full transition-colors cursor-pointer ${
          isFitActive
            ? 'text-[var(--vs-fg-info)] bg-[var(--vs-bg-hover)]'
            : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-hover)]'
        }`}
        title={fitTooltip}
      >
        {fitMode === 'page' ? (
          <Maximize2 className="w-3.5 h-3.5" />
        ) : (
          <StretchHorizontal className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};
