import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import {
  BookOpen,
  Mail,
  Check,
  RefreshCw,
  Cpu,
  Loader2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';
import {
  checkHelperStatus,
  launchHelper,
} from '../../services/pdfHelperClient';
import type { ParsedMarkdownFile } from '../../utils/paperReaderUtils';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import {
  getStoredReaderPreferences,
  SETTINGS_CHANGE_EVENT,
  type ReaderPreferences,
} from '../settings/SettingsPage';
import {
  PROVENANCE_NAVIGATE_EVENT,
  type ProvenanceAnchor,
  type ProvenanceNavigateEventDetail,
  provenanceService,
} from '../../services/provenanceService';
import {
  computeProvenanceHighlightBoxes,
  type HighlightBox,
} from '../../utils/quoteMatchUtils';
import { ProvenanceHighlightOverlay } from './ProvenanceHighlightOverlay';

interface MarkdownReaderViewProps {
  parsed: ParsedMarkdownFile;
  onRefetch?: () => Promise<boolean>;
  onTryPdfExtraction?: () => void;
  isExtractingPdfText?: boolean;
  pdfExtractionError?: string | null;
  resolveImageUrl?: (src: string) => string | undefined;
}

function normalizeHeadingText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes a duplicate leading Markdown title heading when it matches the UI header title,
 * scanning past front-matter banners (e.g. "ORIGINAL ARTICLE") before the first "##" section.
 */
function deduplicateLeadingTitleHeading(
  markdown: string,
  headerTitle?: string,
): string {
  if (!markdown || !headerTitle) return markdown;
  const normalizedHeader = normalizeHeadingText(headerTitle);
  if (!normalizedHeader) return markdown;

  const lines = markdown.split(/\r?\n/);
  const scanLimit = Math.min(lines.length, 15);
  for (let i = 0; i < scanLimit; i++) {
    const line = lines[i].trim();
    if (/^##\s+/.test(line)) break;
    const match = line.match(/^#\s+(.+)$/);
    if (match && normalizeHeadingText(match[1]) === normalizedHeader) {
      const nextIsBlank = i + 1 < lines.length && lines[i + 1].trim() === '';
      lines.splice(i, nextIsBlank ? 2 : 1);
      return lines.join('\n');
    }
  }
  return markdown;
}

export const MarkdownReaderView: React.FC<MarkdownReaderViewProps> = ({
  parsed,
  onRefetch,
  onTryPdfExtraction,
  isExtractingPdfText = false,
  pdfExtractionError,
  resolveImageUrl,
}) => {
  const { metadata, bodyMarkdown } = parsed;
  const displayMarkdown = useMemo(
    () => deduplicateLeadingTitleHeading(bodyMarkdown, metadata.title),
    [bodyMarkdown, metadata.title],
  );
  const [copiedAuthor, setCopiedAuthor] = useState<string | null>(null);
  const [isRefetching, setIsRefetching] = useState<boolean>(false);
  const [refetchResult, setRefetchResult] = useState<
    'success' | 'failed' | null
  >(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const firstHighlightElRef = useRef<HTMLDivElement | null>(null);
  const highlightNonceRef = useRef<number>(0);
  const activeFlashIdRef = useRef<number | null>(null);
  const lastScrolledIdRef = useRef<number | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeHighlight, setActiveHighlight] = useState<{
    id: number;
    quote: string;
    keyword?: string;
    section?: string;
  } | null>(null);
  const [overlayState, setOverlayState] = useState<{
    highlightId: number | null;
    underlineRects: HighlightBox[];
    keywordRects: HighlightBox[];
  }>({ highlightId: null, underlineRects: [], keywordRects: [] });
  const [showKeywordFlash, setShowKeywordFlash] = useState<boolean>(false);
  const [isHelperOnline, setIsHelperOnline] = useState<boolean | null>(null);
  const [isLaunchingHelper, setIsLaunchingHelper] = useState<boolean>(false);

  // Probe local helper availability when article is abstract-only
  useEffect(() => {
    if (!metadata.isAbstractOnly) return;
    let isCancelled = false;
    checkHelperStatus(800)
      .then((online) => {
        if (!isCancelled) setIsHelperOnline(online);
      })
      .catch(() => {
        if (!isCancelled) setIsHelperOnline(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [metadata.isAbstractOnly]);

  const handleLaunchHelperAndRetry = () => {
    setIsLaunchingHelper(true);
    launchHelper();

    let attempts = 0;
    const maxAttempts = 8;
    const interval = setInterval(async () => {
      attempts++;
      const ready = await checkHelperStatus(800);
      if (ready) {
        clearInterval(interval);
        setIsLaunchingHelper(false);
        setIsHelperOnline(true);
        onTryPdfExtraction?.();
      } else if (attempts >= maxAttempts) {
        clearInterval(interval);
        setIsLaunchingHelper(false);
        setIsHelperOnline(false);
      }
    }, 1500);
  };

  // Read preferences from localStorage and listen to live changes from SettingsPage
  const [prefs, setPrefs] = useState<ReaderPreferences>(
    getStoredReaderPreferences,
  );

  useEffect(() => {
    const handleSettingsChange = (e: Event) => {
      const customEvent = e as CustomEvent<ReaderPreferences>;
      if (customEvent.detail) {
        setPrefs(customEvent.detail);
      } else {
        setPrefs(getStoredReaderPreferences());
      }
    };

    window.addEventListener(SETTINGS_CHANGE_EVENT, handleSettingsChange);
    return () => {
      window.removeEventListener(SETTINGS_CHANGE_EVENT, handleSettingsChange);
    };
  }, []);

  // Scroll spy: observe headings and broadcast currently visible section
  useEffect(() => {
    const article = articleRef.current;
    if (!article) return;

    let observer: IntersectionObserver | null = null;
    const timer = setTimeout(() => {
      const headingElements = article.querySelectorAll('[data-section-slug]');
      if (headingElements.length === 0) return;

      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries.filter((e) => e.isIntersecting);
          if (visible.length > 0) {
            visible.sort(
              (a, b) => a.boundingClientRect.top - b.boundingClientRect.top,
            );
            const activeSlug =
              visible[0].target.getAttribute('data-section-slug');
            if (activeSlug) {
              window.dispatchEvent(
                new CustomEvent('litsift-active-section', {
                  detail: { sectionId: activeSlug },
                }),
              );
            }
          }
        },
        {
          root: article,
          rootMargin: '0px 0px -65% 0px',
          threshold: [0, 0.5, 1.0],
        },
      );

      headingElements.forEach((el) => observer?.observe(el));
    }, 100);

    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [bodyMarkdown]);

  // Listen to navigation requests from Table of Contents
  useEffect(() => {
    const handleScrollTo = (e: Event) => {
      const customEvent = e as CustomEvent<{ sectionId: string }>;
      const sectionId = customEvent.detail?.sectionId;
      if (!sectionId) return;

      const article = articleRef.current;
      if (!article) return;

      const target = article.querySelector(
        `[data-section-slug="${sectionId}"]`,
      );
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    window.addEventListener('litsift-scroll-to-section', handleScrollTo);
    return () =>
      window.removeEventListener('litsift-scroll-to-section', handleScrollTo);
  }, []);

  const navigateToAnchor = useCallback(
    (anchor: ProvenanceAnchor, targetFormat?: 'markdown' | 'pdf' | 'auto') => {
      if (!anchor) return;
      if (targetFormat === 'pdf') return;

      const quoteText =
        typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || '';
      const keywordText = (anchor.cellValue || '').trim();

      if (!quoteText.trim() && !keywordText) {
        console.warn(
          '[Provenance] Empty quote and keyword; Markdown navigation skipped',
        );
        return;
      }

      provenanceService.clearPendingNavigation();
      highlightNonceRef.current += 1;
      lastScrolledIdRef.current = null;
      setActiveHighlight({
        id: highlightNonceRef.current,
        quote: quoteText,
        keyword: keywordText || undefined,
        section: anchor.section || undefined,
      });
    },
    [],
  );

  // Listen to provenance navigation events
  useEffect(() => {
    const handleProvenanceNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
      const { anchor, targetFormat } = customEvent.detail || {};
      if (!anchor) return;
      navigateToAnchor(anchor, targetFormat);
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

  // Consume pending navigation if tab just opened or switched from PDF
  useEffect(() => {
    if (!bodyMarkdown) return;
    const pending = provenanceService.peekPendingNavigation();
    if (pending) {
      navigateToAnchor(pending.anchor, pending.targetFormat);
    }
  }, [bodyMarkdown, navigateToAnchor]);

  // Clear highlight on Escape (matching PdfReaderView)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveHighlight(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Compute and maintain unified geometry overlays
  const recomputeHighlightBoxes = useCallback(() => {
    if (!activeHighlight || !contentRef.current) {
      setOverlayState({
        highlightId: null,
        underlineRects: [],
        keywordRects: [],
      });
      if (!activeHighlight) {
        setShowKeywordFlash(false);
        activeFlashIdRef.current = null;
        if (flashTimerRef.current) {
          clearTimeout(flashTimerRef.current);
          flashTimerRef.current = null;
        }
      }
      return;
    }

    const containerRect = contentRef.current.getBoundingClientRect();
    const { underlineRects: nextUnderlines, keywordRects: nextKeywords } =
      computeProvenanceHighlightBoxes(
        contentRef.current,
        containerRect,
        activeHighlight.quote,
        activeHighlight.keyword,
        {
          insertSpanBoundaries: false,
          preferredSection: activeHighlight.section,
        },
      );

    setOverlayState({
      highlightId: activeHighlight.id,
      underlineRects: nextUnderlines,
      keywordRects: nextKeywords,
    });

    if (
      nextKeywords.length > 0 &&
      activeFlashIdRef.current !== activeHighlight.id
    ) {
      activeFlashIdRef.current = activeHighlight.id;
      setShowKeywordFlash(true);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setShowKeywordFlash(false);
        flashTimerRef.current = null;
      }, 3100);
    } else if (nextKeywords.length === 0) {
      setShowKeywordFlash(false);
    }
  }, [activeHighlight]);

  useEffect(() => {
    recomputeHighlightBoxes();
  }, [recomputeHighlightBoxes, bodyMarkdown, prefs.columnWidth]);

  // Re-align overlay rects on container resize without re-triggering flash animation
  useEffect(() => {
    const el = contentRef.current;
    if (!el || !activeHighlight) return;
    const observer = new ResizeObserver(() => {
      recomputeHighlightBoxes();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeHighlight, recomputeHighlightBoxes]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, []);

  // Smoothly center the matched line once overlay renders for the current highlightId
  useEffect(() => {
    if (!activeHighlight || overlayState.highlightId !== activeHighlight.id)
      return;
    if (
      overlayState.underlineRects.length === 0 &&
      overlayState.keywordRects.length === 0
    )
      return;
    if (lastScrolledIdRef.current === activeHighlight.id) return;

    const rafId = requestAnimationFrame(() => {
      if (firstHighlightElRef.current) {
        lastScrolledIdRef.current = activeHighlight.id;
        firstHighlightElRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeHighlight, overlayState]);

  const isCorresponding = (authorName: string): boolean => {
    if (
      !metadata.correspondingAuthors ||
      metadata.correspondingAuthors.length === 0
    )
      return false;
    const lowerA = authorName.toLowerCase();
    return metadata.correspondingAuthors.some((ca) => {
      const lowerCa = ca.toLowerCase();
      const surname = authorName.split(/\s+/)[0].toLowerCase();
      const caSurname = ca.split(/\s+/)[0].toLowerCase();
      return (
        lowerA === lowerCa ||
        lowerA.includes(lowerCa) ||
        lowerCa.includes(lowerA) ||
        (surname.length > 2 &&
          (lowerCa.includes(surname) || lowerA.includes(caSurname)))
      );
    });
  };

  const getAuthorEmail = (authorName: string): string | undefined => {
    if (!metadata.correspondingAuthorEmails) return undefined;
    for (const [name, email] of Object.entries(
      metadata.correspondingAuthorEmails,
    )) {
      const lowerN = name.toLowerCase();
      const lowerA = authorName.toLowerCase();
      if (
        lowerN === lowerA ||
        lowerN.includes(lowerA) ||
        lowerA.includes(lowerN)
      ) {
        return email;
      }
    }
    const emails = Object.values(metadata.correspondingAuthorEmails);
    return emails.length === 1 ? emails[0] : undefined;
  };

  const handleEmailAction = (
    e: React.MouseEvent,
    author: string,
    email?: string,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!email) return;

    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(email).catch(() => {});
    }

    setCopiedAuthor(author);
    setTimeout(() => {
      setCopiedAuthor((prev) => (prev === author ? null : prev));
    }, 2500);

    window.location.href = `mailto:${email}`;
  };

  const handleRefetchClick = async () => {
    if (!onRefetch || isRefetching) return;
    setIsRefetching(true);
    setRefetchResult(null);

    const success = await onRefetch();
    setIsRefetching(false);
    setRefetchResult(success ? 'success' : 'failed');

    setTimeout(() => {
      setRefetchResult(null);
    }, 3000);
  };

  return (
    <article
      ref={articleRef}
      className="relative h-full overflow-y-auto bg-[#1f1f1f] text-[#cccccc] font-sans"
    >
      <div
        className={`${
          prefs.columnWidth === 'wide' ? 'max-w-5xl' : 'max-w-3xl'
        } mx-auto px-8 py-5 space-y-5 transition-all duration-150`}
      >
        {/* Streamlined Restrained Academic Header */}
        <header className="space-y-2 pb-4 border-b border-[#2d2d2d]">
          {metadata.title && (
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight leading-snug">
              {metadata.title}
            </h1>
          )}

          {metadata.authors && metadata.authors.length > 0 && (
            <div className="flex flex-wrap items-center gap-y-1 text-xs text-[#8b949e] leading-relaxed">
              {metadata.authors.map((author, idx) => {
                const corresp = isCorresponding(author);
                const email = corresp ? getAuthorEmail(author) : undefined;
                const isCopied = copiedAuthor === author;

                return (
                  <React.Fragment key={idx}>
                    {idx > 0 && (
                      <span className="mx-1.5 text-[#444444] select-none">
                        •
                      </span>
                    )}
                    {corresp ? (
                      <span className="text-[#58a6ff] font-medium inline-flex items-center">
                        <span>{author}</span>
                        <button
                          type="button"
                          onClick={(e) => handleEmailAction(e, author, email)}
                          className={`inline-flex items-center ml-1 px-1 py-0.5 rounded transition-all cursor-pointer ${
                            isCopied
                              ? 'text-emerald-400 bg-emerald-500/15'
                              : 'text-[#58a6ff] hover:text-[#79c0ff] hover:bg-[#58a6ff]/10'
                          }`}
                          title={
                            isCopied
                              ? `Copied "${email}" to clipboard!`
                              : email
                                ? `Click to email ${email} (copies to clipboard)`
                                : 'Corresponding author'
                          }
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-2.5 h-2.5 mr-1" />
                              <span className="text-[10px] font-medium leading-none">
                                Copied!
                              </span>
                            </>
                          ) : (
                            <Mail className="w-2.5 h-2.5 text-[#58a6ff]" />
                          )}
                        </button>
                      </span>
                    ) : (
                      <span className="text-[#a0a0a0] hover:text-[#cccccc] transition-colors">
                        {author}
                      </span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          {/* Minimal Badges Row: Journal/Year + OA + Re-fetch Article */}
          <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
            {metadata.journal && (
              <span className="font-medium text-[#c9d1d9] italic mr-1">
                {metadata.journal} {metadata.year ? `(${metadata.year})` : ''}
              </span>
            )}

            {metadata.isOpenAccess && (
              <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#1f6feb]/20 text-[#58a6ff] border border-[#1f6feb]/40 text-[9px] font-semibold tracking-wider font-mono">
                <BookOpen className="w-2.5 h-2.5" />
                <span>OPEN ACCESS</span>
              </span>
            )}

            {metadata.isOfflineConverted && (
              <span
                className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[#d29922]/15 text-[#e3b341] border border-[#d29922]/30 text-[9px] font-semibold tracking-wider font-mono"
                title="Converted client-side directly from PDF text layer"
              >
                <Cpu className="w-2.5 h-2.5" />
                <span>OFFLINE CONVERTED</span>
              </span>
            )}

            {metadata.isAbstractOnly && onTryPdfExtraction && (
              <div className="inline-flex items-center space-x-1.5">
                <button
                  type="button"
                  onClick={onTryPdfExtraction}
                  disabled={isExtractingPdfText || isLaunchingHelper}
                  className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#252526] hover:bg-[#2e2e30] border border-[#3c3c3c] text-[#8b949e] hover:text-[#cccccc] text-[10px] font-mono transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                  title="Try extracting the full text from the local PDF while keeping this online abstract"
                >
                  {isExtractingPdfText ? (
                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  ) : (
                    <Cpu className="w-2.5 h-2.5" />
                  )}
                  <span>
                    {isExtractingPdfText
                      ? 'Extracting PDF...'
                      : 'Try PDF extraction'}
                  </span>
                </button>

                {(isHelperOnline === false || pdfExtractionError) && (
                  <button
                    type="button"
                    onClick={handleLaunchHelperAndRetry}
                    disabled={isLaunchingHelper || isExtractingPdfText}
                    className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#238636] hover:bg-[#2ea043] border border-[#2ea043] text-white text-[10px] font-mono transition-colors cursor-pointer shadow-sm disabled:opacity-60"
                    title="Launch local PyMuPDF4LLM helper via 1-click"
                  >
                    {isLaunchingHelper ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-2.5 h-2.5" />
                    )}
                    <span>
                      {isLaunchingHelper
                        ? 'Launching helper...'
                        : '🚀 Launch Parser (1-Click)'}
                    </span>
                  </button>
                )}
              </div>
            )}

            {onRefetch && (
              <button
                type="button"
                onClick={handleRefetchClick}
                disabled={isRefetching}
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#252526] hover:bg-[#2e2e30] border border-[#3c3c3c] text-[#8b949e] hover:text-[#cccccc] text-[10px] font-mono transition-colors cursor-pointer disabled:opacity-50"
                title="Re-fetch and synchronize article from Open Access repositories"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${isRefetching ? 'animate-spin text-[#58a6ff]' : ''}`}
                />
                <span>
                  {isRefetching
                    ? 'Re-fetching...'
                    : refetchResult === 'success'
                      ? 'Updated!'
                      : refetchResult === 'failed'
                        ? 'Failed'
                        : 'Re-fetch Article'}
                </span>
              </button>
            )}
          </div>
          {pdfExtractionError && metadata.isAbstractOnly && (
            <div className="mt-2.5 p-3 rounded-md bg-[#2c2417] border border-[#d29922]/40 text-[#c9d1d9] space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center space-x-2 text-[#f0883e]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span className="font-semibold text-xs">
                    PDF Extraction Needs Local Helper
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLaunchHelperAndRetry}
                    disabled={isLaunchingHelper || isExtractingPdfText}
                    className="px-2.5 py-1 rounded bg-[#238636] hover:bg-[#2ea043] text-white font-medium text-[11px] flex items-center space-x-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                    title="Launch local PyMuPDF4LLM helper via 1-click"
                  >
                    {isLaunchingHelper ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>
                      {isLaunchingHelper
                        ? 'Launching helper...'
                        : '🚀 Launch Parser (1-Click)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onTryPdfExtraction}
                    disabled={isExtractingPdfText || isLaunchingHelper}
                    className="px-2.5 py-1 rounded bg-[#21262d] hover:bg-[#30363d] text-[#cccccc] border border-[#363b42] text-[11px] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Retry
                  </button>
                </div>
              </div>
              <p className="text-[11.5px] text-[#ff7b72] leading-relaxed">
                PDF extraction failed: {pdfExtractionError}
              </p>
              <div className="text-[10px] text-[#8b949e] border-t border-[#3c3c3c]/60 pt-1.5 flex flex-wrap items-center justify-between gap-1">
                <span>
                  1-Click launch triggers{' '}
                  <code className="text-[#58a6ff]">litsift://start-helper</code>
                  . LitSift will auto-connect once running.
                </span>
                <span>
                  Terminal fallback: run{' '}
                  <code className="text-[#e3b341]">
                    scripts\start_helper.bat
                  </code>
                </span>
              </div>
            </div>
          )}
        </header>

        {/* Pure Distraction-Free Reading Canvas */}
        <div
          ref={contentRef}
          className="relative leading-[1.75] text-[#d4d4d8] text-base"
        >
          {activeHighlight &&
            overlayState.highlightId === activeHighlight.id && (
              <ProvenanceHighlightOverlay
                highlightId={activeHighlight.id}
                underlineRects={overlayState.underlineRects}
                keywordRects={overlayState.keywordRects}
                showKeywordFlash={showKeywordFlash}
                firstElementRef={firstHighlightElRef}
                zIndexClass="z-[3]"
              />
            )}
          <div className="relative z-[2]">
            <MarkdownAndLatexRenderer
              content={displayMarkdown}
              className="text-base"
              resolveImageUrl={resolveImageUrl}
            />
          </div>
        </div>
      </div>
    </article>
  );
};

export default MarkdownReaderView;
