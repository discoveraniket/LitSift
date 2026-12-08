/**
 * Shared DOM quote & keyword matching utilities for Markdown and PDF TextLayer views.
 * Maps normalized text searches back to exact DOM Ranges without mutating DOM nodes.
 */

export interface DomTextSegment {
  node: Text;
  start: number;
  end: number;
}

export interface DomTextIndex {
  text: string;
  segments: DomTextSegment[];
}

export interface BuildDomTextIndexOptions {
  /**
   * When true (for PDF.js TextLayer), inserts a synthetic space between text nodes
   * belonging to different elements if neither side has whitespace or a trailing hyphen.
   */
  insertSpanBoundaries?: boolean;
}

/**
 * Builds a linear character index over all Text nodes inside `root`.
 */
export function buildDomTextIndex(
  root: HTMLElement,
  options: BuildDomTextIndexOptions = {}
): DomTextIndex {
  const { insertSpanBoundaries = false } = options;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const segments: DomTextSegment[] = [];
  let text = '';
  let lastParent: Element | null = null;

  let curr = walker.nextNode() as Text | null;
  while (curr) {
    const val = curr.nodeValue || '';
    if (val.length > 0) {
      if (
        insertSpanBoundaries &&
        text.length > 0 &&
        curr.parentElement !== lastParent &&
        !/\s$/.test(text) &&
        !/^\s/.test(val) &&
        !/[-‐‑‒–—]$/.test(text)
      ) {
        text += ' ';
      }

      const start = text.length;
      text += val;
      segments.push({ node: curr, start, end: text.length });
      lastParent = curr.parentElement;
    }
    curr = walker.nextNode() as Text | null;
  }

  return { text, segments };
}

/**
 * Creates a DOM Range from character offsets within a `DomTextIndex`.
 */
export function createRangeFromTextIndex(
  index: DomTextIndex,
  startChar: number,
  endChar: number
): Range | null {
  if (!index.text || index.segments.length === 0 || endChar <= startChar) {
    return null;
  }

  let startNode: Text | null = null;
  let startOffset = 0;
  let endNode: Text | null = null;
  let endOffset = 0;

  for (const seg of index.segments) {
    if (!startNode && seg.end > startChar) {
      startNode = seg.node;
      const len = seg.node.nodeValue?.length || 0;
      startOffset = Math.max(0, Math.min(startChar - seg.start, len));
    }
    if (seg.start < endChar) {
      endNode = seg.node;
      const len = seg.node.nodeValue?.length || 0;
      endOffset = Math.max(0, Math.min(endChar - seg.start, len));
    }
    if (seg.start >= endChar) {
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

export interface NormalizedSearchIndex {
  text: string;
  starts: number[];
  ends: number[];
}

/**
 * Normalizes text for case-insensitive, whitespace-collapsed, ligature-folded
 * quote/keyword lookup while preserving source character offset maps.
 */
export function normalizeForQuoteSearch(text: string): NormalizedSearchIndex {
  // Trim leading/trailing punctuation & quotes for robust matching
  const leadingMatch = text.match(/^[\s"'.,;:!?()[\]{}]+/);
  const leadingLen = leadingMatch ? leadingMatch[0].length : 0;
  const trailingMatch = text.slice(leadingLen).match(/[\s"'.,;:!?()[\]{}]+$/);
  const trailingLen = trailingMatch ? trailingMatch[0].length : 0;
  const trimmed = text.slice(leadingLen, text.length - trailingLen);

  let normalized = '';
  const starts: number[] = [];
  const ends: number[] = [];
  let sourceOffset = leadingLen;

  for (const character of trimmed) {
    const sourceStart = sourceOffset;
    sourceOffset += character.length;

    // Skip soft hyphens while keeping source offsets aligned
    if (character === '\u00ad') {
      continue;
    }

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
      starts.push(sourceStart);
      ends.push(sourceOffset);
    }
  }

  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    starts.pop();
    ends.pop();
  }

  return { text: normalized, starts, ends };
}

export type QuoteMatchType = 'exact' | 'prefix' | 'suffix';

export interface QuoteMatchResult {
  start: number;
  end: number;
  matchType: QuoteMatchType;
}

export interface QuoteFallbackOptions {
  minChars?: number;
  minWords?: number;
  enableSuffixFallback?: boolean;
}

/**
 * Finds the source character `[start, end)` range of `query` inside `documentText`
 * using exact normalized substring matching.
 */
export function findQuoteOffsets(
  documentText: string,
  query: string
): { start: number; end: number } | null {
  const normalizedDocument = normalizeForQuoteSearch(documentText);
  const normalizedQuery = normalizeForQuoteSearch(query).text;
  if (!normalizedQuery) return null;

  const matchIndex = normalizedDocument.text.indexOf(normalizedQuery);
  if (matchIndex < 0) return null;

  const lastIndex = matchIndex + normalizedQuery.length - 1;
  return {
    start: normalizedDocument.starts[matchIndex],
    end: normalizedDocument.ends[lastIndex],
  };
}

/**
 * Finds `query` inside `documentText` with tiered fallback:
 * 1. Exact normalized match
 * 2. Longest matching word-boundary prefix (binary search)
 * 3. Longest matching word-boundary suffix (binary search)
 */
export function findQuoteOffsetsWithFallback(
  documentText: string,
  query: string,
  options: QuoteFallbackOptions = {}
): QuoteMatchResult | null {
  const { minChars = 24, minWords = 4, enableSuffixFallback = true } = options;

  const normalizedDocument = normalizeForQuoteSearch(documentText);
  const normalizedQuery = normalizeForQuoteSearch(query).text;
  if (!normalizedDocument.text || !normalizedQuery) return null;

  // Pass 1: Exact normalized match
  const exactIdx = normalizedDocument.text.indexOf(normalizedQuery);
  if (exactIdx >= 0) {
    return {
      start: normalizedDocument.starts[exactIdx],
      end: normalizedDocument.ends[exactIdx + normalizedQuery.length - 1],
      matchType: 'exact',
    };
  }

  // Pass 2: Longest matching word-boundary prefix
  const prefixCandidates: number[] = [];
  let wordCount = 0;
  for (let i = 0; i < normalizedQuery.length; i++) {
    if (normalizedQuery[i] === ' ') {
      wordCount += 1;
      if (i >= minChars && wordCount >= minWords) {
        prefixCandidates.push(i);
      }
    }
  }
  wordCount += 1;
  if (normalizedQuery.length >= minChars && wordCount >= minWords) {
    prefixCandidates.push(normalizedQuery.length);
  }

  let lo = 0;
  let hi = prefixCandidates.length - 1;
  let bestPrefix: { foundIdx: number; len: number } | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const len = prefixCandidates[mid];
    const foundIdx = normalizedDocument.text.indexOf(normalizedQuery.slice(0, len));
    if (foundIdx >= 0) {
      bestPrefix = { foundIdx, len };
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (bestPrefix) {
    return {
      start: normalizedDocument.starts[bestPrefix.foundIdx],
      end: normalizedDocument.ends[bestPrefix.foundIdx + bestPrefix.len - 1],
      matchType: 'prefix',
    };
  }

  // Pass 3: Longest matching word-boundary suffix
  if (enableSuffixFallback) {
    const wordStarts: number[] = [0];
    for (let i = 0; i < normalizedQuery.length; i++) {
      if (normalizedQuery[i] === ' ' && i + 1 < normalizedQuery.length) {
        wordStarts.push(i + 1);
      }
    }

    const totalWords = wordStarts.length;
    const suffixCandidates: number[] = [];
    // Skip index 0 (full query already tested in Pass 1)
    for (let w = 1; w < totalWords; w++) {
      const startIdx = wordStarts[w];
      const remainingWords = totalWords - w;
      const remainingChars = normalizedQuery.length - startIdx;
      if (remainingChars >= minChars && remainingWords >= minWords) {
        suffixCandidates.push(startIdx);
      }
    }

    // suffixCandidates is ordered longest-to-shortest
    let sLo = 0;
    let sHi = suffixCandidates.length - 1;
    let bestSuffix: { foundIdx: number; len: number } | null = null;
    while (sLo <= sHi) {
      const mid = (sLo + sHi) >> 1;
      const startIdx = suffixCandidates[mid];
      const candidate = normalizedQuery.slice(startIdx);
      const foundIdx = normalizedDocument.text.indexOf(candidate);
      if (foundIdx >= 0) {
        bestSuffix = { foundIdx, len: candidate.length };
        sHi = mid - 1;
      } else {
        sLo = mid + 1;
      }
    }

    if (bestSuffix) {
      return {
        start: normalizedDocument.starts[bestSuffix.foundIdx],
        end: normalizedDocument.ends[bestSuffix.foundIdx + bestSuffix.len - 1],
        matchType: 'suffix',
      };
    }
  }

  return null;
}

/**
 * Computes the search window for `cellValue` around a matched quote.
 * Expands forward/backward when only a prefix or suffix of the quote matched.
 */
export function getKeywordSearchWindow(
  docLength: number,
  quoteMatch: QuoteMatchResult,
  originalQuoteLength: number
): { start: number; end: number } {
  if (quoteMatch.matchType === 'exact') {
    return { start: quoteMatch.start, end: quoteMatch.end };
  }
  const expandedLen = Math.ceil(originalQuoteLength * 1.35) + 40;
  if (quoteMatch.matchType === 'prefix') {
    return {
      start: quoteMatch.start,
      end: Math.min(docLength, quoteMatch.start + expandedLen),
    };
  }
  return {
    start: Math.max(0, quoteMatch.end - expandedLen),
    end: quoteMatch.end,
  };
}
