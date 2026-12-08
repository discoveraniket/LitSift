import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { Loader2 } from 'lucide-react';
import {
  buildDomTextIndex,
  createRangeFromTextIndex,
  findQuoteOffsets,
  findQuoteOffsetsWithFallback,
  resolveSentenceBoundsForMatch,
} from '../../../utils/quoteMatchUtils';
import './textLayer.css';

export interface PdfProvenanceHighlight {
  id: number;
  pageNumber: number;
  quote: string;
  keyword?: string;
}

interface HighlightBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function mergeClientRectsIntoLines(
  rectList: DOMRectList | DOMRect[],
  containerRect: DOMRect
): HighlightBox[] {
  const raw: HighlightBox[] = [];
  for (const rect of Array.from(rectList)) {
    if (rect.width < 0.5 || rect.height < 0.5) continue;
    raw.push({
      left: rect.left - containerRect.left,
      top: rect.top - containerRect.top,
      width: rect.width,
      height: rect.height,
    });
  }
  if (raw.length === 0) return [];

  raw.sort((a, b) => (Math.abs(a.top - b.top) <= 4 ? a.left - b.left : a.top - b.top));

  const merged: HighlightBox[] = [];
  for (const box of raw) {
    const last = merged[merged.length - 1];
    const sameLine =
      last &&
      Math.abs(box.top - last.top) <= Math.max(4, Math.min(box.height, last.height) * 0.45) &&
      Math.abs(box.height - last.height) <= Math.max(6, last.height * 0.6);

    const maxGap = Math.max(24, box.height * 2);
    if (sameLine && box.left <= last.left + last.width + maxGap) {
      const right = Math.max(last.left + last.width, box.left + box.width);
      const bottom = Math.max(last.top + last.height, box.top + box.height);
      last.left = Math.min(last.left, box.left);
      last.top = Math.min(last.top, box.top);
      last.width = right - last.left;
      last.height = bottom - last.top;
    } else {
      merged.push({ ...box });
    }
  }
  return merged;
}

interface PdfPageItemProps {
  pageNumber: number;
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  scale: number;
  isVisible: boolean;
  defaultDimensions?: { width: number; height: number };
  onDimensionsLoaded?: (pageNumber: number, width: number, height: number) => void;
  highlight?: PdfProvenanceHighlight | null;
  onHighlightPositioned?: (highlightId: number, element: HTMLElement) => void;
}

export const PdfPageItem: React.FC<PdfPageItemProps> = ({
  pageNumber,
  pdfDoc,
  scale,
  isVisible,
  defaultDimensions,
  onDimensionsLoaded,
  highlight,
  onHighlightPositioned,
}) => {
  const [rendered, setRendered] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [textLayerVersion, setTextLayerVersion] = useState<number>(0);
  const [pageDimensions, setPageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [underlineRects, setUnderlineRects] = useState<HighlightBox[]>([]);
  const [keywordRects, setKeywordRects] = useState<HighlightBox[]>([]);
  const [showKeywordFlash, setShowKeywordFlash] = useState<boolean>(false);

  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const firstHighlightElRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<any>(null);
  const textLayerInstanceRef = useRef<any>(null);
  const activeFlashIdRef = useRef<number | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
          if (!isCancelled) {
            setTextLayerVersion((v) => v + 1);
          }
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

  // Compute provenance line-underline and exact-keyword highlight overlays
  useEffect(() => {
    if (
      !highlight ||
      !rendered ||
      textLayerVersion === 0 ||
      !textLayerRef.current ||
      !pageContainerRef.current
    ) {
      setUnderlineRects([]);
      setKeywordRects([]);
      if (!highlight) {
        setShowKeywordFlash(false);
        activeFlashIdRef.current = null;
        if (flashTimerRef.current) {
          clearTimeout(flashTimerRef.current);
          flashTimerRef.current = null;
        }
      }
      return;
    }

    const domIndex = buildDomTextIndex(textLayerRef.current, { insertSpanBoundaries: true });
    if (!domIndex.text) {
      setUnderlineRects([]);
      setKeywordRects([]);
      return;
    }

    const containerRect = pageContainerRef.current.getBoundingClientRect();
    let nextUnderlines: HighlightBox[] = [];
    let nextKeywords: HighlightBox[] = [];

    const quoteText = highlight.quote.trim();
    const quoteMatch = quoteText
      ? findQuoteOffsetsWithFallback(domIndex.text, quoteText)
      : null;

    const sentenceBounds = quoteMatch
      ? resolveSentenceBoundsForMatch(domIndex.text, quoteMatch)
      : null;

    if (sentenceBounds) {
      const quoteRange = createRangeFromTextIndex(
        domIndex,
        sentenceBounds.start,
        sentenceBounds.end
      );
      if (quoteRange) {
        nextUnderlines = mergeClientRectsIntoLines(quoteRange.getClientRects(), containerRect);
      }
    }

    const keywordText = highlight.keyword?.trim() || '';
    if (keywordText) {
      let kwOffsets: { start: number; end: number } | null = null;
      if (sentenceBounds) {
        const slice = domIndex.text.slice(sentenceBounds.start, sentenceBounds.end);
        const rel = findQuoteOffsets(slice, keywordText);
        if (rel) {
          kwOffsets = {
            start: sentenceBounds.start + rel.start,
            end: sentenceBounds.start + rel.end,
          };
        }
      } else if (!quoteText) {
        kwOffsets = findQuoteOffsets(domIndex.text, keywordText);
      }

      if (kwOffsets) {
        const kwRange = createRangeFromTextIndex(domIndex, kwOffsets.start, kwOffsets.end);
        if (kwRange) {
          nextKeywords = mergeClientRectsIntoLines(kwRange.getClientRects(), containerRect);
        }
      }
    }

    setUnderlineRects(nextUnderlines);
    setKeywordRects(nextKeywords);

    if (nextKeywords.length > 0 && activeFlashIdRef.current !== highlight.id) {
      activeFlashIdRef.current = highlight.id;
      setShowKeywordFlash(true);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setShowKeywordFlash(false);
        flashTimerRef.current = null;
      }, 3100);
    } else if (nextKeywords.length === 0) {
      setShowKeywordFlash(false);
    }
  }, [highlight, rendered, textLayerVersion]);

  // Clean up flash timer on unmount
  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Fine-scroll matched line into center view after overlay renders
  useEffect(() => {
    if (!highlight || (underlineRects.length === 0 && keywordRects.length === 0)) return;
    const rafId = requestAnimationFrame(() => {
      if (firstHighlightElRef.current) {
        onHighlightPositioned?.(highlight.id, firstHighlightElRef.current);
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [highlight, underlineRects, keywordRects, onHighlightPositioned]);

  return (
    <div
      ref={pageContainerRef}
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

      {/* Non-destructive Provenance Highlight Overlay Layer */}
      {(underlineRects.length > 0 || (showKeywordFlash && keywordRects.length > 0)) && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none z-[1]"
        >
          {underlineRects.map((box, idx) => (
            <div
              key={`ul-${highlight?.id}-${idx}`}
              ref={idx === 0 ? firstHighlightElRef : undefined}
              className="litsift-pdf-quote-underline"
              style={{
                left: `${box.left}px`,
                top: `${box.top}px`,
                width: `${box.width}px`,
                height: `${box.height}px`,
              }}
            />
          ))}
          {showKeywordFlash &&
            keywordRects.map((box, idx) => (
              <div
                key={`kw-${highlight?.id}-${idx}`}
                ref={underlineRects.length === 0 && idx === 0 ? firstHighlightElRef : undefined}
                className="litsift-pdf-keyword-flash"
                style={{
                  left: `${box.left - 2}px`,
                  top: `${box.top - 1}px`,
                  width: `${box.width + 4}px`,
                  height: `${box.height + 2}px`,
                }}
              />
            ))}
        </div>
      )}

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
