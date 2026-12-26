import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { BookOpen, Mail, Check, RefreshCw } from 'lucide-react';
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

      for (const el of headingElements) {
        observer?.observe(el);
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, []);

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
  }, [recomputeHighlightBoxes]);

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
      className="relative h-full overflow-y-auto bg-[var(--vs-bg-editor)] text-[var(--vs-fg-primary)] font-sans"
    >
      <div
        className={`${
          prefs.columnWidth === 'wide' ? 'max-w-5xl' : 'max-w-3xl'
        } mx-auto px-8 py-5 space-y-5 transition-all duration-150`}
      >
        {/* Streamlined Restrained Academic Header */}
        <header className="space-y-2 pb-4 border-b border-[var(--vs-border-subtle)]">
          {metadata.title && (
            <h1 className="text-xl md:text-2xl font-bold text-[var(--vs-fg-active)] tracking-tight leading-snug">
              {metadata.title}
            </h1>
          )}

          {metadata.authors && metadata.authors.length > 0 && (
            <div className="flex flex-wrap items-center gap-y-1 text-xs text-[var(--vs-fg-muted)] leading-relaxed">
              {metadata.authors.map((author, idx) => {
                const corresp = isCorresponding(author);
                const email = corresp ? getAuthorEmail(author) : undefined;
                const isCopied = copiedAuthor === author;

                return (
                  <React.Fragment key={author}>
                    {idx > 0 && (
                      <span className="mx-1.5 text-[var(--vs-fg-muted)] select-none">
                        •
                      </span>
                    )}
                    {corresp ? (
                      <span className="text-[var(--vs-fg-info)] font-medium inline-flex items-center">
                        <span>{author}</span>
                        <button
                          type="button"
                          onClick={(e) => handleEmailAction(e, author, email)}
                          className={`inline-flex items-center ml-1 px-1 py-0.5 rounded transition-all cursor-pointer ${
                            isCopied
                              ? 'text-emerald-400 bg-emerald-500/15'
                              : 'text-[var(--vs-fg-info)] hover:text-[var(--vs-fg-info)] hover:bg-[var(--vs-bg-surface)]/10'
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
                            <Mail className="w-2.5 h-2.5 text-[var(--vs-fg-info)]" />
                          )}
                        </button>
                      </span>
                    ) : (
                      <span className="text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-colors">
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
              <span className="font-medium text-[var(--vs-fg-primary)] italic mr-1">
                {metadata.journal} {metadata.year ? `(${metadata.year})` : ''}
              </span>
            )}

            {metadata.isOpenAccess && (
              <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded bg-[var(--vs-fg-info)]/20 text-[var(--vs-fg-info)] border border-[var(--vs-fg-info)]/40 text-[9px] font-semibold tracking-wider font-mono">
                <BookOpen className="w-2.5 h-2.5" />
                <span>OPEN ACCESS</span>
              </span>
            )}

            {onRefetch && (
              <button
                type="button"
                onClick={handleRefetchClick}
                disabled={isRefetching}
                className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[var(--vs-bg-menu)] hover:bg-[var(--vs-bg-hover)] border border-[var(--vs-border-separator)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] text-[10px] font-mono transition-colors cursor-pointer disabled:opacity-50"
                title="Re-fetch and synchronize article from Open Access repositories"
              >
                <RefreshCw
                  className={`w-2.5 h-2.5 ${isRefetching ? 'animate-spin text-[var(--vs-fg-info)]' : ''}`}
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
        </header>

        {/* Pure Distraction-Free Reading Canvas */}
        <div
          ref={contentRef}
          className="relative leading-[1.75] text-[var(--vs-fg-primary)] text-base"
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
