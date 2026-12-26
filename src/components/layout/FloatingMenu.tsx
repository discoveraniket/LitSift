import type React from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  computeFloatingPosition,
  DEFAULT_FLOATING_OFFSET,
  type FloatingPlacement,
} from '../../utils/floatingPosition';

export const FLOATING_Z_BACKDROP = 'z-[9998]';
export const FLOATING_Z_SURFACE = 'z-[9999]';

export const MENU_WIDTH_CLASS =
  'w-max min-w-[180px] max-w-[min(300px,calc(100vw-16px))]';

export const POPOVER_BOUNDS_CLASS =
  'max-w-[calc(100vw-16px)] max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain';

export const POPOVER_SURFACE_CLASS = `${POPOVER_BOUNDS_CLASS} rounded-md border border-[#454545] bg-[#252526] shadow-2xl text-xs text-[#cccccc] font-sans`;

export const MENU_SURFACE_CLASS = `${MENU_WIDTH_CLASS} ${POPOVER_SURFACE_CLASS} py-1 select-none`;

export const MENU_ITEM_CLASS =
  'w-full flex items-center whitespace-nowrap px-3 py-1.5 hover:bg-[#007acc] hover:text-white text-left transition-colors cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#cccccc] disabled:cursor-not-allowed';

export const MENU_DIVIDER_CLASS = 'my-1 border-t border-[#333333]';

export const MENU_HEADING_CLASS =
  'px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#7d8590] font-mono select-none';

export type LegacyMenuAlign = 'start' | 'end' | 'right-start';

function resolvePlacement(
  placement?: FloatingPlacement,
  align?: LegacyMenuAlign,
): FloatingPlacement {
  if (placement) return placement;
  if (align === 'right-start') return 'right-start';
  if (align === 'end') return 'bottom-end';
  return 'bottom-start';
}

export interface FloatingSurfaceProps {
  isOpen: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  anchorPoint?: { x: number; y: number } | null;
  placement?: FloatingPlacement;
  align?: LegacyMenuAlign;
  offset?: number;
  backdrop?: boolean;
  autoFocusFirst?: boolean;
  closeOnEscape?: boolean;
  closeOnOutsideClick?: boolean;
  surfaceClassName?: string;
  onClose: () => void;
  onMouseDown?: React.MouseEventHandler<HTMLDivElement>;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
  onKeyDown?: React.KeyboardEventHandler<HTMLDivElement>;
  role?: React.AriaRole;
  ariaLabel?: string;
  children: React.ReactNode;
}

/**
 * Portal-rendered overlay surface matching VS Code's ContextView architecture:
 * escapes ancestor `overflow-hidden` and stacking contexts, measures real
 * rendered dimensions, auto-flips/clamps to viewport edges, and unifies
 * Escape / outside-click / backdrop dismissal.
 */
export const FloatingSurface: React.FC<FloatingSurfaceProps> = ({
  isOpen,
  anchorRef,
  anchorPoint,
  placement,
  align,
  offset = DEFAULT_FLOATING_OFFSET,
  backdrop = false,
  autoFocusFirst = false,
  closeOnEscape = true,
  closeOnOutsideClick = true,
  surfaceClassName = POPOVER_SURFACE_CLASS,
  onClose,
  onMouseDown,
  onClick,
  onKeyDown,
  role,
  ariaLabel,
  children,
}) => {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );
  const resolvedPlacement = resolvePlacement(placement, align);

  const updatePosition = useCallback(() => {
    const surface = surfaceRef.current;
    if (!surface) return;

    const menuWidth = surface.offsetWidth || 180;
    const menuHeight = surface.offsetHeight || 160;

    if (anchorPoint) {
      setCoords(
        computeFloatingPosition({
          anchorPoint,
          offset,
          menuWidth,
          menuHeight,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        }),
      );
      return;
    }

    const anchor = anchorRef?.current;
    if (!anchor) return;
    setCoords(
      computeFloatingPosition({
        anchorRect: anchor.getBoundingClientRect(),
        placement: resolvedPlacement,
        offset,
        menuWidth,
        menuHeight,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      }),
    );
  }, [anchorPoint, anchorRef, offset, resolvedPlacement]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen || !autoFocusFirst) return;
    surfaceRef.current?.querySelector('button')?.focus();
  }, [autoFocusFirst, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const surface = surfaceRef.current;
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && surface
        ? new ResizeObserver(() => updatePosition())
        : null;
    if (resizeObserver && surface) {
      resizeObserver.observe(surface);
    }

    const handleOutside = (e: MouseEvent) => {
      if (!closeOnOutsideClick) return;
      const target = e.target as Node;
      if (
        surfaceRef.current?.contains(target) ||
        anchorRef?.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (closeOnEscape && e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    if (closeOnOutsideClick && !backdrop) {
      document.addEventListener('mousedown', handleOutside);
    }
    if (closeOnEscape) {
      window.addEventListener('keydown', handleKeyDown);
    }
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      resizeObserver?.disconnect();
      if (closeOnOutsideClick && !backdrop) {
        document.removeEventListener('mousedown', handleOutside);
      }
      if (closeOnEscape) {
        window.removeEventListener('keydown', handleKeyDown);
      }
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [
    anchorRef,
    backdrop,
    closeOnEscape,
    closeOnOutsideClick,
    isOpen,
    onClose,
    updatePosition,
  ]);

  if (!isOpen) return null;

  return createPortal(
    <>
      {backdrop && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={ariaLabel ? `Close ${ariaLabel}` : 'Close menu'}
          className={`fixed inset-0 ${FLOATING_Z_BACKDROP} cursor-default border-0 bg-black/10 p-0`}
          onClick={onClose}
          onContextMenu={(e) => {
            e.preventDefault();
            onClose();
          }}
        />
      )}
      <div
        ref={surfaceRef}
        role={role}
        aria-label={ariaLabel}
        style={
          coords
            ? { top: coords.top, left: coords.left }
            : { top: -9999, left: -9999, visibility: 'hidden' }
        }
        onMouseDown={onMouseDown}
        onClick={onClick}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (closeOnEscape && e.key === 'Escape') {
            e.stopPropagation();
            onClose();
          }
        }}
        className={`fixed ${FLOATING_Z_SURFACE} ${surfaceClassName}`}
      >
        {children}
      </div>
    </>,
    document.body,
  );
};

export type FloatingMenuProps = Omit<FloatingSurfaceProps, 'surfaceClassName'>;

/**
 * Standardized action dropdown/context menu built on FloatingSurface.
 */
export const FloatingMenu: React.FC<FloatingMenuProps> = ({
  role = 'menu',
  ...props
}) => (
  <FloatingSurface
    role={role}
    surfaceClassName={MENU_SURFACE_CLASS}
    {...props}
  />
);
