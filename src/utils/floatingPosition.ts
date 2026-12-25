export type FloatingPlacement =
  | 'bottom-start'
  | 'bottom-end'
  | 'top-start'
  | 'top-end'
  | 'right-start';

export interface FloatingRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface ComputeFloatingPositionParams {
  anchorRect?: FloatingRect;
  anchorPoint?: { x: number; y: number };
  placement?: FloatingPlacement;
  offset?: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
}

export const DEFAULT_VIEWPORT_MARGIN = 8;
export const DEFAULT_FLOATING_OFFSET = 4;

/**
 * Pure positioning helper for portal-rendered menus and popovers.
 * Measures actual dimensions, flips vertically/horizontally when an edge would
 * overflow, and clamps inside `[margin, viewport - size - margin]`.
 */
export function computeFloatingPosition({
  anchorRect,
  anchorPoint,
  placement = 'bottom-start',
  offset = DEFAULT_FLOATING_OFFSET,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  margin = DEFAULT_VIEWPORT_MARGIN,
}: ComputeFloatingPositionParams): { top: number; left: number } {
  let left = margin;
  let top = margin;

  if (anchorPoint) {
    left = anchorPoint.x;
    top = anchorPoint.y;

    if (left + menuWidth > viewportWidth - margin) {
      left = anchorPoint.x - menuWidth;
    }
    if (top + menuHeight > viewportHeight - margin) {
      top = anchorPoint.y - menuHeight;
    }
  } else if (anchorRect) {
    if (placement === 'right-start') {
      left = anchorRect.right + offset;
      top = anchorRect.top;
      if (left + menuWidth > viewportWidth - margin) {
        left = anchorRect.left - menuWidth - offset;
      }
      if (top + menuHeight > viewportHeight - margin) {
        top = viewportHeight - menuHeight - margin;
      }
    } else {
      const isEnd = placement.endsWith('-end');
      const isTop = placement.startsWith('top-');

      left = isEnd ? anchorRect.right - menuWidth : anchorRect.left;

      const belowTop = anchorRect.bottom + offset;
      const aboveTop = anchorRect.top - menuHeight - offset;

      if (isTop) {
        top =
          aboveTop >= margin
            ? aboveTop
            : belowTop + menuHeight <= viewportHeight - margin
              ? belowTop
              : aboveTop;
      } else {
        top =
          belowTop + menuHeight <= viewportHeight - margin
            ? belowTop
            : aboveTop >= margin
              ? aboveTop
              : belowTop;
      }
    }
  }

  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin);
  const maxTop = Math.max(margin, viewportHeight - menuHeight - margin);

  return {
    left: Math.min(Math.max(left, margin), maxLeft),
    top: Math.min(Math.max(top, margin), maxTop),
  };
}
