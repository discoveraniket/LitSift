import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  createInitialWorkbenchState,
  isPrimarySideBarVisible,
  workbenchStateReducer,
  type WorkbenchMaximizedPane,
  type WorkbenchRegion,
  type WorkbenchState,
  type WorkbenchStateAction,
} from '@discoveraniket/workbench-ui';
import type { ActivityBarItem } from '../types/layout';
import { subscribeWorkbenchCommands } from '../services/workbenchCommandService';
import {
  DEFAULT_WORKBENCH_LAYOUT,
  loadWorkbenchLayout,
  normalizeActivityBarItem,
  saveWorkbenchLayout,
  type WorkbenchLayoutState,
} from '../utils/sessionManager';
import {
  savePortableSection,
  WORKSPACE_STATE_CLEARED_EVENT,
  WORKSPACE_STATE_RESTORED_EVENT,
} from '../services/workspaceStateService';

export interface LitSiftLayoutState {
  shell: WorkbenchState;
  isActivityBarVisible: boolean;
}

export type LitSiftLayoutAction =
  | WorkbenchStateAction
  | { type: 'togglePrimaryCycle' }
  | { type: 'revealEditorArea' }
  | { type: 'ensureExplorerVisible' }
  | { type: 'hydrate'; layout: WorkbenchLayoutState };

function isPrimaryOccluded(shell: WorkbenchState): boolean {
  return (
    shell.maximizedPane === 'editorArea' ||
    (shell.maximizedPane === 'secondarySideBar' &&
      shell.showSecondarySideBar) ||
    (shell.bottomPanelPosition === 'full' &&
      shell.maximizedPane === 'bottomPanel' &&
      shell.showBottomPanel)
  );
}

function toLitSiftLayoutState(
  layout: WorkbenchLayoutState,
): LitSiftLayoutState {
  return {
    shell: createInitialWorkbenchState({
      activeViewId: normalizeActivityBarItem(layout.activeActivityItem),
      showPrimarySideBar: layout.isPrimarySidebarOpen,
      showBottomPanel: layout.isBottomPanelOpen,
      showSecondarySideBar: layout.isSecondarySidebarOpen,
      bottomPanelPosition: 'full',
      maximizedPane: null,
    }),
    isActivityBarVisible: layout.isActivityBarVisible,
  };
}

function toPersistedLayout(state: LitSiftLayoutState): WorkbenchLayoutState {
  return {
    isActivityBarVisible: state.isActivityBarVisible,
    isPrimarySidebarOpen: state.shell.showPrimarySideBar,
    isSecondarySidebarOpen: state.shell.showSecondarySideBar,
    isBottomPanelOpen: state.shell.showBottomPanel,
    activeActivityItem: normalizeActivityBarItem(state.shell.activeViewId),
  };
}

/**
 * Pure reducer layering LitSift's 3-state primary sidebar cycle (`Full -> Slim -> Hidden -> Full`),
 * editor reveal, and hydration onto `@discoveraniket/workbench-ui`'s `workbenchStateReducer`.
 */
export function litSiftLayoutReducer(
  state: LitSiftLayoutState,
  action: LitSiftLayoutAction,
): LitSiftLayoutState {
  switch (action.type) {
    case 'hydrate':
      return toLitSiftLayoutState(action.layout);

    case 'togglePrimaryCycle': {
      // Full -> Slim (collapse primary sidebar, keep activity bar)
      if (isPrimarySideBarVisible(state.shell)) {
        return {
          shell: workbenchStateReducer(state.shell, {
            type: 'toggleRegion',
            region: 'primary',
          }),
          isActivityBarVisible: true,
        };
      }
      // Occluded by a maximized pane -> exit maximize and restore Full
      if (isPrimaryOccluded(state.shell)) {
        return {
          shell: workbenchStateReducer(state.shell, {
            type: 'toggleRegion',
            region: 'primary',
          }),
          isActivityBarVisible: true,
        };
      }
      // Slim -> Hidden
      if (state.isActivityBarVisible) {
        return { ...state, isActivityBarVisible: false };
      }
      // Hidden -> Full
      return {
        shell: workbenchStateReducer(state.shell, {
          type: 'toggleRegion',
          region: 'primary',
        }),
        isActivityBarVisible: true,
      };
    }

    case 'revealEditorArea': {
      if (
        state.shell.maximizedPane === 'bottomPanel' ||
        state.shell.maximizedPane === 'secondarySideBar'
      ) {
        return {
          ...state,
          shell: workbenchStateReducer(state.shell, {
            type: 'toggleMaximize',
            pane: null,
          }),
        };
      }
      return state;
    }

    case 'ensureExplorerVisible': {
      const nextShell: WorkbenchState = {
        ...state.shell,
        activeViewId: 'explorer',
        showPrimarySideBar: true,
        maximizedPane: isPrimaryOccluded(state.shell)
          ? null
          : state.shell.maximizedPane,
      };
      return {
        shell: nextShell,
        isActivityBarVisible: true,
      };
    }

    default: {
      const nextShell = workbenchStateReducer(state.shell, action);
      const nextActivityBarVisible = nextShell.showPrimarySideBar
        ? true
        : state.isActivityBarVisible;
      if (
        nextShell === state.shell &&
        nextActivityBarVisible === state.isActivityBarVisible
      ) {
        return state;
      }
      return {
        shell: nextShell,
        isActivityBarVisible: nextActivityBarVisible,
      };
    }
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export interface UseWorkbenchLayoutOptions {
  onOpenTab?: (tabId: string, title: string) => void;
}

export function useWorkbenchLayout(options: UseWorkbenchLayoutOptions = {}) {
  const { onOpenTab } = options;
  const onOpenTabRef = useRef(onOpenTab);
  onOpenTabRef.current = onOpenTab;

  const [state, dispatch] = useReducer(litSiftLayoutReducer, undefined, () =>
    toLitSiftLayoutState(loadWorkbenchLayout()),
  );
  const [bottomPanelTab, setBottomPanelTab] = useState<'output' | 'grid'>(
    'output',
  );

  const skipNextPersistRef = useRef(false);

  useEffect(() => {
    const applyLayout = (saved?: Partial<WorkbenchLayoutState> | null) => {
      const next: WorkbenchLayoutState = {
        isActivityBarVisible:
          typeof saved?.isActivityBarVisible === 'boolean'
            ? saved.isActivityBarVisible
            : DEFAULT_WORKBENCH_LAYOUT.isActivityBarVisible,
        isPrimarySidebarOpen:
          typeof saved?.isPrimarySidebarOpen === 'boolean'
            ? saved.isPrimarySidebarOpen
            : DEFAULT_WORKBENCH_LAYOUT.isPrimarySidebarOpen,
        isSecondarySidebarOpen:
          typeof saved?.isSecondarySidebarOpen === 'boolean'
            ? saved.isSecondarySidebarOpen
            : DEFAULT_WORKBENCH_LAYOUT.isSecondarySidebarOpen,
        isBottomPanelOpen:
          typeof saved?.isBottomPanelOpen === 'boolean'
            ? saved.isBottomPanelOpen
            : DEFAULT_WORKBENCH_LAYOUT.isBottomPanelOpen,
        activeActivityItem: normalizeActivityBarItem(saved?.activeActivityItem),
      };
      skipNextPersistRef.current = true;
      dispatch({ type: 'hydrate', layout: next });
    };
    const restore = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          workbenchLayout?: Partial<WorkbenchLayoutState> | null;
        }>
      ).detail;
      applyLayout(detail?.workbenchLayout ?? null);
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

  const togglePrimarySidebar = useCallback(() => {
    dispatch({ type: 'togglePrimaryCycle' });
  }, []);

  const toggleRegion = useCallback((region: WorkbenchRegion) => {
    if (region === 'primary') {
      dispatch({ type: 'togglePrimaryCycle' });
      return;
    }
    dispatch({ type: 'toggleRegion', region });
  }, []);

  const closeRegion = useCallback((region: WorkbenchRegion) => {
    dispatch({ type: 'closeRegion', region });
  }, []);

  const toggleMaximize = useCallback((pane: WorkbenchMaximizedPane) => {
    dispatch({ type: 'toggleMaximize', pane });
  }, []);

  const setCollapseState = useCallback(
    (region: WorkbenchRegion, collapsed: boolean) => {
      dispatch({ type: 'setCollapseState', region, collapsed });
    },
    [],
  );

  const revealEditorArea = useCallback(() => {
    dispatch({ type: 'revealEditorArea' });
  }, []);

  const ensureExplorerVisible = useCallback(() => {
    dispatch({ type: 'ensureExplorerVisible' });
  }, []);

  const selectActivityView = useCallback((item: ActivityBarItem) => {
    if (item === 'paper-search') {
      onOpenTabRef.current?.('search-import', 'Search & Import');
    } else if (item === 'data-grid') {
      onOpenTabRef.current?.('data-grid', 'Data Grid');
    }
    dispatch({ type: 'selectActivityView', viewId: item });
  }, []);

  // Debounced auto-save of workbench layout (maximizedPane is never persisted)
  useEffect(() => {
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const nextLayout = toPersistedLayout(state);
      saveWorkbenchLayout(nextLayout);
      void savePortableSection('workbenchLayout', { ...nextLayout }).catch(
        (e: unknown) => console.warn('Failed to persist workspace layout:', e),
      );
    }, 200);

    return () => clearTimeout(timer);
  }, [state]);

  // Keyboard shortcuts (standard VS Code keybindings + LitSift Ctrl+Alt+M)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isEditableTarget(e.target)) return;
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey) return;

      const key = e.key.toLowerCase();
      if (key === 'b' && !e.altKey) {
        e.preventDefault();
        togglePrimarySidebar();
      } else if (key === 'b' && e.altKey) {
        e.preventDefault();
        toggleRegion('secondary');
      } else if (key === 'j' && !e.altKey) {
        e.preventDefault();
        toggleRegion('bottom');
      } else if (key === 'm' && e.altKey) {
        e.preventDefault();
        toggleMaximize('secondarySideBar');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleMaximize, togglePrimarySidebar, toggleRegion]);

  // Typed workbench command listener for navigation (Agent ui_navigate & internal controls)
  useEffect(() => {
    return subscribeWorkbenchCommands((command) => {
      if (command.type !== 'navigate') return;

      switch (command.target) {
        case 'bottom_data_grid':
          setBottomPanelTab('grid');
          if (!state.shell.showBottomPanel) {
            toggleRegion('bottom');
          }
          break;
        case 'bottom_output':
          setBottomPanelTab('output');
          if (!state.shell.showBottomPanel) {
            toggleRegion('bottom');
          }
          break;
        case 'full_data_grid':
          selectActivityView('data-grid');
          break;
        case 'search_sidebar':
          selectActivityView('paper-search');
          break;
        case 'papers_sidebar':
          selectActivityView('explorer');
          break;
        case 'close_bottom_panel':
          closeRegion('bottom');
          break;
        case 'toggle_primary_sidebar':
          togglePrimarySidebar();
          break;
        case 'chat_sidebar':
          if (!state.shell.showSecondarySideBar) {
            toggleRegion('secondary');
          }
          break;
      }
    });
  }, [
    closeRegion,
    selectActivityView,
    state.shell.showBottomPanel,
    state.shell.showSecondarySideBar,
    togglePrimarySidebar,
    toggleRegion,
  ]);

  return {
    isActivityBarVisible: state.isActivityBarVisible,
    isPrimarySidebarOpen: state.shell.showPrimarySideBar,
    isPrimarySideBarVisible: isPrimarySideBarVisible(state.shell),
    isSecondarySidebarOpen: state.shell.showSecondarySideBar,
    isBottomPanelOpen: state.shell.showBottomPanel,
    maximizedPane: state.shell.maximizedPane,
    activeActivityItem: normalizeActivityBarItem(state.shell.activeViewId),
    bottomPanelTab,
    setBottomPanelTab,
    togglePrimarySidebar,
    toggleRegion,
    closeRegion,
    toggleMaximize,
    setCollapseState,
    revealEditorArea,
    ensureExplorerVisible,
    selectActivityView,
  };
}
