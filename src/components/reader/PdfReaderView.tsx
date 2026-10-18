import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, ExternalLink, Loader2 } from 'lucide-react';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PdfReaderViewProps {
  pdfBlob?: Blob | null;
  pdfArrayBuffer?: ArrayBuffer | null;
  fileName?: string;
}

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  pdfBlob,
  pdfArrayBuffer,
  fileName = 'document.pdf',
}) => {
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.2);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [useNativeViewer, setUseNativeViewer] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<any>(null);

  // Generate object URL for native fallback / external open
  useEffect(() => {
    let url: string | null = null;
    if (pdfBlob) {
      url = URL.createObjectURL(pdfBlob);
      setBlobUrl(url);
    } else if (pdfArrayBuffer) {
      const blob = new Blob([pdfArrayBuffer], { type: 'application/pdf' });
      url = URL.createObjectURL(blob);
      setBlobUrl(url);
    }

    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [pdfBlob, pdfArrayBuffer]);

  // Load PDF Document via pdfjs-dist
  useEffect(() => {
    let isCancelled = false;

    const loadPdf = async () => {
      setLoading(true);
      setError(null);

      try {
        let data: ArrayBuffer | Uint8Array;
        if (pdfArrayBuffer) {
          data = pdfArrayBuffer;
        } else if (pdfBlob) {
          data = await pdfBlob.arrayBuffer();
        } else {
          setError('No PDF data provided');
          setLoading(false);
          return;
        }

        const loadingTask = pdfjsLib.getDocument({ data });
        const doc = await loadingTask.promise;

        if (isCancelled) return;
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setCurrentPage(1);
        setLoading(false);
      } catch (err: any) {
        if (isCancelled) return;
        console.warn('PDF.js canvas load failed, switching to native viewer:', err);
        setError('Canvas rendering encountered an issue. You can use the native viewer.');
        setUseNativeViewer(true);
        setLoading(false);
      }
    };

    loadPdf();

    return () => {
      isCancelled = true;
      if (pdfDocRef.current) {
        try {
          pdfDocRef.current.loadingTask.destroy();
        } catch {
          // ignore
        }
        pdfDocRef.current = null;
      }
    };
  }, [pdfBlob, pdfArrayBuffer]);

  // Render current page onto canvas
  useEffect(() => {
    if (!pdfDocRef.current || useNativeViewer) return;

    let isCancelled = false;

    const renderPage = async () => {
      try {
        const page = await pdfDocRef.current!.getPage(currentPage);
        if (isCancelled) return;

        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.height = viewport.height;
        canvas.width = viewport.width;

        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const renderContext = {
          canvasContext: context,
          viewport,
        };

        const task = page.render(renderContext as any);
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error('Error rendering PDF page:', err);
        }
      }
    };

    renderPage();

    return () => {
      isCancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [currentPage, scale, useNativeViewer]);

  return (
    <div className="flex flex-col h-full bg-[#1e1e1e] text-[#cccccc] font-sans">
      {/* Minimalist PDF Toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#252526] border-b border-[#2d2d2d] shrink-0 text-xs">
        <div className="flex items-center space-x-2">
          <span className="font-medium text-[#c9d1d9] truncate max-w-xs">{fileName}</span>
          {!useNativeViewer && numPages > 0 && (
            <div className="flex items-center space-x-1 pl-3 text-[#8b949e]">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded hover:bg-[#333333] disabled:opacity-40 disabled:hover:bg-transparent"
                title="Previous page"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-1 text-[11px] font-mono">
                {currentPage} / {numPages}
              </span>
              <button
                disabled={currentPage >= numPages}
                onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                className="p-1 rounded hover:bg-[#333333] disabled:opacity-40 disabled:hover:bg-transparent"
                title="Next page"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center space-x-2">
          {!useNativeViewer && (
            <div className="flex items-center space-x-1 pr-2 border-r border-[#3c3c3c]">
              <button
                onClick={() => setScale((s) => Math.max(0.6, s - 0.2))}
                className="p-1 rounded hover:bg-[#333333] text-[#8b949e] hover:text-white"
                title="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono text-[#8b949e] w-10 text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                onClick={() => setScale((s) => Math.min(2.5, s + 0.2))}
                className="p-1 rounded hover:bg-[#333333] text-[#8b949e] hover:text-white"
                title="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            onClick={() => setUseNativeViewer(!useNativeViewer)}
            className="px-2 py-1 rounded bg-[#2d2d2d] hover:bg-[#383838] text-[11px] text-[#c9d1d9] transition-colors"
          >
            {useNativeViewer ? 'Switch to Canvas View' : 'Use Native PDF Engine'}
          </button>

          {blobUrl && (
            <a
              href={blobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center space-x-1 px-2 py-1 rounded bg-[#2d2d2d] hover:bg-[#383838] text-[11px] text-[#58a6ff] hover:text-[#79c0ff] transition-colors"
              title="Open in new window"
            >
              <span>New Window</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Main PDF View Area */}
      <div className="flex-1 overflow-auto bg-[#181818] flex items-center justify-center p-4">
        {loading ? (
          <div className="flex items-center space-x-2 text-sm text-[#8b949e]">
            <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
            <span>Loading PDF...</span>
          </div>
        ) : error && !useNativeViewer ? (
          <div className="text-center p-6 space-y-3">
            <p className="text-sm text-[#f85149]">{error}</p>
            <button
              onClick={() => setUseNativeViewer(true)}
              className="px-3 py-1.5 rounded bg-[#238636] text-white text-xs font-medium hover:bg-[#2ea043]"
            >
              Open in Native PDF Viewer
            </button>
          </div>
        ) : useNativeViewer && blobUrl ? (
          <iframe
            src={blobUrl}
            title={fileName}
            className="w-full h-full rounded border border-[#2d2d2d]"
          />
        ) : (
          <div className="shadow-2xl rounded overflow-hidden bg-white">
            <canvas ref={canvasRef} className="block" />
          </div>
        )}
      </div>
    </div>
  );
};

export default PdfReaderView;
