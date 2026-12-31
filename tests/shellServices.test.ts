import {
  createInitialWorkbenchState,
  isPrimarySideBarVisible,
} from '@discoveraniket/workbench-ui';
import { describe, expect, it, vi } from 'vitest';
import {
  litSiftLayoutReducer,
  type LitSiftLayoutState,
} from '../src/hooks/useWorkbenchLayout';
import {
  setStatusBarMessage,
  subscribeStatusMessages,
} from '../src/services/statusService';
import {
  dispatchWorkbenchCommand,
  navigateWorkbench,
  openWorkbenchSettings,
  subscribeWorkbenchCommands,
} from '../src/services/workbenchCommandService';
import { buildEditorTabViewModels } from '../src/shell/tabs';
import { normalizeActivityBarItem } from '../src/utils/sessionManager';

describe('statusService', () => {
  it('delivers typed notifications and supports numeric duration shorthand', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeStatusMessages(listener);

    setStatusBarMessage('Saved', 1500);
    setStatusBarMessage('Checking...', {
      kind: 'loading',
      duration: 0,
      actionTarget: 'output',
    });

    unsubscribe();
    setStatusBarMessage('After unsubscribe');

    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenNthCalledWith(1, {
      message: 'Saved',
      kind: 'success',
      duration: 1500,
      actionTarget: undefined,
    });
    expect(listener).toHaveBeenNthCalledWith(2, {
      message: 'Checking...',
      kind: 'loading',
      duration: 0,
      actionTarget: 'output',
    });
  });
});

describe('workbenchCommandService', () => {
  it('dispatches navigate, open_settings, and raw commands to active subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeWorkbenchCommands(listener);

    navigateWorkbench('full_data_grid');
    openWorkbenchSettings();
    dispatchWorkbenchCommand({ type: 'navigate', target: 'chat_sidebar' });

    unsubscribe();
    navigateWorkbench('papers_sidebar');

    expect(listener).toHaveBeenCalledTimes(3);
    expect(listener).toHaveBeenNthCalledWith(1, {
      type: 'navigate',
      target: 'full_data_grid',
    });
    expect(listener).toHaveBeenNthCalledWith(2, { type: 'open_settings' });
    expect(listener).toHaveBeenNthCalledWith(3, {
      type: 'navigate',
      target: 'chat_sidebar',
    });
  });
});

describe('shellViewModels', () => {
  it('builds editor tab view models for system, grid, paper, and deleted tabs', () => {
    const items = buildEditorTabViewModels(
      [
        { id: 'welcome', title: 'Welcome' },
        { id: 'search-import', title: 'Search & Import' },
        { id: 'settings', title: 'Settings' },
        { id: 'data-grid', title: 'Grid' },
        {
          id: 'p1',
          title: 'smith_2024.md',
          path: 'markdown/smith_2024.md',
          isDirty: true,
        },
        {
          id: 'p2',
          title: 'jones_2023.pdf',
          path: 'papers/jones_2023.pdf',
          isDeletedOnDisk: true,
        },
      ],
      { p1: 'pdf', p2: 'reading' },
      'Systematic Review.csv',
      'reading',
    );

    expect(items).toMatchObject([
      {
        id: 'welcome',
        label: 'Welcome',
        icon: 'brand-logo',
        italic: true,
      },
      {
        id: 'search-import',
        label: 'Search & Import',
        icon: 'search',
        iconTone: 'info',
      },
      {
        id: 'settings',
        label: 'Settings',
        icon: 'settings',
        iconTone: 'info',
      },
      {
        id: 'data-grid',
        label: 'Systematic Review.csv',
        icon: 'table',
        iconTone: 'success',
      },
      {
        id: 'p1',
        label: 'smith_2024.pdf',
        icon: 'file-text',
        iconTone: 'danger',
        dirty: true,
        deleted: false,
      },
      {
        id: 'p2',
        label: 'jones_2023.md',
        icon: 'file',
        iconTone: 'accent',
        deleted: true,
        tooltip: 'jones_2023.md (deleted from disk)',
      },
    ]);
  });

  it('normalizes activeActivityItem strictly to valid union values', () => {
    expect(normalizeActivityBarItem('explorer')).toBe('explorer');
    expect(normalizeActivityBarItem('paper-search')).toBe('paper-search');
    expect(normalizeActivityBarItem('data-grid')).toBe('data-grid');
    expect(normalizeActivityBarItem('pdf-sync')).toBe('pdf-sync');
    expect(normalizeActivityBarItem('unknown')).toBe('explorer');
    expect(normalizeActivityBarItem(undefined)).toBe('explorer');
  });
});

describe('litSiftLayoutReducer', () => {
  const createState = (
    overrides: Partial<LitSiftLayoutState['shell']> = {},
    isActivityBarVisible = true,
  ): LitSiftLayoutState => ({
    shell: createInitialWorkbenchState({
      activeViewId: 'explorer',
      showPrimarySideBar: true,
      showBottomPanel: false,
      showSecondarySideBar: true,
      bottomPanelPosition: 'full',
      maximizedPane: null,
      ...overrides,
    }),
    isActivityBarVisible,
  });

  it('cycles primary sidebar Full -> Slim -> Hidden -> Full', () => {
    const full = createState();
    const slim = litSiftLayoutReducer(full, { type: 'togglePrimaryCycle' });
    expect(slim.shell.showPrimarySideBar).toBe(false);
    expect(slim.isActivityBarVisible).toBe(true);
    expect(isPrimarySideBarVisible(slim.shell)).toBe(false);

    const hidden = litSiftLayoutReducer(slim, { type: 'togglePrimaryCycle' });
    expect(hidden.shell.showPrimarySideBar).toBe(false);
    expect(hidden.isActivityBarVisible).toBe(false);

    const restored = litSiftLayoutReducer(hidden, {
      type: 'togglePrimaryCycle',
    });
    expect(restored.shell.showPrimarySideBar).toBe(true);
    expect(restored.isActivityBarVisible).toBe(true);
    expect(isPrimarySideBarVisible(restored.shell)).toBe(true);
  });

  it('exits maximize and restores primary sidebar when occluded', () => {
    const maxBottom = createState({
      showBottomPanel: true,
      maximizedPane: 'bottomPanel',
    });
    expect(isPrimarySideBarVisible(maxBottom.shell)).toBe(false);

    const revealed = litSiftLayoutReducer(maxBottom, {
      type: 'togglePrimaryCycle',
    });
    expect(revealed.shell.maximizedPane).toBeNull();
    expect(revealed.shell.showPrimarySideBar).toBe(true);
    expect(revealed.isActivityBarVisible).toBe(true);
  });

  it('toggles active Paper Search view closed like other views', () => {
    const active = createState({ activeViewId: 'paper-search' });
    const collapsed = litSiftLayoutReducer(active, {
      type: 'selectActivityView',
      viewId: 'paper-search',
    });
    expect(collapsed.shell.showPrimarySideBar).toBe(false);
    expect(isPrimarySideBarVisible(collapsed.shell)).toBe(false);
  });

  it('clears maximizedPane atomically on closeRegion and drag-collapse', () => {
    const maxBottom = createState({
      showBottomPanel: true,
      maximizedPane: 'bottomPanel',
    });
    const closedBottom = litSiftLayoutReducer(maxBottom, {
      type: 'closeRegion',
      region: 'bottom',
    });
    expect(closedBottom.shell.showBottomPanel).toBe(false);
    expect(closedBottom.shell.maximizedPane).toBeNull();

    const maxSecondary = createState({
      showSecondarySideBar: true,
      maximizedPane: 'secondarySideBar',
    });
    const draggedClosed = litSiftLayoutReducer(maxSecondary, {
      type: 'setCollapseState',
      region: 'secondary',
      collapsed: true,
    });
    expect(draggedClosed.shell.showSecondarySideBar).toBe(false);
    expect(draggedClosed.shell.maximizedPane).toBeNull();
  });

  it('revealEditorArea exits both bottomPanel and secondarySideBar maximization', () => {
    const maxBottom = createState({
      showBottomPanel: true,
      maximizedPane: 'bottomPanel',
    });
    expect(
      litSiftLayoutReducer(maxBottom, { type: 'revealEditorArea' }).shell
        .maximizedPane,
    ).toBeNull();

    const maxSecondary = createState({
      showSecondarySideBar: true,
      maximizedPane: 'secondarySideBar',
    });
    expect(
      litSiftLayoutReducer(maxSecondary, { type: 'revealEditorArea' }).shell
        .maximizedPane,
    ).toBeNull();
  });

  it('hydrate resets maximizedPane to null and normalizes activeActivityItem', () => {
    const maxBottom = createState({
      showBottomPanel: true,
      maximizedPane: 'bottomPanel',
    });
    const hydrated = litSiftLayoutReducer(maxBottom, {
      type: 'hydrate',
      layout: {
        isActivityBarVisible: true,
        isPrimarySidebarOpen: true,
        isSecondarySidebarOpen: false,
        isBottomPanelOpen: true,
        activeActivityItem: 'data-grid',
      },
    });
    expect(hydrated.shell.maximizedPane).toBeNull();
    expect(hydrated.shell.activeViewId).toBe('data-grid');
    expect(hydrated.shell.showSecondarySideBar).toBe(false);
  });
});
