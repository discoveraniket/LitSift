import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { Loader2 } from 'lucide-react';
import './textLayer.css';

interface PdfPageItemProps {
  pageNumber: number;
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  scale: number;
  isVisible: boolean;
  defaultDimensions?: { width: number; height: number };
  onDimensionsLoaded?: (pageNumber: number, width: number, height: number) => void;
}

export const PdfPageItem: React.FC<PdfPageItemProps> = ({
  pageNumber,
  pdfDoc,
  scale,
  isVisible,
  defaultDimensions,
  onDimensionsLoaded,
}) => {
  const [rendered, setRendered] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<any>(null);
  const textLayerInstanceRef = useRef<any>(null);

  const width = pageDimensions?.width ?? defaultDimensions?.width ?? Math.round(612 * scale);
  const height = pageDimensions?.height ?? defaultDimensions?.height ?? Math.round(792 * scale);

  useEffect(() => {
    // Only render when page is visible or near viewport
    if (!isVisible || !pdfDoc) return;

    let isCancelled = false;

    const renderPage = async () => {
      try {
        setLoading(true);
        const page = await pdfDoc.getPage(pageNumber);
        if (isCancelled) return;

        const viewport = page.getViewport({ scale });
        setPageDimensions({ width: viewport.width, height: viewport.height });
        onDimensionsLoaded?.(pageNumber, viewport.width, viewport.height);

        const canvas = canvasRef.current;
        if (!canvas) {
          setLoading(false);
          return;
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setLoading(false);
          return;
        }

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // Ignore cancellation
          }
        }

        const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined;
        const task = page.render({
          canvasContext: ctx,
          viewport,
          transform,
        } as any);

        renderTaskRef.current = task;
        await task.promise;

        if (isCancelled) return;

        // Render Selectable Text Layer overlay
        const textLayerDiv = textLayerRef.current;
        if (textLayerDiv) {
          textLayerDiv.innerHTML = '';
          textLayerDiv.style.setProperty('--total-scale-factor', String(viewport.scale));

          if (textLayerInstanceRef.current) {
            try {
              textLayerInstanceRef.current.cancel();
            } catch {
              // Ignore cancellation
            }
          }

          const textContent = await page.getTextContent();
          if (isCancelled) return;

          const textLayer = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textLayerDiv,
            viewport,
          });

          textLayerInstanceRef.current = textLayer;
          await textLayer.render();
        }

        if (!isCancelled) {
          setRendered(true);
          setLoading(false);
        }
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(`Error rendering PDF page ${pageNumber}:`, err);
        }
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    renderPage();

    return () => {
      isCancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation
        }
      }
      if (textLayerInstanceRef.current) {
        try {
          textLayerInstanceRef.current.cancel();
        } catch {
          // Ignore cancellation
        }
      }
    };
  }, [pageNumber, pdfDoc, scale, isVisible, onDimensionsLoaded]);

  return (
    <div
      id={`pdf-page-${pageNumber}`}
      data-page-number={pageNumber}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        minWidth: `${width}px`,
        minHeight: `${height}px`,
      }}
      className="relative mb-6 bg-white shadow-xl rounded-sm transition-shadow duration-200 select-text overflow-hidden"
    >
      {/* Canvas Layer */}
      <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />

      {/* Selectable Text Layer */}
      <div
        ref={textLayerRef}
        className="textLayer pdf-text-layer absolute inset-0 select-text"
        style={{
          width: `${width}px`,
          height: `${height}px`,
        }}
      />

      {/* Loading & Unrendered Placeholder */}
      {(!rendered || loading) && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center bg-[#fdfdfd] transition-opacity duration-200 pointer-events-none ${
            rendered ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {loading ? (
            <div className="flex items-center space-x-2 text-xs text-[#6e7681]">
              <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff]" />
              <span>Rendering Page {pageNumber}...</span>
            </div>
          ) : (
            <div className="text-xs font-mono text-[#8c959f]">
              Page {pageNumber}
            </div>
          )}
        </div>
      )}

      {/* Subtle Page Number Stamp at Bottom Right */}
      <div className="absolute bottom-2 right-3 text-[10px] font-mono text-[#666666] opacity-60 pointer-events-none select-none z-10">
        {pageNumber}
      </div>
    </div>
  );
};
