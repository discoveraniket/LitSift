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

/**
 * Finds the source character `[start, end)` range of `query` inside `documentText`.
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
