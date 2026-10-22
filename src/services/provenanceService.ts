/**
 * Document Provenance & Evidence Grounding Service.
 * Implements W3C-aligned text quote selectors, text normalization,
 * and 4-tier fallback resolution across Markdown and PDF readers.
 */

export interface ProvenanceQuote {
  exact: string;
  prefix?: string;
  suffix?: string;
}

export interface ProvenanceAnchor {
  doi?: string;
  fileBase?: string;
  section?: string;
  pageNumber?: number;
  quote?: ProvenanceQuote | string;
  cellValue?: string;
  columnName?: string;
}

export interface ProvenanceNavigateEventDetail {
  anchor: ProvenanceAnchor;
  targetFormat?: 'markdown' | 'pdf' | 'auto';
}

export const PROVENANCE_NAVIGATE_EVENT = 'litsift-provenance-navigate';

/**
 * Normalizes text for robust matching across OCR artifacts, ligatures, and line breaks.
 */
export function normalizeText(text: string): string {
  if (!text) return '';
  return text
    .normalize('NFKD')
    // Replace common ligatures
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi')
    .replace(/ﬄ/g, 'ffl')
    // Remove soft hyphens and hyphenated line breaks (e.g., "differ-\n entiation" -> "differentiation")
    .replace(/\u00ad/g, '')
    .replace(/(\w+)-\s*\n\s*(\w+)/g, '$1$2')
    // Collapse all whitespace (tabs, newlines, multi-spaces) to single space
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tokenize a text string into normalized, lowercase word tokens.
 * Replaces punctuation with whitespace so compound terms like "PFU/cell"
 * tokenize into ["pfu", "cell"] for robust matching.
 */
export function tokenize(text: string): string[] {
  return normalizeText(text)
    .toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Calculate Jaccard similarity coefficient between two token sets.
 */
export function tokenJaccard(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Calculate token containment / overlap ratio (useful when quote is a substring or fragment of a longer sentence).
 */
export function tokenOverlap(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const minSize = Math.min(setA.size, setB.size);
  return minSize === 0 ? 0 : intersection / minSize;
}

export interface TextMatchResult {
  startIndex: number;
  length: number;
  confidence: number;
  tier: 1 | 2 | 3 | 4;
  matchedText: string;
}

class ProvenanceService {
  /**
   * Dispatches a global event requesting the reader to navigate to and highlight
   * the specified provenance evidence.
   */
  public dispatchNavigateToProvenance(
    anchor: ProvenanceAnchor,
    targetFormat: 'markdown' | 'pdf' | 'auto' = 'auto'
  ): void {
    if (typeof window === 'undefined') return;

    window.dispatchEvent(
      new CustomEvent<ProvenanceNavigateEventDetail>(PROVENANCE_NAVIGATE_EVENT, {
        detail: {
          anchor,
          targetFormat,
        },
      })
    );
  }

  /**
   * Resolves text coordinates within a target document string using the 4-tier pipeline.
   */
  public resolveTextMatch(
    rawDocumentText: string,
    anchor: ProvenanceAnchor
  ): TextMatchResult | null {
    if (!rawDocumentText || !anchor) return null;

    const normalizedDoc = normalizeText(rawDocumentText);
    const quoteExact =
      typeof anchor.quote === 'string'
        ? anchor.quote.trim()
        : anchor.quote?.exact?.trim() || '';

    const prefix =
      typeof anchor.quote === 'object' && anchor.quote?.prefix
        ? normalizeText(anchor.quote.prefix)
        : '';
    const suffix =
      typeof anchor.quote === 'object' && anchor.quote?.suffix
        ? normalizeText(anchor.quote.suffix)
        : '';

    // Tier 1: Exact or Prefix/Suffix Disambiguated Match
    if (quoteExact) {
      const normalizedQuote = normalizeText(quoteExact);
      if (normalizedQuote) {
        // Disambiguate with prefix/suffix if present
        if (prefix || suffix) {
          const escPfx = prefix ? prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '.*?' : '';
          const escQte = normalizedQuote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const escSfx = suffix ? '.*?' + suffix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
          const pattern = `${escPfx}${escQte}${escSfx}`;
          try {
            const regex = new RegExp(pattern, 'i');
            const match = regex.exec(normalizedDoc);
            if (match) {
              return {
                startIndex: match.index,
                length: match[0].length,
                confidence: 1.0,
                tier: 1,
                matchedText: match[0],
              };
            }
          } catch {
            // Fall back to direct search
          }
        }

        const idx = normalizedDoc.toLowerCase().indexOf(normalizedQuote.toLowerCase());
        if (idx !== -1) {
          return {
            startIndex: idx,
            length: normalizedQuote.length,
            confidence: 0.95,
            tier: 1,
            matchedText: normalizedDoc.substring(idx, idx + normalizedQuote.length),
          };
        }
      }
    }

    // Tier 2: Normalized Fuzzy Token Jaccard / Overlap Match
    if (quoteExact) {
      const quoteTokens = tokenize(quoteExact);
      if (quoteTokens.length >= 3) {
        // Break document into candidate sentences
        const candidateSentences = normalizedDoc.split(/(?<=[.?!])\s+/);
        let bestIndex = -1;
        let bestLength = 0;
        let bestScore = 0;
        let bestText = '';

        let runningOffset = 0;
        for (const sentence of candidateSentences) {
          const sentTokens = tokenize(sentence);
          const jaccard = tokenJaccard(quoteTokens, sentTokens);
          const overlap = tokenOverlap(quoteTokens, sentTokens);
          const score = Math.max(jaccard, overlap * 0.85);
          if (score > bestScore && score >= 0.40) {
            bestScore = score;
            bestIndex = runningOffset;
            bestLength = sentence.length;
            bestText = sentence;
          }
          runningOffset += sentence.length + 1;
        }

        if (bestIndex !== -1 && bestScore >= 0.40) {
          return {
            startIndex: bestIndex,
            length: bestLength,
            confidence: bestScore,
            tier: 2,
            matchedText: bestText,
          };
        }
      }
    }

    // Tier 3: Cell Value Keyword Fallback
    if (anchor.cellValue && anchor.cellValue.trim()) {
      const cleanValue = normalizeText(anchor.cellValue.trim());
      if (cleanValue.length >= 2) {
        const idx = normalizedDoc.toLowerCase().indexOf(cleanValue.toLowerCase());
        if (idx !== -1) {
          return {
            startIndex: idx,
            length: cleanValue.length,
            confidence: 0.7,
            tier: 3,
            matchedText: normalizedDoc.substring(idx, idx + cleanValue.length),
          };
        }
      }
    }

    // Tier 4: Structural Section or Page Anchor
    if (anchor.section || anchor.pageNumber) {
      return {
        startIndex: 0,
        length: 0,
        confidence: 0.5,
        tier: 4,
        matchedText: '',
      };
    }

    return null;
  }
}

export const provenanceService = new ProvenanceService();
