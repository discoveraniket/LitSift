/**
 * Document Provenance & Evidence Grounding Service.
 * Shared provenance contracts and PDF text normalization.
 */

export interface ProvenanceQuote {
  exact: string;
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
export const PROVENANCE_PREVIEW_EVENT = 'litsift-provenance-preview';

export interface ProvenancePreviewEventDetail {
  anchor: ProvenanceAnchor;
}

/**
 * Normalizes text for robust matching across OCR artifacts, ligatures, and line breaks.
 */
export function normalizeText(text: string): string {
  if (!text) return '';
  return (
    text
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
      .trim()
  );
}

class ProvenanceService {
  private pendingNavigation: {
    anchor: ProvenanceAnchor;
    targetFormat: 'markdown' | 'pdf' | 'auto';
    timestamp: number;
  } | null = null;

  /**
   * Dispatches a global event requesting the reader to navigate to and highlight
   * the specified provenance evidence.
   */
  public dispatchNavigateToProvenance(
    anchor: ProvenanceAnchor,
    targetFormat: 'markdown' | 'pdf' | 'auto' = 'auto',
  ): void {
    if (typeof window === 'undefined') return;

    this.pendingNavigation = {
      anchor,
      targetFormat,
      timestamp: Date.now(),
    };

    window.dispatchEvent(
      new CustomEvent<ProvenanceNavigateEventDetail>(
        PROVENANCE_NAVIGATE_EVENT,
        {
          detail: {
            anchor,
            targetFormat,
          },
        },
      ),
    );
    window.dispatchEvent(
      new CustomEvent<ProvenancePreviewEventDetail>(PROVENANCE_PREVIEW_EVENT, {
        detail: { anchor },
      }),
    );
  }

  /**
   * Returns a recently dispatched navigation request for newly mounted readers
   * that missed the initial synchronous CustomEvent while loading.
   */
  public peekPendingNavigation(
    maxAgeMs = 8000,
  ): ProvenanceNavigateEventDetail | null {
    if (!this.pendingNavigation) return null;
    if (Date.now() - this.pendingNavigation.timestamp > maxAgeMs) {
      this.pendingNavigation = null;
      return null;
    }
    return {
      anchor: this.pendingNavigation.anchor,
      targetFormat: this.pendingNavigation.targetFormat,
    };
  }

  public clearPendingNavigation(): void {
    this.pendingNavigation = null;
  }
}

export const provenanceService = new ProvenanceService();
