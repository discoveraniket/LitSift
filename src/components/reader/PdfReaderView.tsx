import type React from 'react';
import { useEffect, useRef, useState, useCallback } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { Loader2 } from 'lucide-react';
import { PdfPageItem, type PdfProvenanceHighlight } from './pdf/PdfPageItem';
import { PdfFloatingControls } from './pdf/PdfFloatingControls';
import { extractOutlineFromPdf } from '../../utils/pdfOutlineParser';
import type { TocItem } from '../../utils/tocParser';
import {
  PROVENANCE_NAVIGATE_EVENT,
  type ProvenanceAnchor,
  type ProvenanceNavigateEventDetail,
  normalizeText,
  provenanceService,
} from '../../services/provenanceService';
import { findQuoteOffsetsWithFallback } from '../../utils/quoteMatchUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

interface PdfReaderViewProps {
  pdfBlob?: Blob | null;
  pdfArrayBuffer?: ArrayBuffer | null;
  fileName?: string;
  fileBase?: string;
  onOutlineLoaded?: (outline: TocItem[]) => void;
}

export const PdfReaderView: React.FC<PdfReaderViewProps> = ({
  pdfBlob,
  pdfArrayBuffer,
  fileName = 'document.pdf',
  fileBase,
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
  const [activeHighlight, setActiveHighlight] =
    useState<PdfProvenanceHighlight | null>(null);
  const [unscaledDimensions, setUnscaledDimensions] = useState<{
    width: number;
    height: number;
  }>({
    width: 612,
    height: 792,
  });

  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const isUserScrollingRef = useRef<boolean>(false);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightNonceRef = useRef<number>(0);
  const lastFineScrolledHighlightIdRef = useRef<number | null>(null);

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
              }),
            );
          }
        } catch {
          // Outline not present
        }

        setLoading(false);
      } catch (err: unknown) {
        if (isCancelled) return;
        console.warn(
          'PDF.js document load failed, switching to native viewer:',
          err,
        );
        setError(
          'Canvas rendering encountered an issue. You can use the native viewer.',
        );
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
  }, [pdfBlob, pdfArrayBuffer, onOutlineLoaded, fileName]);

  // Fit to Width calculation
  const applyFitWidth = useCallback(() => {
    const container = containerRef.current;
    if (!container || !unscaledDimensions.width) return;
    const availableWidth = container.clientWidth - 64;
    if (availableWidth <= 0) return;
    const newScale = Math.max(
      0.5,
      Math.min(
        2.8,
        Number((availableWidth / unscaledDimensions.width).toFixed(2)),
      ),
    );
    setScale(newScale);
    setFitMode('width');
  }, [unscaledDimensions.width]);

  // Fit to Page calculation
  const applyFitPage = useCallback(() => {
    const container = containerRef.current;
    if (!container || !unscaledDimensions.height) return;
    const availableHeight = container.clientHeight - 64;
    if (availableHeight <= 0) return;
    const newScale = Math.max(
      0.5,
      Math.min(
        2.8,
        Number((availableHeight / unscaledDimensions.height).toFixed(2)),
      ),
    );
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

          for (const entry of entries) {
            const pageNum = Number(
              entry.target.getAttribute('data-page-number'),
            );
            if (!pageNum) continue;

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
          }

          return updated ? next : prev;
        });
      },
      {
        root: container,
        rootMargin: '600px 0px 600px 0px',
        threshold: [0, 0.05],
      },
    );

    const pageElements = container.querySelectorAll('[data-page-number]');
    for (const el of pageElements) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
    };
  }, [numPages, loading]);

  // Track scroll position to update current page indicator and dynamically render nearby pages
  const handleScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const containerTop = containerRect.top;
    const pageElements = Array.from(
      container.querySelectorAll('[data-page-number]'),
    );

    // Dynamic proximity fallback: ensure any page within or approaching viewport is marked visible
    const buffer = 600;
    const viewTop = containerRect.top - buffer;
    const viewBottom = containerRect.bottom + buffer;

    const nearbyPages: number[] = [];
    let activePage = 1;
    let minDistance = Number.POSITIVE_INFINITY;

    for (const el of pageElements) {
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
    }

    if (nearbyPages.length > 0) {
      setVisiblePages((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const p of nearbyPages) {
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
        }
        return changed ? next : prev;
      });
    }

    if (!isUserScrollingRef.current) {
      setCurrentPage(activePage);
      window.dispatchEvent(
        new CustomEvent('litsift-pdf-page-changed', {
          detail: { pageNumber: activePage, fileName },
        }),
      );
    }
  }, [fileName, numPages]);

  // Jump to specific page
  const scrollToPage = useCallback(
    (pageNum: number) => {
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

      const targetEl = container.querySelector(
        `[data-page-number="${pageNum}"]`,
      );
      if (targetEl) {
        isUserScrollingRef.current = true;
        setCurrentPage(pageNum);
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

        if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
        scrollTimeoutRef.current = setTimeout(() => {
          isUserScrollingRef.current = false;
        }, 800);
      }
    },
    [numPages],
  );

  // Listen to external jump-to-page events (e.g. from TOC / outline clicks)
  useEffect(() => {
    const handleJumpToPage = (e: Event) => {
      const customEvent = e as CustomEvent<{ pageNumber: number }>;
      if (customEvent.detail?.pageNumber) {
        scrollToPage(customEvent.detail.pageNumber);
      }
    };

    window.addEventListener('litsift-pdf-jump-page', handleJumpToPage);
    return () => {
      window.removeEventListener('litsift-pdf-jump-page', handleJumpToPage);
    };
  }, [scrollToPage]);

  const effectiveFileBase = (
    fileBase || fileName.replace(/\.pdf$/i, '')
  ).toLowerCase();

  const navigateToAnchor = useCallback(
    async (
      anchor: ProvenanceAnchor,
      targetFormat?: 'markdown' | 'pdf' | 'auto',
    ) => {
      if (!anchor) return;
      if (targetFormat === 'markdown') return;
      if (
        anchor.fileBase &&
        anchor.fileBase.toLowerCase() !== effectiveFileBase
      )
        return;
      if (loading || !pdfDocRef.current || numPages === 0) return;

      const quoteText =
        typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || '';
      const keywordText = (anchor.cellValue || '').trim();

      let targetPage =
        anchor.pageNumber &&
        anchor.pageNumber >= 1 &&
        anchor.pageNumber <= numPages
          ? anchor.pageNumber
          : undefined;

      // Search across PDF pages if pageNumber was omitted or out of range
      if (!targetPage && (quoteText || keywordText)) {
        const normTarget = normalizeText(
          quoteText || keywordText,
        ).toLowerCase();
        if (normTarget) {
          const pageTexts: { page: number; raw: string }[] = [];
          for (let p = 1; p <= numPages; p++) {
            try {
              const page = await pdfDocRef.current.getPage(p);
              const content = await page.getTextContent();
              const pageStr = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ');
              pageTexts.push({ page: p, raw: pageStr });
              const normPage = normalizeText(pageStr).toLowerCase();

              if (normPage.includes(normTarget)) {
                targetPage = p;
                break;
              }
            } catch {
              // Ignore page inspection error
            }
          }

          // Fallback scan (longest-prefix / suffix) if exact match missed
          if (!targetPage && quoteText) {
            for (const entry of pageTexts) {
              if (findQuoteOffsetsWithFallback(entry.raw, quoteText)) {
                targetPage = entry.page;
                break;
              }
            }
          }
        }
      }

      if (!targetPage) return;

      provenanceService.clearPendingNavigation();
      highlightNonceRef.current += 1;
      lastFineScrolledHighlightIdRef.current = null;
      setActiveHighlight({
        id: highlightNonceRef.current,
        pageNumber: targetPage,
        quote: quoteText,
        keyword: keywordText || undefined,
      });

      scrollToPage(targetPage);
    },
    [effectiveFileBase, loading, numPages, scrollToPage],
  );

  // Listen to provenance evidence navigation
  useEffect(() => {
    const handleProvenanceNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
      const { anchor, targetFormat } = customEvent.detail || {};
      if (!anchor) return;
      void navigateToAnchor(anchor, targetFormat);
    };

    window.addEventListener(
      PROVENANCE_NAVIGATE_EVENT,
      handleProvenanceNavigate,
    );
    return () =>
      window.removeEventListener(
        PROVENANCE_NAVIGATE_EVENT,
        handleProvenanceNavigate,
      );
  }, [navigateToAnchor]);

  // Consume any pending provenance navigation once PDF finishes loading
  useEffect(() => {
    if (loading || numPages === 0) return;
    const pending = provenanceService.peekPendingNavigation();
    if (pending) {
      void navigateToAnchor(pending.anchor, pending.targetFormat);
    }
  }, [loading, numPages, navigateToAnchor]);

  // Clear highlight on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveHighlight(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleHighlightPositioned = useCallback(
    (highlightId: number, targetEl: HTMLElement) => {
      if (lastFineScrolledHighlightIdRef.current === highlightId) return;
      lastFineScrolledHighlightIdRef.current = highlightId;

      isUserScrollingRef.current = true;
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

      if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
      scrollTimeoutRef.current = setTimeout(() => {
        isUserScrollingRef.current = false;
      }, 800);
    },
    [],
  );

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
      window.removeEventListener(
        'litsift-toggle-native-pdf',
        handleToggleNative,
      );
      window.removeEventListener('litsift-open-pdf-window', handleOpenWindow);
    };
  }, [blobUrl]);

  const pdfDocument = pdfDocRef.current;

  return (
    <div className="relative flex flex-col h-full w-full bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] font-sans overflow-hidden select-text">
      {/* Main Continuous PDF Scroll Area - starting right at the top */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overflow-x-auto p-6 flex flex-col items-center"
      >
        {loading ? (
          <div className="flex items-center space-x-2 text-sm text-[var(--vs-fg-muted)] my-auto select-none">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--vs-fg-info)]" />
            <span>Loading PDF document...</span>
          </div>
        ) : error && !useNativeViewer ? (
          <div className="text-center p-6 space-y-3 my-auto select-none">
            <p className="text-sm text-[var(--vs-fg-danger)]">{error}</p>
            <button
              type="button"
              onClick={() => setUseNativeViewer(true)}
              className="px-3 py-1.5 rounded bg-[var(--vs-fg-success)] text-[var(--vs-fg-on-accent)] text-xs font-medium hover:opacity-90"
            >
              Open in Native PDF Viewer
            </button>
          </div>
        ) : useNativeViewer && blobUrl ? (
          <iframe
            src={blobUrl}
            title={fileName}
            className="w-full h-full rounded border border-[var(--vs-border-subtle)]"
          />
        ) : pdfDocument && numPages > 0 ? (
          <div className="flex flex-col items-center w-full pb-16">
            {Array.from({ length: numPages }, (_, i) => i + 1).map(
              (pageNum) => (
                <PdfPageItem
                  key={pageNum}
                  pageNumber={pageNum}
                  pdfDoc={pdfDocument}
                  scale={scale}
                  isVisible={visiblePages.has(pageNum)}
                  defaultDimensions={defaultDimensions}
                  highlight={
                    activeHighlight?.pageNumber === pageNum
                      ? activeHighlight
                      : null
                  }
                  onHighlightPositioned={handleHighlightPositioned}
                />
              ),
            )}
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
