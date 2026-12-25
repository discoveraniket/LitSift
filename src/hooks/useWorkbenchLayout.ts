import { useState, useEffect, useRef, useCallback } from 'react';
import type { ActivityBarItem } from '../types/layout';
import {
  DEFAULT_WORKBENCH_LAYOUT,
  loadWorkbenchLayout,
  saveWorkbenchLayout,
  type WorkbenchLayoutState,
} from '../utils/sessionManager';
import {
  savePortableSection,
  WORKSPACE_STATE_CLEARED_EVENT,
  WORKSPACE_STATE_RESTORED_EVENT,
} from '../services/workspaceStateService';

export interface UseWorkbenchLayoutOptions {
  onOpenTab?: (tabId: string, title: string) => void;
}

export function useWorkbenchLayout(options: UseWorkbenchLayoutOptions = {}) {
  const { onOpenTab } = options;

  // Synchronously load saved workbench layout for instant, zero-flicker restoration
  const initialLayout = useRef<WorkbenchLayoutState>(
    loadWorkbenchLayout(),
  ).current;

  // Panel Visibilities
  const [isActivityBarVisible, setIsActivityBarVisible] = useState(
    initialLayout.isActivityBarVisible,
  );
  const [isPrimarySidebarOpen, setIsPrimarySidebarOpen] = useState(
    initialLayout.isPrimarySidebarOpen,
  );
  const [isSecondarySidebarOpen, setIsSecondarySidebarOpen] = useState(
    initialLayout.isSecondarySidebarOpen,
  );
  const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(
    initialLayout.isBottomPanelOpen,
  );
  const [isBottomPanelMaximized, setIsBottomPanelMaximized] = useState(
    initialLayout.isBottomPanelMaximized,
  );
  const [bottomPanelTab, setBottomPanelTab] = useState<'output' | 'grid'>(
    'output',
  );

  // Active Navigation
  const [activeActivityItem, setActiveActivityItem] = useState<ActivityBarItem>(
    initialLayout.activeActivityItem,
  );

  // Resizable Dimensions
  const [primaryWidth, setPrimaryWidth] = useState(initialLayout.primaryWidth);
  const [secondaryWidth, setSecondaryWidth] = useState(
    initialLayout.secondaryWidth,
  );
  const [panelHeight, setPanelHeight] = useState(initialLayout.panelHeight);
  const [isSecondaryMaximized, setIsSecondaryMaximized] = useState(
    initialLayout.isSecondaryMaximized,
  );

  // Dragging states
  const isDraggingPrimary = useRef(false);
  const isDraggingSecondary = useRef(false);
  const isDraggingPanel = useRef(false);
  const skipNextPersistRef = useRef(false);

  useEffect(() => {
    const applyLayout = (saved?: Partial<WorkbenchLayoutState> | null) => {
      const next = saved
        ? ({ ...DEFAULT_WORKBENCH_LAYOUT, ...saved } as WorkbenchLayoutState)
        : { ...DEFAULT_WORKBENCH_LAYOUT };
      skipNextPersistRef.current = true;
      setIsActivityBarVisible(next.isActivityBarVisible);
      setIsPrimarySidebarOpen(next.isPrimarySidebarOpen);
      setIsSecondarySidebarOpen(next.isSecondarySidebarOpen);
      setIsBottomPanelOpen(next.isBottomPanelOpen);
      setIsBottomPanelMaximized(next.isBottomPanelMaximized);
      setIsSecondaryMaximized(next.isSecondaryMaximized);
      setActiveActivityItem(next.activeActivityItem);
      setPrimaryWidth(next.primaryWidth);
      setSecondaryWidth(next.secondaryWidth);
      setPanelHeight(next.panelHeight);
    };
    const restore = (event: Event) => {
      const state = (
        event as CustomEvent<{
          workbenchLayout?: Partial<WorkbenchLayoutState> | null;
        }>
      ).detail;
      applyLayout(state?.workbenchLayout ?? null);
    };
    const clear = () => {
      applyLayout(null);
    };
    window.addEventListener(WORKSPACE_STATE_RESTORED_EVENT, restore);
    window.addEventListener(WORKSPACE_STATE_CLEARED_EVENT, clear);
    return () => {
      window.removeEventListener(WORKSPACE_STATE_RESTORED_EVENT, restore);
      window.removeEventListener(WORKSPACE_STATE_CLEARED_EVENT, clear);
    };
  }, []);

  // Toggle Primary Sidebar (Full -> Slim -> Hidden -> Full)
  const handleTogglePrimarySidebar = useCallback(() => {
    if (isPrimarySidebarOpen) {
      setIsPrimarySidebarOpen(false);
    } else if (isActivityBarVisible) {
      setIsActivityBarVisible(false);
    } else {
      setIsActivityBarVisible(true);
      setIsPrimarySidebarOpen(true);
    }
  }, [isActivityBarVisible, isPrimarySidebarOpen]);

  const handleSelectActivityItem = useCallback(
    (item: ActivityBarItem) => {
      if (item === 'paper-search') {
        onOpenTab?.('search-import', 'Search & Import');
        setActiveActivityItem('paper-search');
        setIsPrimarySidebarOpen(true);
        setIsActivityBarVisible(true);
        return;
      }

      if (item === 'data-grid') {
        onOpenTab?.('data-grid', 'Data Grid');
        if (activeActivityItem === 'data-grid' && isPrimarySidebarOpen) {
          setIsPrimarySidebarOpen(false);
        } else {
          setActiveActivityItem('data-grid');
          setIsPrimarySidebarOpen(true);
          setIsActivityBarVisible(true);
        }
        return;
      }

      if (activeActivityItem === item && isPrimarySidebarOpen) {
        setIsPrimarySidebarOpen(false);
      } else {
        setActiveActivityItem(item);
        setIsPrimarySidebarOpen(true);
        setIsActivityBarVisible(true);
      }
    },
    [activeActivityItem, isPrimarySidebarOpen, onOpenTab],
  );

  // Debounced auto-save of workbench layout
  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const nextLayout = {
        isActivityBarVisible,
        isPrimarySidebarOpen,
        isSecondarySidebarOpen,
        isBottomPanelOpen,
        isBottomPanelMaximized,
        isSecondaryMaximized,
        activeActivityItem,
        primaryWidth,
        secondaryWidth,
        panelHeight,
      };
      saveWorkbenchLayout(nextLayout);
      void savePortableSection('workbenchLayout', nextLayout).catch(
        (e: unknown) => console.warn('Failed to persist workspace layout:', e),
      );
    }, 200);

    return () => clearTimeout(timer);
  }, [
    isActivityBarVisible,
    isPrimarySidebarOpen,
    isSecondarySidebarOpen,
    isBottomPanelOpen,
    isBottomPanelMaximized,
    isSecondaryMaximized,
    activeActivityItem,
    primaryWidth,
    secondaryWidth,
    panelHeight,
  ]);

  // Mouse drag resize event listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingPrimary.current) {
        const newWidth = Math.max(170, Math.min(600, e.clientX - 48));
        setPrimaryWidth(newWidth);
      }
      if (isDraggingSecondary.current) {
        const leftTileWidth = isActivityBarVisible
          ? isPrimarySidebarOpen
            ? 48 + primaryWidth
            : 48
          : 0;
        const maxAllowed = Math.max(
          260,
          window.innerWidth - leftTileWidth - 30,
        );
        const newWidth = Math.max(
          220,
          Math.min(maxAllowed, window.innerWidth - e.clientX),
        );
        setSecondaryWidth(newWidth);
      }
      if (isDraggingPanel.current) {
        const newHeight = Math.max(
          80,
          Math.min(
            window.innerHeight - 150,
            window.innerHeight - e.clientY - 22,
          ),
        );
        setPanelHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      isDraggingPrimary.current = false;
      isDraggingSecondary.current = false;
      isDraggingPanel.current = false;
      document.body.classList.remove('cursor-col-resize', 'cursor-row-resize');
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isActivityBarVisible, isPrimarySidebarOpen, primaryWidth]);

  // Keyboard Shortcuts (standard VS Code keybindings)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+B / Cmd+B -> Toggle Primary Sidebar
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'b' &&
        !e.altKey
      ) {
        e.preventDefault();
        handleTogglePrimarySidebar();
      }
      // Ctrl+J / Cmd+J -> Toggle Bottom Panel
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setIsBottomPanelOpen((prev) => !prev);
      }
      // Ctrl+Alt+B -> Toggle Secondary Sidebar
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && e.altKey) {
        e.preventDefault();
        setIsSecondarySidebarOpen((prev) => !prev);
      }
      // Ctrl+Alt+M -> Toggle Maximize Secondary Sidebar
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsSecondaryMaximized((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleTogglePrimarySidebar]);

  // Global Event Listener for Workbench Navigation (via Agent ui_navigate or internal shortcuts)
  useEffect(() => {
    const handleWorkbenchNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<{ target: string }>;
      const target = customEvent.detail?.target;
      if (!target) return;

      switch (target) {
        case 'bottom_data_grid':
          setIsBottomPanelOpen(true);
          setBottomPanelTab('grid');
          window.dispatchEvent(
            new CustomEvent('litsift-bottom-panel-tab', {
              detail: { tab: 'grid' },
            }),
          );
          break;
        case 'bottom_output':
          setIsBottomPanelOpen(true);
          setBottomPanelTab('output');
          window.dispatchEvent(
            new CustomEvent('litsift-bottom-panel-tab', {
              detail: { tab: 'output' },
            }),
          );
          break;
        case 'full_data_grid':
          handleSelectActivityItem('data-grid');
          break;
        case 'search_sidebar':
          handleSelectActivityItem('paper-search');
          break;
        case 'papers_sidebar':
          handleSelectActivityItem('explorer');
          break;
        case 'close_bottom_panel':
          setIsBottomPanelOpen(false);
          break;
        case 'toggle_primary_sidebar':
          handleTogglePrimarySidebar();
          break;
        case 'chat_sidebar':
          setIsSecondarySidebarOpen(true);
          break;
      }
    };

    window.addEventListener(
      'litsift-workbench-navigate',
      handleWorkbenchNavigate,
    );
    return () => {
      window.removeEventListener(
        'litsift-workbench-navigate',
        handleWorkbenchNavigate,
      );
    };
  }, [handleSelectActivityItem, handleTogglePrimarySidebar]);

  return {
    isActivityBarVisible,
    setIsActivityBarVisible,
    isPrimarySidebarOpen,
    setIsPrimarySidebarOpen,
    isSecondarySidebarOpen,
    setIsSecondarySidebarOpen,
    isBottomPanelOpen,
    setIsBottomPanelOpen,
    isBottomPanelMaximized,
    setIsBottomPanelMaximized,
    isSecondaryMaximized,
    setIsSecondaryMaximized,
    bottomPanelTab,
    setBottomPanelTab,
    activeActivityItem,
    setActiveActivityItem,
    primaryWidth,
    setPrimaryWidth,
    secondaryWidth,
    setSecondaryWidth,
    panelHeight,
    setPanelHeight,
    isDraggingPrimary,
    isDraggingSecondary,
    isDraggingPanel,
    handleTogglePrimarySidebar,
    handleSelectActivityItem,
  };
}
