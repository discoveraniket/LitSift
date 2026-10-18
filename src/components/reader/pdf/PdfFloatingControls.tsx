import React, { useState, useEffect } from 'react';
import { 
  ChevronLeft, 
  ChevronRight, 
  ZoomIn, 
  ZoomOut, 
  ExternalLink, 
  StretchHorizontal, 
  Maximize2,
  Layers,
  FileCode
} from 'lucide-react';

interface PdfFloatingControlsProps {
  currentPage: number;
  numPages: number;
  scale: number;
  fitMode: 'width' | 'page' | 'custom';
  blobUrl?: string | null;
  useNativeViewer: boolean;
  onPageChange: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFitWidth: () => void;
  onFitPage: () => void;
  onToggleNativeViewer: () => void;
}

export const PdfFloatingControls: React.FC<PdfFloatingControlsProps> = ({
  currentPage,
  numPages,
  scale,
  fitMode,
  blobUrl,
  useNativeViewer,
  onPageChange,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFitWidth,
  onFitPage,
  onToggleNativeViewer,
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
    const parsed = parseInt(pageInput, 10);
    if (!isNaN(parsed) && parsed >= 1 && parsed <= numPages) {
      onPageChange(parsed);
    } else {
      setPageInput(String(currentPage));
    }
  };

  if (numPages <= 0 && !blobUrl) return null;

  return (
    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-30 flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-[#1e1e20]/85 hover:bg-[#1e1e20]/95 backdrop-blur-md border border-[#38383a]/80 shadow-[0_8px_30px_rgb(0,0,0,0.5)] text-[#cccccc] text-xs transition-all duration-200 select-none">
      {/* Page Navigation */}
      {numPages > 0 && !useNativeViewer && (
        <div className="flex items-center space-x-1">
          <button
            disabled={currentPage <= 1}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#f0f6fc] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          <form onSubmit={handlePageSubmit} className="flex items-center space-x-1 px-1">
            {isEditingPage ? (
              <input
                type="text"
                autoFocus
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={handlePageSubmit}
                className="w-8 text-center bg-[#2d2d30] border border-[#58a6ff] rounded px-0.5 text-[11px] font-mono text-[#f0f6fc] focus:outline-none"
              />
            ) : (
              <span
                onClick={() => setIsEditingPage(true)}
                className="cursor-pointer hover:text-[#58a6ff] text-[11px] font-mono px-1 rounded hover:bg-[#2d2d30] transition-colors"
                title="Click to jump to page"
              >
                {currentPage}
              </span>
            )}
            <span className="text-[11px] font-mono text-[#6e7681]">/ {numPages}</span>
          </form>

          <button
            disabled={currentPage >= numPages}
            onClick={() => onPageChange(Math.min(numPages, currentPage + 1))}
            className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#f0f6fc] disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
            title="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Divider */}
      {!useNativeViewer && <div className="h-3.5 w-[1px] bg-[#38383a] mx-0.5" />}

      {/* Zoom Controls */}
      {!useNativeViewer && (
        <div className="flex items-center space-x-1">
          <button
            onClick={onZoomOut}
            className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#f0f6fc] transition-colors"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onResetZoom}
            className="text-[11px] font-mono text-[#8b949e] hover:text-[#58a6ff] w-11 text-center py-0.5 rounded hover:bg-[#333336] transition-colors"
            title="Reset zoom to 100%"
          >
            {Math.round(scale * 100)}%
          </button>

          <button
            onClick={onZoomIn}
            className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#f0f6fc] transition-colors"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Divider */}
      {!useNativeViewer && <div className="h-3.5 w-[1px] bg-[#38383a] mx-0.5" />}

      {/* Responsive Fit Modes */}
      {!useNativeViewer && (
        <div className="flex items-center space-x-1">
          <button
            onClick={onFitWidth}
            className={`p-1 rounded-full transition-colors ${
              fitMode === 'width'
                ? 'text-[#58a6ff] bg-[#333336]'
                : 'text-[#8b949e] hover:text-[#f0f6fc] hover:bg-[#333336]'
            }`}
            title="Fit to Width"
          >
            <StretchHorizontal className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={onFitPage}
            className={`p-1 rounded-full transition-colors ${
              fitMode === 'page'
                ? 'text-[#58a6ff] bg-[#333336]'
                : 'text-[#8b949e] hover:text-[#f0f6fc] hover:bg-[#333336]'
            }`}
            title="Fit to Page"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Divider */}
      <div className="h-3.5 w-[1px] bg-[#38383a] mx-0.5" />

      {/* Native Viewer & Window Actions */}
      <div className="flex items-center space-x-1">
        <button
          onClick={onToggleNativeViewer}
          className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#f0f6fc] transition-colors"
          title={useNativeViewer ? 'Switch to Continuous Canvas View' : 'Use Native Browser PDF Viewer'}
        >
          {useNativeViewer ? <Layers className="w-3.5 h-3.5 text-[#58a6ff]" /> : <FileCode className="w-3.5 h-3.5" />}
        </button>

        {blobUrl && (
          <a
            href={blobUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1 rounded-full hover:bg-[#333336] text-[#8b949e] hover:text-[#58a6ff] transition-colors"
            title="Open in new window / tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        )}
      </div>
    </div>
  );
};
