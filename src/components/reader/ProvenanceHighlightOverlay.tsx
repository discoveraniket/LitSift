import type React from 'react';
import type { HighlightBox } from '../../utils/quoteMatchUtils';

export interface ProvenanceHighlightOverlayProps {
  highlightId: number | string;
  underlineRects: HighlightBox[];
  keywordRects: HighlightBox[];
  showKeywordFlash: boolean;
  firstElementRef?: React.RefObject<HTMLDivElement | null>;
  zIndexClass?: string;
}

/**
 * Shared non-destructive provenance overlay rendered in both PDF and Markdown views.
 * Draws a subtle line underline for the matched quote/sentence and a 3s double-flash
 * glowing highlight for any exact-matching keyword.
 */
export const ProvenanceHighlightOverlay: React.FC<
  ProvenanceHighlightOverlayProps
> = ({
  highlightId,
  underlineRects,
  keywordRects,
  showKeywordFlash,
  firstElementRef,
  zIndexClass = 'z-[1]',
}) => {
  if (
    underlineRects.length === 0 &&
    (!showKeywordFlash || keywordRects.length === 0)
  ) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 pointer-events-none ${zIndexClass}`}
    >
      {underlineRects.map((box, idx) => (
        <div
          key={`ul-${highlightId}-${box.left}-${box.top}-${box.width}-${box.height}`}
          ref={idx === 0 ? firstElementRef : undefined}
          className="litsift-provenance-quote-underline"
          style={{
            left: `${box.left}px`,
            top: `${box.top}px`,
            width: `${box.width}px`,
            height: `${box.height}px`,
          }}
        />
      ))}
      {showKeywordFlash &&
        keywordRects.map((box, idx) => (
          <div
            key={`kw-${highlightId}-${box.left}-${box.top}-${box.width}-${box.height}`}
            ref={
              underlineRects.length === 0 && idx === 0
                ? firstElementRef
                : undefined
            }
            className="litsift-provenance-keyword-flash"
            style={{
              left: `${box.left - 2}px`,
              top: `${box.top - 1}px`,
              width: `${box.width + 4}px`,
              height: `${box.height + 2}px`,
            }}
          />
        ))}
    </div>
  );
};

export default ProvenanceHighlightOverlay;
