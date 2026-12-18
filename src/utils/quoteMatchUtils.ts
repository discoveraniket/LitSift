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

const BLOCK_BOUNDARY_SELECTOR =
  'p, h1, h2, h3, h4, h5, h6, li, tr, td, th, blockquote, pre, figcaption';

/**
 * Builds a linear character index over all visible Text nodes inside `root`.
 * Skips hidden `.katex-mathml` duplicates and inserts block/cell boundaries
 * between distinct HTML blocks so paragraphs and table cells never concatenate.
 */
export function buildDomTextIndex(
  root: HTMLElement,
  options: BuildDomTextIndexOptions = {},
): DomTextIndex {
  const { insertSpanBoundaries = false } = options;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) => {
      const parent = node.parentElement;
      if (parent?.closest('.katex-mathml')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const segments: DomTextSegment[] = [];
  let text = '';
  let lastParent: Element | null = null;
  let lastBlock: Element | null = null;

  let curr = walker.nextNode() as Text | null;
  while (curr) {
    const val = curr.nodeValue || '';
    if (val.length > 0) {
      const currBlock = !insertSpanBoundaries
        ? (curr.parentElement?.closest(BLOCK_BOUNDARY_SELECTOR) ?? null)
        : null;

      if (
        !insertSpanBoundaries &&
        text.length > 0 &&
        currBlock &&
        lastBlock &&
        currBlock !== lastBlock
      ) {
        const isCell = currBlock.tagName === 'TD' || currBlock.tagName === 'TH';
        if (isCell && lastBlock.parentElement === currBlock.parentElement) {
          if (!/\s$/.test(text)) text += ' ';
        } else if (!text.endsWith('\n\n')) {
          text += text.endsWith('\n') ? '\n' : '\n\n';
        }
      } else if (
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
      lastBlock = currBlock;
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
  endChar: number,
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
  query: string,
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
  options: QuoteFallbackOptions = {},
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
    const foundIdx = normalizedDocument.text.indexOf(
      normalizedQuery.slice(0, len),
    );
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

const NON_SENTENCE_ABBREVIATIONS = new Set([
  'al',
  'fig',
  'figs',
  'eq',
  'eqs',
  'tab',
  'vs',
  'dr',
  'prof',
  'mr',
  'mrs',
  'ms',
  'approx',
  'no',
  'nos',
  'vol',
  'pp',
  'ed',
  'eds',
  'jan',
  'feb',
  'mar',
  'apr',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
  'inc',
  'ltd',
  'dept',
  'univ',
  'ref',
  'refs',
  'sec',
  'ch',
  'cf',
  'viz',
  'etc',
]);

function isSentenceBoundary(text: string, index: number): boolean {
  const ch = text[index];
  if (ch !== '.' && ch !== '?' && ch !== '!') return false;

  const next = text[index + 1] || '';

  if (ch === '?' || ch === '!') {
    return !next || !/[A-Za-z0-9]/.test(next);
  }

  // Period checks: skip decimals (45.2) and intra-token dots (10.1016/j.cell, e.g.)
  const prev = text[index - 1] || '';
  if (/\d/.test(prev) && /\d/.test(next)) return false;
  if (next && /[A-Za-z0-9/]/.test(next)) return false;

  // Skip single-letter initials (J. Smith) and common academic abbreviations (et al., Fig.)
  const beforeSlice = text.slice(Math.max(0, index - 12), index);
  const wordMatch = beforeSlice.match(/([A-Za-z]+)$/);
  if (wordMatch) {
    const word = wordMatch[1].toLowerCase();
    if (word.length === 1 || NON_SENTENCE_ABBREVIATIONS.has(word)) {
      return false;
    }
  }

  // Advance past closing quotes/brackets and require whitespace or end-of-text
  let lookahead = index + 1;
  while (lookahead < text.length && /["'”’)\]]/.test(text[lookahead])) {
    lookahead += 1;
  }
  return lookahead >= text.length || /\s/.test(text[lookahead]);
}

export interface SentenceExpandOptions {
  expandStart?: boolean;
  expandEnd?: boolean;
  maxExpandChars?: number;
}

/**
 * Expands a matched `[start, end)` range to the enclosing sentence boundaries
 * (period/question/exclamation), guarded against decimals, abbreviations, and
 * runaway expansion in tables/captions.
 */
export function expandOffsetsToSentenceBounds(
  text: string,
  start: number,
  end: number,
  options: SentenceExpandOptions = {},
): { start: number; end: number } {
  const {
    expandStart = true,
    expandEnd = true,
    maxExpandChars = 320,
  } = options;
  if (!text) return { start, end };

  let sentStart = start;
  if (expandStart) {
    const minBound = Math.max(0, start - maxExpandChars);
    let foundBackward = false;

    for (let i = start - 1; i >= minBound; i--) {
      if (text[i] === '\n' && text[i - 1] === '\n') {
        sentStart = i + 1;
        foundBackward = true;
        break;
      }
      if (isSentenceBoundary(text, i)) {
        let s = i + 1;
        while (s < start && /["'”’)\]\s]/.test(text[s])) {
          s += 1;
        }
        sentStart = s;
        foundBackward = true;
        break;
      }
    }

    if (!foundBackward) {
      if (minBound === 0) {
        sentStart = 0;
      } else {
        let s = minBound;
        while (s < start && !/\s/.test(text[s])) s += 1;
        while (s < start && /\s/.test(text[s])) s += 1;
        sentStart = s;
      }
    }
  }

  let sentEnd = end;
  if (expandEnd && !(end > 0 && isSentenceBoundary(text, end - 1))) {
    const maxBound = Math.min(text.length - 1, end + maxExpandChars);
    let foundForward = false;

    for (let i = end; i <= maxBound; i++) {
      if (text[i] === '\n' && text[i + 1] === '\n') {
        sentEnd = i;
        foundForward = true;
        break;
      }
      if (isSentenceBoundary(text, i)) {
        let e = i + 1;
        while (e < text.length && /["'”’)\]]/.test(text[e])) {
          e += 1;
        }
        sentEnd = e;
        foundForward = true;
        break;
      }
    }

    if (!foundForward) {
      if (maxBound >= text.length - 1) {
        sentEnd = text.length;
      } else {
        let e = maxBound;
        while (e > end && !/\s/.test(text[e])) e -= 1;
        sentEnd = e > end ? e : maxBound + 1;
      }
    }
  }

  return { start: sentStart, end: sentEnd };
}

/**
 * Applies directional sentence expansion based on `matchType`:
 * - `exact`: both ends are fixed (no expansion)
 * - `prefix`: start is fixed; expands forward only to sentence end
 * - `suffix`: end is fixed; expands backward only to sentence start
 */
export function resolveSentenceBoundsForMatch(
  text: string,
  match: QuoteMatchResult,
  maxExpandChars = 320,
): { start: number; end: number } {
  if (match.matchType === 'exact') {
    return { start: match.start, end: match.end };
  }
  return expandOffsetsToSentenceBounds(text, match.start, match.end, {
    expandStart: match.matchType === 'suffix',
    expandEnd: match.matchType === 'prefix',
    maxExpandChars,
  });
}

export interface HighlightBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Coalesces fragmented DOMRects from `Range.getClientRects()` into clean per-line
 * bounding boxes relative to `containerRect`.
 */
export function mergeClientRectsIntoLines(
  rectList: DOMRectList | DOMRect[],
  containerRect: DOMRect,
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

  raw.sort((a, b) =>
    Math.abs(a.top - b.top) <= 4 ? a.left - b.left : a.top - b.top,
  );

  const merged: HighlightBox[] = [];
  for (const box of raw) {
    const last = merged[merged.length - 1];
    const sameLine =
      last &&
      Math.abs(box.top - last.top) <=
        Math.max(4, Math.min(box.height, last.height) * 0.45) &&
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

export interface ProvenanceHighlightBoxesResult {
  underlineRects: HighlightBox[];
  keywordRects: HighlightBox[];
}

export interface ComputeProvenanceOptions extends BuildDomTextIndexOptions {
  preferredSection?: string;
}

function findSectionTextBounds(
  textRoot: HTMLElement,
  domIndex: DomTextIndex,
  preferredSection: string,
): { start: number; end: number } | null {
  const normTarget = normalizeForQuoteSearch(preferredSection).text;
  if (!normTarget) return null;

  const headings = Array.from(
    textRoot.querySelectorAll<HTMLElement>('[data-section-slug]'),
  );
  if (headings.length === 0) return null;

  const matchedIdx = headings.findIndex((el) => {
    const slug = normalizeForQuoteSearch(
      el.getAttribute('data-section-slug') || '',
    ).text;
    const label = normalizeForQuoteSearch(el.textContent || '').text;
    return (
      label === normTarget ||
      slug === normTarget ||
      label.includes(normTarget) ||
      normTarget.includes(label)
    );
  });
  if (matchedIdx < 0) return null;

  const startHeading = headings[matchedIdx];
  const startLevel =
    Number.parseInt(startHeading.tagName.replace(/\D/g, ''), 10) || 3;
  let endHeading: HTMLElement | null = null;
  for (let i = matchedIdx + 1; i < headings.length; i++) {
    const level =
      Number.parseInt(headings[i].tagName.replace(/\D/g, ''), 10) || 3;
    if (level <= startLevel) {
      endHeading = headings[i];
      break;
    }
  }

  const startSeg = domIndex.segments.find((s) => startHeading.contains(s.node));
  if (!startSeg) return null;

  const endSeg = endHeading
    ? domIndex.segments.find((s) => endHeading?.contains(s.node))
    : undefined;

  return {
    start: startSeg.start,
    end: endSeg ? endSeg.start : domIndex.text.length,
  };
}

/**
 * Computes two-tier provenance overlay boxes (sentence/quote underlines and
 * exact-keyword flash boxes) relative to `containerRect`.
 */
export function computeProvenanceHighlightBoxes(
  textRoot: HTMLElement,
  containerRect: DOMRect,
  quote: string,
  keyword?: string,
  options: ComputeProvenanceOptions = {},
): ProvenanceHighlightBoxesResult {
  const { preferredSection, ...indexOptions } = options;
  const domIndex = buildDomTextIndex(textRoot, indexOptions);
  if (!domIndex.text) {
    return { underlineRects: [], keywordRects: [] };
  }

  let underlineRects: HighlightBox[] = [];
  let keywordRects: HighlightBox[] = [];

  const sectionBounds = preferredSection
    ? findSectionTextBounds(textRoot, domIndex, preferredSection)
    : null;

  const quoteText = quote.trim();
  let quoteMatch: QuoteMatchResult | null = null;
  if (quoteText) {
    if (sectionBounds) {
      const secSlice = domIndex.text.slice(
        sectionBounds.start,
        sectionBounds.end,
      );
      const secMatch = findQuoteOffsetsWithFallback(secSlice, quoteText);
      if (secMatch) {
        quoteMatch = {
          start: sectionBounds.start + secMatch.start,
          end: sectionBounds.start + secMatch.end,
          matchType: secMatch.matchType,
        };
      }
    }
    if (!quoteMatch) {
      quoteMatch = findQuoteOffsetsWithFallback(domIndex.text, quoteText);
    }
  }

  const sentenceBounds = quoteMatch
    ? resolveSentenceBoundsForMatch(domIndex.text, quoteMatch)
    : null;

  if (sentenceBounds) {
    const quoteRange = createRangeFromTextIndex(
      domIndex,
      sentenceBounds.start,
      sentenceBounds.end,
    );
    if (quoteRange) {
      underlineRects = mergeClientRectsIntoLines(
        quoteRange.getClientRects(),
        containerRect,
      );
    }
  }

  const keywordText = keyword?.trim() || '';
  if (keywordText) {
    let kwOffsets: { start: number; end: number } | null = null;
    if (sentenceBounds) {
      const slice = domIndex.text.slice(
        sentenceBounds.start,
        sentenceBounds.end,
      );
      const rel = findQuoteOffsets(slice, keywordText);
      if (rel) {
        kwOffsets = {
          start: sentenceBounds.start + rel.start,
          end: sentenceBounds.start + rel.end,
        };
      }
    } else if (!quoteText) {
      if (sectionBounds) {
        const secSlice = domIndex.text.slice(
          sectionBounds.start,
          sectionBounds.end,
        );
        const rel = findQuoteOffsets(secSlice, keywordText);
        if (rel) {
          kwOffsets = {
            start: sectionBounds.start + rel.start,
            end: sectionBounds.start + rel.end,
          };
        }
      }
      if (!kwOffsets) {
        kwOffsets = findQuoteOffsets(domIndex.text, keywordText);
      }
    }

    if (kwOffsets) {
      const kwRange = createRangeFromTextIndex(
        domIndex,
        kwOffsets.start,
        kwOffsets.end,
      );
      if (kwRange) {
        keywordRects = mergeClientRectsIntoLines(
          kwRange.getClientRects(),
          containerRect,
        );
      }
    }
  }

  return { underlineRects, keywordRects };
}
