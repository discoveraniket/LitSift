import React, { useState, useEffect, useRef } from 'react';
import { BookOpen, Mail, Check, RefreshCw, Cpu, Loader2, AlertCircle, Sparkles } from 'lucide-react';
import { checkHelperStatus, launchHelper } from '../../services/pdfHelperClient';
import { ParsedMarkdownFile } from '../../utils/paperReaderUtils';
import { MarkdownAndLatexRenderer } from '../../utils/markdownRenderer';
import { 
  getStoredReaderPreferences, 
  SETTINGS_CHANGE_EVENT, 
  ReaderPreferences 
} from '../settings/SettingsPage';
import {
  PROVENANCE_NAVIGATE_EVENT,
  ProvenanceNavigateEventDetail,
} from '../../services/provenanceService';

/**
 * Creates a Range from character offsets in the article's text content.
 * Uses TreeWalker to map character positions to DOM text nodes.
 */
function createRangeFromOffsets(article: HTMLElement, startChar: number, endChar: number): Range | null {
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  const offsets: { node: Text; start: number; end: number }[] = [];
  let fullText = '';

  let curr = walker.nextNode() as Text | null;
  while (curr) {
    const val = curr.nodeValue || '';
    const start = fullText.length;
    fullText += val;
    offsets.push({ node: curr, start, end: fullText.length });
    curr = walker.nextNode() as Text | null;
  }

  if (!fullText) return null;

  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const { node, start, end } of offsets) {
    if (!startNode && startChar >= start && startChar < end) {
      startNode = node;
      startOffset = Math.max(0, Math.min(startChar - start, node.nodeValue?.length || 0));
    }
    if (endChar > start && endChar <= end) {
      endNode = node;
      endOffset = Math.max(0, Math.min(endChar - start, node.nodeValue?.length || 0));
      break;
    }
  }

  if (startNode && endNode) {
    try {
      const range = document.createRange();
      range.setStart(startNode, startOffset);
      range.setEnd(endNode, endOffset);
      return range;
    } catch {
      return null;
    }
  }
  return null;
}

function normalizeForQuoteSearch(text: string): { text: string; starts: number[]; ends: number[] } {
  // Pre-strip leading/trailing punctuation & quotes for robust matching
  const trimmed = text
    .replace(/^[\s"'.,;:!?()[\]{}]+/, '')
    .replace(/[\s"'.,;:!?()[\]{}]+$/, '');

  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let sourceOffset = 0;

  for (const character of trimmed) {
    const sourceStart = sourceOffset;
    sourceOffset += character.length;
    const folded = character.normalize('NFKD').toLocaleLowerCase();

    for (const unit of folded) {
      if (/\s/.test(unit)) {
        if (normalized.length > 0 && normalized.endsWith(' ')) {
          ends[ends.length - 1] = sourceOffset;
        } else if (normalized.length > 0) {
          normalized += ' ';
          starts.push(sourceStart);
          ends.push(sourceOffset);
        }
        continue;
      }

      normalized += unit;
      for (let i = 0; i < unit.length; i++) {
        starts.push(sourceStart);
        ends.push(sourceOffset);
      }
    }
  }

  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    starts.pop();
    ends.pop();
  }

  return { text: normalized, starts, ends };
}

function findQuoteOffsets(documentText: string, quote: string): { start: number; end: number } | null {
  const normalizedDocument = normalizeForQuoteSearch(documentText);
  const normalizedQuote = normalizeForQuoteSearch(quote).text;
  if (!normalizedQuote) return null;

  const matchIndex = normalizedDocument.text.indexOf(normalizedQuote);
  if (matchIndex < 0) return null;

  const lastIndex = matchIndex + normalizedQuote.length - 1;
  return {
    start: normalizedDocument.starts[matchIndex],
    end: normalizedDocument.ends[lastIndex],
  };
}

interface MarkdownReaderViewProps {
  parsed: ParsedMarkdownFile;
  onRefetch?: () => Promise<boolean>;
  onTryPdfExtraction?: () => void;
  isExtractingPdfText?: boolean;
  pdfExtractionError?: string | null;
}

export const MarkdownReaderView: React.FC<MarkdownReaderViewProps> = ({
  parsed,
  onRefetch,
  onTryPdfExtraction,
  isExtractingPdfText = false,
  pdfExtractionError,
}) => {
  const { metadata, bodyMarkdown } = parsed;
  const [copiedAuthor, setCopiedAuthor] = useState<string | null>(null);
  const [isRefetching, setIsRefetching] = useState<boolean>(false);
  const [refetchResult, setRefetchResult] = useState<'success' | 'failed' | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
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
  const [prefs, setPrefs] = useState<ReaderPreferences>(getStoredReaderPreferences);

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
            visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
            const activeSlug = visible[0].target.getAttribute('data-section-slug');
            if (activeSlug) {
              window.dispatchEvent(
                new CustomEvent('litsift-active-section', {
                  detail: { sectionId: activeSlug },
                })
              );
            }
          }
        },
        {
          root: article,
          rootMargin: '0px 0px -65% 0px',
          threshold: [0, 0.5, 1.0],
        }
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

      const target = article.querySelector(`[data-section-slug="${sectionId}"]`);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };

    window.addEventListener('litsift-scroll-to-section', handleScrollTo);
    return () => window.removeEventListener('litsift-scroll-to-section', handleScrollTo);
  }, []);

  // Experimental Markdown navigation: find and highlight only the verbatim quote.
  useEffect(() => {
    let cellHighlightTimeout: ReturnType<typeof setTimeout> | null = null;
    const handleProvenanceNavigate = (e: Event) => {
          const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
          const { anchor, targetFormat } = customEvent.detail || {};
          if (!anchor) return;
          if (targetFormat === 'pdf') return; // Targeted specifically for PDF

      const article = articleRef.current;
      if (!article) return;

      // Clean up previous highlights
      if (typeof window !== 'undefined' && 'Highlight' in window && 'highlights' in CSS) {
        (CSS as any).highlights.delete('provenance-quote');
        (CSS as any).highlights.delete('provenance-cell');
      }
      if (cellHighlightTimeout) clearTimeout(cellHighlightTimeout);

      const quoteText =
        typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || '';

      if (!quoteText.trim()) {
        console.warn('[Provenance] Empty quote; Markdown navigation skipped');
        return;
      }

      const articleText = article.textContent || '';
      const quoteOffsets = findQuoteOffsets(articleText, quoteText);

      if (!quoteOffsets) {
        console.warn('[Provenance] Verbatim quote not found in Markdown document', {
          quotePreview: quoteText.slice(0, 100),
          docLength: articleText.length,
        });
        return;
      }

      // Create Range from character offsets
      const range = createRangeFromOffsets(article, quoteOffsets.start, quoteOffsets.end);
      if (!range) {
        console.warn('[Provenance] Could not create Range from offsets');
        return;
      }

      // Apply CSS Custom Highlight for the quote
      if (typeof window !== 'undefined' && 'Highlight' in window && 'highlights' in CSS) {
        (CSS as any).highlights.set('provenance-quote', new (window as any).Highlight(range));
      }

            // Stage 2: Pulse-highlight the cell value within the matched quote
            const cellValue = anchor.cellValue || '';
            if (cellValue) {
              const matchedQuoteText = articleText.slice(quoteOffsets.start, quoteOffsets.end);
              const cellOffsets = findQuoteOffsets(matchedQuoteText, cellValue);
              if (cellOffsets) {
                const absoluteStart = quoteOffsets.start + cellOffsets.start;
                const absoluteEnd = quoteOffsets.start + cellOffsets.end;
                const cellRange = createRangeFromOffsets(article, absoluteStart, absoluteEnd);
                if (cellRange) {
                  (CSS as any).highlights.set('provenance-cell', new (window as any).Highlight(cellRange));
                  // Pulse for 2.5s then fade out
                  cellHighlightTimeout = setTimeout(() => {
                    if (typeof window !== 'undefined' && 'highlights' in CSS) {
                      (CSS as any).highlights.delete('provenance-cell');
                    }
                  }, 2500);
                }
              }
            }

            // Scroll the matched quote into view.
            range.startContainer.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };

    window.addEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
    return () => {
      window.removeEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
      if (cellHighlightTimeout) clearTimeout(cellHighlightTimeout);
    };
  }, []);

  const isCorresponding = (authorName: string): boolean => {
    if (!metadata.correspondingAuthors || metadata.correspondingAuthors.length === 0) return false;
    const lowerA = authorName.toLowerCase();
    return metadata.correspondingAuthors.some((ca) => {
      const lowerCa = ca.toLowerCase();
      const surname = authorName.split(/\s+/)[0].toLowerCase();
      const caSurname = ca.split(/\s+/)[0].toLowerCase();
      return (
        lowerA === lowerCa ||
        lowerA.includes(lowerCa) ||
        lowerCa.includes(lowerA) ||
        (surname.length > 2 && (lowerCa.includes(surname) || lowerA.includes(caSurname)))
      );
    });
  };

  const getAuthorEmail = (authorName: string): string | undefined => {
    if (!metadata.correspondingAuthorEmails) return undefined;
    for (const [name, email] of Object.entries(metadata.correspondingAuthorEmails)) {
      const lowerN = name.toLowerCase();
      const lowerA = authorName.toLowerCase();
      if (lowerN === lowerA || lowerN.includes(lowerA) || lowerA.includes(lowerN)) {
        return email;
      }
    }
    const emails = Object.values(metadata.correspondingAuthorEmails);
    return emails.length === 1 ? emails[0] : undefined;
  };

  const handleEmailAction = (e: React.MouseEvent, author: string, email?: string) => {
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
                    {idx > 0 && <span className="mx-1.5 text-[#444444] select-none">•</span>}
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
                              <span className="text-[10px] font-medium leading-none">Copied!</span>
                            </>
                          ) : (
                            <Mail className="w-2.5 h-2.5 text-[#58a6ff]" />
                          )}
                        </button>
                      </span>
                    ) : (
                      <span className="text-[#a0a0a0] hover:text-[#cccccc] transition-colors">{author}</span>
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
                  {isExtractingPdfText ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Cpu className="w-2.5 h-2.5" />}
                  <span>{isExtractingPdfText ? 'Extracting PDF...' : 'Try PDF extraction'}</span>
                </button>

                {(isHelperOnline === false || pdfExtractionError) && (
                  <button
                    type="button"
                    onClick={handleLaunchHelperAndRetry}
                    disabled={isLaunchingHelper || isExtractingPdfText}
                    className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-[#238636] hover:bg-[#2ea043] border border-[#2ea043] text-white text-[10px] font-mono transition-colors cursor-pointer shadow-sm disabled:opacity-60"
                    title="Launch local PyMuPDF4LLM helper via 1-click"
                  >
                    {isLaunchingHelper ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Sparkles className="w-2.5 h-2.5" />}
                    <span>{isLaunchingHelper ? 'Launching helper...' : '🚀 Launch Parser (1-Click)'}</span>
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
                <RefreshCw className={`w-2.5 h-2.5 ${isRefetching ? 'animate-spin text-[#58a6ff]' : ''}`} />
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
                  <span className="font-semibold text-xs">PDF Extraction Needs Local Helper</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLaunchHelperAndRetry}
                    disabled={isLaunchingHelper || isExtractingPdfText}
                    className="px-2.5 py-1 rounded bg-[#238636] hover:bg-[#2ea043] text-white font-medium text-[11px] flex items-center space-x-1.5 transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                    title="Launch local PyMuPDF4LLM helper via 1-click"
                  >
                    {isLaunchingHelper ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                    <span>{isLaunchingHelper ? 'Launching helper...' : '🚀 Launch Parser (1-Click)'}</span>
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
                <span>1-Click launch triggers <code className="text-[#58a6ff]">litsift://start-helper</code>. LitSift will auto-connect once running.</span>
                <span>Terminal fallback: run <code className="text-[#e3b341]">scripts\start_helper.bat</code></span>
              </div>
            </div>
          )}
        </header>

        {/* Pure Distraction-Free Reading Canvas */}
        <div className="leading-[1.75] text-[#d4d4d8] text-base">
          <MarkdownAndLatexRenderer content={bodyMarkdown} className="text-base" />
        </div>
      </div>
    </article>
  );
};

export default MarkdownReaderView;
