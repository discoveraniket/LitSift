import type React from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

export const MENU_WIDTH_CLASS =
  'w-max min-w-[180px] max-w-[min(300px,calc(100vw-16px))]';

export const MENU_SURFACE_CLASS = `${MENU_WIDTH_CLASS} max-h-[min(420px,calc(100vh-20px))] overflow-y-auto overflow-x-hidden thin-scrollbar overscroll-contain rounded-md border border-[#454545] bg-[#252526] py-1 shadow-2xl text-xs text-[#cccccc] select-none font-sans`;

export const MENU_ITEM_CLASS =
  'w-full flex items-center whitespace-nowrap px-3 py-1.5 hover:bg-[#007acc] hover:text-white text-left transition-colors cursor-pointer disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-[#cccccc] disabled:cursor-not-allowed';

const VIEWPORT_MARGIN = 8;

export interface FloatingMenuProps {
  isOpen: boolean;
  anchorRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  align?: 'start' | 'end' | 'right-start';
  offset?: number;
  ariaLabel?: string;
  children: React.ReactNode;
}

/**
 * Portal-rendered dropdown menu matching VS Code's ContextView behavior:
 * never clipped by sidebar overflow-hidden, dynamically sized within min/max
 * bounds, and clamped to viewport edges.
 */
export const FloatingMenu: React.FC<FloatingMenuProps> = ({
  isOpen,
  anchorRef,
  onClose,
  align = 'start',
  offset = 4,
  ariaLabel,
  children,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;

    const rect = anchor.getBoundingClientRect();
    const menuWidth = menu.offsetWidth || 180;
    const menuHeight = menu.offsetHeight || 160;

    let left =
      align === 'right-start'
        ? rect.right + offset
        : align === 'end'
          ? rect.right - menuWidth
          : rect.left;
    let top = align === 'right-start' ? rect.top : rect.bottom + offset;

    if (left + menuWidth > window.innerWidth - VIEWPORT_MARGIN) {
      left =
        align === 'right-start'
          ? rect.left - menuWidth - offset
          : window.innerWidth - menuWidth - VIEWPORT_MARGIN;
    }
    if (left < VIEWPORT_MARGIN) {
      left = VIEWPORT_MARGIN;
    }

    if (top + menuHeight > window.innerHeight - VIEWPORT_MARGIN) {
      const aboveTop = rect.top - menuHeight - offset;
      top =
        align === 'right-start'
          ? window.innerHeight - menuHeight - VIEWPORT_MARGIN
          : aboveTop >= VIEWPORT_MARGIN
            ? aboveTop
            : window.innerHeight - menuHeight - VIEWPORT_MARGIN;
    }
    if (top < VIEWPORT_MARGIN) {
      top = VIEWPORT_MARGIN;
    }

    setCoords({ top, left });
  }, [align, anchorRef, offset]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords(null);
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        anchorRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchorRef, isOpen, onClose, updatePosition]);

  if (!isOpen) return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={ariaLabel}
      style={
        coords
          ? { top: coords.top, left: coords.left }
          : { top: -9999, left: -9999, visibility: 'hidden' }
      }
      className={`fixed z-[9999] ${MENU_SURFACE_CLASS}`}
    >
      {children}
    </div>,
    document.body,
  );
};
