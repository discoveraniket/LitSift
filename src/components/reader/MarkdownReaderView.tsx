import React, { useState, useEffect, useRef } from 'react';
import { BookOpen, Mail, Check, RefreshCw, Cpu } from 'lucide-react';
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
  normalizeText,
  tokenize,
  tokenJaccard,
  tokenOverlap,
} from '../../services/provenanceService';
import { slugifyHeading } from '../../utils/tocParser';

interface NodeOffset {
  node: Text;
  start: number;
  end: number;
}

function collectTextNodes(element: HTMLElement): { fullText: string; offsets: NodeOffset[] } {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const offsets: NodeOffset[] = [];
  let fullText = '';

  let curr = walker.nextNode() as Text | null;
  while (curr) {
    const val = curr.nodeValue || '';
    const start = fullText.length;
    fullText += val;
    offsets.push({ node: curr, start, end: fullText.length });
    curr = walker.nextNode() as Text | null;
  }
  return { fullText, offsets };
}

function createRangeFromOffsets(offsets: NodeOffset[], startChar: number, endChar: number): Range | null {
  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const { node, start, end } of offsets) {
    if (!startNode && startChar >= start && startChar <= end) {
      startNode = node;
      startOffset = Math.max(0, Math.min(startChar - start, node.nodeValue?.length || 0));
    }
    if (endChar >= start && endChar <= end) {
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

function findTextRangeInElement(element: HTMLElement, searchText: string): Range | null {
  if (!element || !searchText || !searchText.trim()) return null;
  const { fullText, offsets } = collectTextNodes(element);
  if (!fullText) return null;

  const target = searchText.trim();
  const lowerFull = fullText.toLowerCase();
  const lowerTarget = target.toLowerCase();

  // 1. Direct substring match
  const idx = lowerFull.indexOf(lowerTarget);
  if (idx !== -1) {
    return createRangeFromOffsets(offsets, idx, idx + target.length);
  }

  // 2. Normalized whitespace / punctuation regex match
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  try {
    const re = new RegExp(escaped, 'i');
    const m = re.exec(fullText);
    if (m) {
      return createRangeFromOffsets(offsets, m.index, m.index + m[0].length);
    }
  } catch {}

  // 3. Fallback: match tokens
  const tokens = tokenize(target);
  if (tokens.length >= 2) {
    const tokenReStr = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+[^\\s]+\\s+');
    try {
      const re = new RegExp(tokenReStr, 'i');
      const m = re.exec(fullText);
      if (m) {
        return createRangeFromOffsets(offsets, m.index, m.index + m[0].length);
      }
    } catch {}
  }

  return null;
}

function findSentenceRangeInElement(element: HTMLElement, quoteText: string): Range | null {
  if (!element) return null;
  const { fullText, offsets } = collectTextNodes(element);
  if (!fullText) return null;

  const sentenceRegex = /[^.!?\n]+(?:[.!?]+|\n|$)/g;
  let match: RegExpExecArray | null = null;
  let bestRange: Range | null = null;
  let bestScore = 0;

  const targetTokens = tokenize(quoteText);

  while ((match = sentenceRegex.exec(fullText)) !== null) {
    const sentence = match[0].trim();
    if (!sentence) continue;

    const sentTokens = tokenize(sentence);
    const jaccard = tokenJaccard(targetTokens, sentTokens);
    const overlap = tokenOverlap(targetTokens, sentTokens);
    const score = Math.max(jaccard, overlap);

    if (score > bestScore && score >= 0.25) {
      bestScore = score;
      const startIdx = match.index;
      const endIdx = match.index + match[0].length;
      bestRange = createRangeFromOffsets(offsets, startIdx, endIdx);
    }
  }

  return bestRange;
}

interface MarkdownReaderViewProps {
  parsed: ParsedMarkdownFile;
  onRefetch?: () => Promise<boolean>;
}

export const MarkdownReaderView: React.FC<MarkdownReaderViewProps> = ({ parsed, onRefetch }) => {
  const { metadata, bodyMarkdown } = parsed;
  const [copiedAuthor, setCopiedAuthor] = useState<string | null>(null);
  const [isRefetching, setIsRefetching] = useState<boolean>(false);
  const [refetchResult, setRefetchResult] = useState<'success' | 'failed' | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);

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

  // Listen to provenance evidence navigation with 3-Tier Granular Highlighting
  useEffect(() => {
    const handleProvenanceNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
      const { anchor, targetFormat } = customEvent.detail || {};
      if (!anchor) return;
      if (targetFormat === 'pdf') return; // Targeted specifically for PDF

      const article = articleRef.current;
      if (!article) return;

      // 1. Clean up previous highlights (boxes, underlines, and CSS highlights)
      article.querySelectorAll('.litsift-provenance-flash-box').forEach((el) => el.remove());
      article.querySelectorAll('.litsift-provenance-para-box').forEach((el) => el.classList.remove('litsift-provenance-para-box'));
      article.querySelectorAll('.litsift-provenance-pulse').forEach((el) => el.classList.remove('litsift-provenance-pulse'));

      if (typeof window !== 'undefined' && 'Highlight' in window && 'highlights' in CSS) {
        (CSS as any).highlights.delete('provenance-keyword');
        (CSS as any).highlights.delete('provenance-sentence');
      }

      const quoteText =
        typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || anchor.cellValue || '';

      let bestElement: HTMLElement | null = null;
      let headingEl: HTMLElement | null = null;

      // Locate heading if section is specified
      if (anchor.section) {
        const slug = slugifyHeading(anchor.section);
        headingEl = article.querySelector(`[data-section-slug="${slug}"]`);
        if (!headingEl) {
          const headings = article.querySelectorAll('h1, h2, h3, h4, h5, h6, [data-section-slug]');
          const lowerSection = anchor.section.toLowerCase();
          for (const h of headings) {
            if (h.textContent?.toLowerCase().includes(lowerSection)) {
              headingEl = h as HTMLElement;
              break;
            }
          }
        }
      }

      // Locate exact or best sentence/paragraph match in DOM
      if (quoteText.trim()) {
        const cleanQuote = normalizeText(quoteText).toLowerCase();
        const targetTokens = tokenize(quoteText);
        const candidates = article.querySelectorAll('p, li, blockquote, h1, h2, h3, h4, h5, h6, tr, td');
        let bestScore = 0;

        for (const el of candidates) {
          const text = normalizeText(el.textContent || '');
          if (!text) continue;
          const lowerText = text.toLowerCase();

          // Substring match: only match if element contains quote, or if element text is substantial enough
          if (lowerText.includes(cleanQuote) || (lowerText.length >= 25 && cleanQuote.includes(lowerText))) {
            bestElement = el as HTMLElement;
            bestScore = 1.0;
            break;
          }

          // Token overlap
          if (targetTokens.length > 0) {
            const elTokens = tokenize(text);
            const jaccard = tokenJaccard(targetTokens, elTokens);
            const overlap = tokenOverlap(targetTokens, elTokens);
            const score = Math.max(jaccard, overlap);
            if (score > bestScore && score >= 0.35) {
              bestScore = score;
              bestElement = el as HTMLElement;
            }
          }
        }
      }

      const targetEl = bestElement || headingEl;

      if (targetEl) {
        // TIER 1: Exact keyword match -> Double flash light glowing box
        const keywordToSearch = (anchor.cellValue || '').trim() ||
          (typeof anchor.quote === 'string' && anchor.quote.length < 50 ? anchor.quote.trim() :
          (typeof anchor.quote === 'object' && anchor.quote?.exact && anchor.quote.exact.length < 50 ? anchor.quote.exact.trim() : ''));

        let kwRange: Range | null = null;
        if (keywordToSearch) {
          kwRange = findTextRangeInElement(targetEl, keywordToSearch);
        }

        if (kwRange) {
          // Scroll keyword into view
          kwRange.startContainer.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });

          // Register in CSS Custom Highlight API
          if (typeof window !== 'undefined' && 'Highlight' in window && 'highlights' in CSS) {
            (CSS as any).highlights.set('provenance-keyword', new (window as any).Highlight(kwRange));
          }

          // Render Double Flash Glowing Box overlays after smooth scroll settles
          setTimeout(() => {
            if (!articleRef.current) return;
            const articleEl = articleRef.current;
            const containerRect = articleEl.getBoundingClientRect();
            const rects = kwRange?.getClientRects();
            if (!rects || rects.length === 0) return;
            for (let i = 0; i < rects.length; i++) {
              const r = rects[i];
              if (r.width === 0 || r.height === 0) continue;
              const box = document.createElement('div');
              box.className = 'litsift-provenance-flash-box';
              box.style.left = `${r.left - containerRect.left + articleEl.scrollLeft - 3}px`;
              box.style.top = `${r.top - containerRect.top + articleEl.scrollTop - 2}px`;
              box.style.width = `${r.width + 6}px`;
              box.style.height = `${r.height + 4}px`;
              articleEl.appendChild(box);
            }
          }, 350);
          return;
        }

        // TIER 2: If keyword not possible, underline the sentence (persistent until next cell)
        const sentenceToSearch = typeof anchor.quote === 'string'
          ? anchor.quote
          : anchor.quote?.exact || anchor.cellValue || '';

        const sentenceRange = findSentenceRangeInElement(targetEl, sentenceToSearch);
        if (sentenceRange) {
          sentenceRange.startContainer.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'center' });

          if (typeof window !== 'undefined' && 'Highlight' in window && 'highlights' in CSS) {
            (CSS as any).highlights.set('provenance-sentence', new (window as any).Highlight(sentenceRange));
          } else {
            // Fallback for non-supporting browsers
            try {
              const mark = document.createElement('mark');
              mark.className = 'litsift-provenance-sentence-underline';
              sentenceRange.surroundContents(mark);
            } catch {}
          }
          return;
        }

        // TIER 3: If both fail, box the paragraph (persistent until next cell)
        targetEl.classList.add('litsift-provenance-para-box');
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    window.addEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
    return () => window.removeEventListener(PROVENANCE_NAVIGATE_EVENT, handleProvenanceNavigate);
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
