import { useState, useEffect, useCallback } from 'react';
import {
  gridHistoryManager,
  type GridHistoryState,
} from '../services/gridHistoryManager';

export interface UseGridHistoryOptions {
  enableShortcuts?: boolean;
}

export function useGridHistory(
  options: UseGridHistoryOptions = { enableShortcuts: true },
) {
  const [historyState, setHistoryState] = useState<GridHistoryState>(() =>
    gridHistoryManager.getHistoryState(),
  );

  useEffect(() => {
    return gridHistoryManager.subscribe((state) => {
      setHistoryState(state);
    });
  }, []);

  const undo = useCallback(() => {
    return gridHistoryManager.undo();
  }, []);

  const redo = useCallback(() => {
    return gridHistoryManager.redo();
  }, []);

  // Global Keyboard Shortcuts (Ctrl+Z / Ctrl+Y / Cmd+Z / Cmd+Shift+Z)
  useEffect(() => {
    if (!options.enableShortcuts) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Protect active native input or textarea typing
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const isModifier = e.ctrlKey || e.metaKey;
      if (!isModifier || e.altKey) return;

      const key = e.key.toLowerCase();

      // Undo: Ctrl+Z / Cmd+Z (without Shift)
      if (key === 'z' && !e.shiftKey) {
        if (gridHistoryManager.canUndo()) {
          e.preventDefault();
          gridHistoryManager.undo();
        }
      }

      // Redo: Ctrl+Y / Cmd+Y or Ctrl+Shift+Z / Cmd+Shift+Z
      if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (gridHistoryManager.canRedo()) {
          e.preventDefault();
          gridHistoryManager.redo();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options.enableShortcuts]);

  return {
    canUndo: historyState.canUndo,
    canRedo: historyState.canRedo,
    undoDescription: historyState.undoDescription,
    redoDescription: historyState.redoDescription,
    historyLength: historyState.historyLength,
    undo,
    redo,
  };
}
