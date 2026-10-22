import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Loader2 } from 'lucide-react';
import { PdfPageItem } from './pdf/PdfPageItem';
import { PdfFloatingControls } from './pdf/PdfFloatingControls';
import { extractOutlineFromPdf } from '../../utils/pdfOutlineParser';
import { TocItem } from '../../utils/tocParser';
import {
  PROVENANCE_NAVIGATE_EVENT,
  ProvenanceNavigateEventDetail,
  normalizeText,
  tokenize,
  tokenOverlap,
} from '../../services/provenanceService';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PdfReaderViewProps {
  pdfBlob?: Blob | null;
  pdfArrayBuffer?: ArrayBuffer | null;
  fileName?: string;
  onOutlineLoaded?: (outline: TocItem[]) => void;
}

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  pdfBlob,
  pdfArrayBuffer,
  fileName = 'document.pdf',
  onOutlineLoaded,
}) => {
  const [numPages, setNumPages] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [fitMode, setFitMode] = useState<'width' | 'page' | 'custom'>('custom');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [useNativeViewer, setUseNativeViewer] = useState<boolean>(false);
  const [visiblePages, setVisiblePages] = useState<Set<number>>(new Set([1]));
  const [unscaledDimensions, setUnscaledDimensions] = useState<{ width: number; height: number }>({
    width: 612,
    height: 792,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const isUserScrollingRef = useRef<boolean>(false);
  const scrollTimeoutRef = useRef<any>(null);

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

  // Load PDF Document via pdfjs-dist once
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

        // Fetch page 1 unscaled dimensions for auto-fitting calculations
        try {
          const firstPage = await doc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1.0 });
          if (!isCancelled) {
            setUnscaledDimensions({ width: vp.width, height: vp.height });
          }
        } catch {
          // Keep defaults
        }

        // Fetch document outline bookmarks if available
        try {
          const outlineItems = await extractOutlineFromPdf(doc, false);
          if (!isCancelled && outlineItems && outlineItems.length > 0) {
            onOutlineLoaded?.(outlineItems);
            window.dispatchEvent(
              new CustomEvent('litsift-pdf-outline-loaded', {
                detail: { fileName, items: outlineItems },
              })
            );
          }
        } catch {
          // Outline not present
        }

        setLoading(false);
      } catch (err: any) {
        if (isCancelled) return;
        console.warn('PDF.js document load failed, switching to native viewer:', err);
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
  }, [pdfBlob, pdfArrayBuffer, onOutlineLoaded]);

  // Fit to Width calculation
  const applyFitWidth = useCallback(() => {
    const container = containerRef.current;
    if (!container || !unscaledDimensions.width) return;
    const availableWidth = container.clientWidth - 64;
    if (availableWidth <= 0) return;
    const newScale = Math.max(0.5, Math.min(2.8, Number((availableWidth / unscaledDimensions.width).toFixed(2))));
    setScale(newScale);
    setFitMode('width');
  }, [unscaledDimensions.width]);

  // Fit to Page calculation
  const applyFitPage = useCallback(() => {
    const container = containerRef.current;
    if (!container || !unscaledDimensions.height) return;
    const availableHeight = container.clientHeight - 64;
    if (availableHeight <= 0) return;
    const newScale = Math.max(0.5, Math.min(2.8, Number((availableHeight / unscaledDimensions.height).toFixed(2))));
    setScale(newScale);
    setFitMode('page');
  }, [unscaledDimensions.height]);

  const handleZoomIn = useCallback(() => {
    setFitMode('custom');
    setScale((s) => Math.min(3.0, Number((s + 0.15).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setFitMode('custom');
    setScale((s) => Math.max(0.5, Number((s - 0.15).toFixed(2))));
  }, []);

  const handleResetZoom = useCallback(() => {
    setFitMode('custom');
    setScale(1.0);
  }, []);

  // ResizeObserver to automatically re-fit on container dimension changes
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const resizeObserver = new ResizeObserver(() => {
      if (fitMode === 'width') {
        applyFitWidth();
      } else if (fitMode === 'page') {
        applyFitPage();
      }
    });

    resizeObserver.observe(container);
    return () => {
      resizeObserver.disconnect();
    };
  }, [fitMode, applyFitWidth, applyFitPage]);

  // Set up intersection observer for lazy rendering of visible and nearby pages
  useEffect(() => {
    const container = containerRef.current;
    if (!container || numPages === 0 || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((prev) => {
          let updated = false;
          const next = new Set(prev);

          entries.forEach((entry) => {
            const pageNum = Number(entry.target.getAttribute('data-page-number'));
            if (!pageNum) return;

            if (entry.isIntersecting) {
              if (!next.has(pageNum)) {
                next.add(pageNum);
                updated = true;
              }
              // Preload adjacent pages
              if (pageNum > 1 && !next.has(pageNum - 1)) {
                next.add(pageNum - 1);
                updated = true;
              }
              if (pageNum < numPages && !next.has(pageNum + 1)) {
                next.add(pageNum + 1);
                updated = true;
              }
            }
          });

          return updated ? next : prev;
        });
      },
      {
        root: container,
        rootMargin: '600px 0px 600px 0px',
        threshold: [0, 0.05],
      }
    );

    const pageElements = container.querySelectorAll('[data-page-number]');
    pageElements.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, [numPages, scale, loading]);

  // Track scroll position to update current page indicator and dynamically render nearby pages
  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const containerTop = containerRect.top;
    const pageElements = Array.from(container.querySelectorAll('[data-page-number]'));

    // Dynamic proximity fallback: ensure any page within or approaching viewport is marked visible
    const buffer = 600;
    const viewTop = containerRect.top - buffer;
    const viewBottom = containerRect.bottom + buffer;

    const nearbyPages: number[] = [];
    let activePage = 1;
    let minDistance = Infinity;

    pageElements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const pageNum = Number(el.getAttribute('data-page-number'));
      if (pageNum) {
        if (rect.bottom >= viewTop && rect.top <= viewBottom) {
          nearbyPages.push(pageNum);
        }

        const distance = Math.abs(rect.top - containerTop);
        if (distance < minDistance) {
          minDistance = distance;
          activePage = pageNum;
        }
      }
    });

    if (nearbyPages.length > 0) {
      setVisiblePages((prev) => {
        let changed = false;
        const next = new Set(prev);
        nearbyPages.forEach((p) => {
          if (!next.has(p)) {
            next.add(p);
            changed = true;
          }
          if (p > 1 && !next.has(p - 1)) {
            next.add(p - 1);
            changed = true;
          }
          if (p < numPages && !next.has(p + 1)) {
            next.add(p + 1);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }

    if (!isUserScrollingRef.current) {
      setCurrentPage(activePage);
      window.dispatchEvent(
        new CustomEvent('litsift-pdf-page-changed', {
          detail: { pageNumber: activePage, fileName },
        })
      );
    }
  }, [fileName, numPages]);

  // Jump to specific page
  const scrollToPage = useCallback((pageNum: number) => {
    const container = containerRef.current;
    if (!container) return;

    // Immediately mark target page and adjacent pages as visible to eliminate blank flash
    setVisiblePages((prev) => {
      const next = new Set(prev);
      next.add(pageNum);
      if (pageNum > 1) next.add(pageNum - 1);
      if (pageNum < numPages) next.add(pageNum + 1);
      return next;
    });

    const targetEl = container.querySelector(`[data-page-number="${pageNum}"]`);
    if (targetEl) {
      isUserScrollingRef.current = true;
      setCurrentPage(pageNum);
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = setTimeout(() => {
        isUserScrollingRef.current = false;
      }, 800);
    }
  }, [numPages]);

  // Listen to external jump-to-page events (e.g. from TOC / outline clicks)
  useEffect(() => {
    const handleJumpToPage = (e: Event) => {
      const customEvent = e as CustomEvent<{ pageNumber: number }>;
      if (customEvent.detail && customEvent.detail.pageNumber) {
        scrollToPage(customEvent.detail.pageNumber);
      }
    };

    window.addEventListener('litsift-pdf-jump-page', handleJumpToPage);
    return () => {
      window.removeEventListener('litsift-pdf-jump-page', handleJumpToPage);
    };
  }, [scrollToPage]);

  // Listen to provenance evidence navigation and pulse highlight in PDF
  useEffect(() => {
    const handleProvenanceNavigate = async (e: Event) => {
      const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
      const { anchor, targetFormat } = customEvent.detail || {};
      if (!anchor) return;
      if (targetFormat === 'markdown') return; // Targeted specifically for Markdown

      const quoteText =
        typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || anchor.cellValue || '';

      let targetPage = anchor.pageNumber;

      // Tier 2/3 Search across PDF pages if pageNumber was omitted
      if (!targetPage && pdfDocRef.current && quoteText.trim()) {
        const tokens = tokenize(quoteText);
        const normTarget = normalizeText(quoteText).toLowerCase();

        for (let p = 1; p <= numPages; p++) {
          try {
            const page = await pdfDocRef.current.getPage(p);
            const content = await page.getTextContent();
            const pageStr = content.items.map((item: any) => item.str || '').join(' ');
            const normPage = normalizeText(pageStr).toLowerCase();

            if (normPage.includes(normTarget)) {
              targetPage = p;
              break;
            }
            if (tokens.length >= 3 && tokenOverlap(tokens, tokenize(pageStr)) >= 0.55) {
              targetPage = p;
              break;
            }
          } catch {
            // Ignore page inspection error
          }
        }
      }

      if (!targetPage) return;

      // Scroll to target page
      scrollToPage(targetPage);

      // Attempt to highlight spans on the target page
      const tryHighlightSpans = (attempt = 0) => {
        const container = containerRef.current;
        if (!container) return;

        const pageEl = container.querySelector(`[data-page-number="${targetPage}"]`);
        const textLayerDiv = pageEl?.querySelector('.textLayer') as HTMLElement | null;
        const spans = textLayerDiv ? Array.from(textLayerDiv.querySelectorAll('span')) : [];

        if (spans.length > 0) {
          // Clear old highlights in the PDF container
          container.querySelectorAll('.litsift-provenance-flash-box').forEach((el) => {
            el.classList.remove('litsift-provenance-flash-box');
          });
          container.querySelectorAll('.litsift-provenance-sentence-underline').forEach((el) => {
            el.classList.remove('litsift-provenance-sentence-underline');
          });
          container.querySelectorAll('.litsift-provenance-para-box').forEach((el) => {
            el.classList.remove('litsift-provenance-para-box');
          });
          container.querySelectorAll('.litsift-provenance-pulse').forEach((el) => {
            el.classList.remove('litsift-provenance-pulse');
          });

          // TIER 1: Exact keyword match -> Double flash glowing box on span
          const keyword = (anchor.cellValue || '').trim();
          let kwSpans: HTMLElement[] = [];
          if (keyword) {
            const cleanKw = normalizeText(keyword).toLowerCase();
            kwSpans = spans.filter((s) => {
              const txt = normalizeText(s.textContent || '').toLowerCase();
              return txt.includes(cleanKw) || (cleanKw.length > 2 && cleanKw.includes(txt));
            });
          }

          if (kwSpans.length > 0) {
            kwSpans.forEach((s) => s.classList.add('litsift-provenance-flash-box'));
            kwSpans[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }

          // TIER 2: Underline sentence spans (persistent until next cell)
          const targetTokens = tokenize(quoteText).filter((t) => t.length > 2);
          const cleanQuote = normalizeText(quoteText).toLowerCase();
          let sentenceSpans: HTMLElement[] = [];

          // 1. Try finding contiguous spans where quote appears
          let runningText = '';
          const spanMappings: { span: HTMLElement; start: number; end: number }[] = [];
          for (const span of spans) {
            const st = (span.textContent || '').trim();
            if (st) {
              const start = runningText.length;
              runningText += (runningText ? ' ' : '') + st;
              spanMappings.push({ span, start, end: runningText.length });
            }
          }

          const normRunning = normalizeText(runningText).toLowerCase();
          const matchIdx = normRunning.indexOf(cleanQuote);
          if (matchIdx !== -1) {
            const matchEnd = matchIdx + cleanQuote.length;
            sentenceSpans = spanMappings
              .filter((m) => m.end >= matchIdx && m.start <= matchEnd)
              .map((m) => m.span);
          }

          // 2. Fallback: find cluster of spans with the highest density of quote tokens
          if (sentenceSpans.length === 0 && targetTokens.length >= 3) {
            let bestWindow: HTMLElement[] = [];
            let bestTokenMatches = 0;

            for (let i = 0; i < spans.length; i++) {
              const windowSpans: HTMLElement[] = [];
              let combinedWindowText = '';
              for (let j = i; j < Math.min(i + 6, spans.length); j++) {
                windowSpans.push(spans[j]);
                combinedWindowText += ' ' + (spans[j].textContent || '');
                const windowTokens = tokenize(combinedWindowText);
                const matched = targetTokens.filter((t) => windowTokens.includes(t)).length;
                if (matched > bestTokenMatches && matched >= Math.min(3, targetTokens.length)) {
                  bestTokenMatches = matched;
                  bestWindow = [...windowSpans];
                }
              }
            }

            if (bestTokenMatches >= 3 && bestWindow.length > 0) {
              sentenceSpans = bestWindow;
            }
          }

          if (sentenceSpans.length > 0) {
            sentenceSpans.forEach((span) => span.classList.add('litsift-provenance-sentence-underline'));
            sentenceSpans[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
          }

          // TIER 3: If both fail, box the text layer container (persistent until next cell)
          if (textLayerDiv) {
            textLayerDiv.classList.add('litsift-provenance-para-box');
            textLayerDiv.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        } else if (attempt < 15) {
          setTimeout(() => tryHighlightSpans(attempt + 1), 250);
        }
      };

      tryHighlightSpans();
    };

    window.addEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
    return () => window.removeEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
  }, [numPages, scrollToPage]);

  const defaultDimensions = {
    width: Math.round(unscaledDimensions.width * scale),
    height: Math.round(unscaledDimensions.height * scale),
  };

  const handleToggleFit = useCallback(() => {
    if (fitMode === 'width') {
      applyFitPage();
    } else {
      applyFitWidth();
    }
  }, [fitMode, applyFitPage, applyFitWidth]);

  // Listen to external native viewer and window actions from tab bar ... menu
  useEffect(() => {
    const handleToggleNative = () => {
      setUseNativeViewer((prev) => !prev);
    };

    const handleOpenWindow = () => {
      if (blobUrl) {
        window.open(blobUrl, '_blank');
      }
    };

    window.addEventListener('litsift-toggle-native-pdf', handleToggleNative);
    window.addEventListener('litsift-open-pdf-window', handleOpenWindow);
    return () => {
      window.removeEventListener('litsift-toggle-native-pdf', handleToggleNative);
      window.removeEventListener('litsift-open-pdf-window', handleOpenWindow);
    };
  }, [blobUrl]);

  return (
    <div className="relative flex flex-col h-full w-full bg-[#1f1f1f] text-[#cccccc] font-sans overflow-hidden select-text">
      {/* Main Continuous PDF Scroll Area - starting right at the top */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-auto p-6 flex flex-col items-center"
      >
        {loading ? (
          <div className="flex items-center space-x-2 text-sm text-[#8b949e] my-auto select-none">
            <Loader2 className="w-5 h-5 animate-spin text-[#58a6ff]" />
            <span>Loading PDF document...</span>
          </div>
        ) : error && !useNativeViewer ? (
          <div className="text-center p-6 space-y-3 my-auto select-none">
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
        ) : pdfDocRef.current && numPages > 0 ? (
          <div className="flex flex-col items-center w-full pb-16">
            {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => (
              <PdfPageItem
                key={pageNum}
                pageNumber={pageNum}
                pdfDoc={pdfDocRef.current!}
                scale={scale}
                isVisible={visiblePages.has(pageNum)}
                defaultDimensions={defaultDimensions}
              />
            ))}
          </div>
        ) : null}
      </div>

      {/* Floating Reader Control Bar */}
      {!loading && !error && !useNativeViewer && (
        <PdfFloatingControls
          currentPage={currentPage}
          numPages={numPages}
          scale={scale}
          fitMode={fitMode}
          onPageChange={scrollToPage}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onResetZoom={handleResetZoom}
          onToggleFit={handleToggleFit}
        />
      )}
    </div>
  );
};

export default PdfReaderView;
