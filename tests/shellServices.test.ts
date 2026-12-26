import { describe, expect, it, vi } from 'vitest';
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
import { normalizeMaximizedPane } from '../src/utils/sessionManager';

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

  it('normalizes maximizedPane strictly to valid union values', () => {
    expect(normalizeMaximizedPane('bottomPanel')).toBe('bottomPanel');
    expect(normalizeMaximizedPane('secondarySideBar')).toBe('secondarySideBar');
    expect(normalizeMaximizedPane('both')).toBeNull();
    expect(normalizeMaximizedPane(undefined)).toBeNull();
  });
});
