import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyPortableWorkspaceState,
  clearActiveBrowserWorkspaceState,
  flushPortableWorkspaceWrites,
  isPortableState,
  reconcileGridWithCsv,
  WORKSPACE_STATE_CLEARED_EVENT,
  WORKSPACE_STATE_RESTORED_EVENT,
  type PortableWorkspaceState,
} from '../src/services/workspaceStateService';
import {
  STORAGE_KEY,
  type ActiveGridState,
} from '../src/services/gridStateService';
import { createMemoryStorage } from './helpers/memoryStorage';

const originalGrid: ActiveGridState = {
  title: 'results.csv',
  filePath: 'results.csv',
  columns: [
    { id: 'old_title', name: 'Title', type: 'text' },
    { id: 'old_result', name: 'Result', type: 'text' },
  ],
  rows: [
    {
      id: 'row-a',
      old_title: 'Paper A',
      old_result: 'Positive',
      _provenance: {
        old_result: {
          fileBase: 'paper-a',
          columnName: 'Result',
          quote: { exact: 'The treatment increased survival.' },
          pageNumber: 4,
        },
      },
    },
    { id: 'row-b', old_title: 'Paper B', old_result: 'Negative' },
  ],
};

describe('portable workspace state', () => {
  it('validates supported state and rejects malformed or unsupported state', () => {
    const valid: PortableWorkspaceState = {
      version: 1,
      migratedAt: 123,
      grid: originalGrid,
      triage: {},
      chatSessions: [],
      activeChatSessionId: null,
      workbenchLayout: null,
      workspaceSession: null,
      readerFormat: null,
      settings: {},
    };

    expect(isPortableState(valid)).toBe(true);
    expect(isPortableState({ ...valid, version: 2 })).toBe(false);
    expect(
      isPortableState({ ...valid, grid: { columns: [], rows: null } }),
    ).toBe(false);
    expect(isPortableState(null)).toBe(false);
  });

  it('uses CSV values and maps matching provenance by column name', () => {
    const restored = reconcileGridWithCsv(
      originalGrid,
      'Title,Result\nPaper A,Positive\nPaper B,Negative\nPaper C,Unknown',
      'results.csv',
    );

    expect(restored.rows).toHaveLength(3);
    expect(restored.rows[0].id).not.toBe('row-a');
    expect(restored.rows[0]._provenance?.col_1_Result).toEqual(
      originalGrid.rows[0]._provenance?.old_result,
    );
    expect(restored.rows[1]._provenance).toBeUndefined();
    expect(restored.rows[2]._provenance).toBeUndefined();
    expect(restored.columns.map((column) => column.name)).toEqual([
      'Title',
      'Result',
    ]);
  });

  it('keeps the browser grid when the CSV has no tabular schema', () => {
    expect(reconcileGridWithCsv(originalGrid, '', 'empty.csv')).toBe(
      originalGrid,
    );
  });
});

describe('workspace switching state isolation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clears absent optional keys and empty grids when applying a target workspace', () => {
    const storage = createMemoryStorage();
    const dispatched: string[] = [];
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      dispatchEvent: (event: Event) => {
        dispatched.push(event.type);
        return true;
      },
    });

    // Seed leftover values from Workspace A
    storage.setItem(STORAGE_KEY, JSON.stringify(originalGrid));
    storage.setItem('litsift_active_session_id_v1', 'session-a');
    storage.setItem(
      'litsift_workbench_layout',
      JSON.stringify({ isPrimarySidebarOpen: false }),
    );
    storage.setItem(
      'litsift_session_ws-b',
      JSON.stringify({ activeTabId: 'stale' }),
    );
    storage.setItem('litsift_preferred_reader_format', 'reading');

    const emptyTargetState: PortableWorkspaceState = {
      version: 1,
      migratedAt: 456,
      grid: { title: 'Untitled Grid.csv', columns: [], rows: [] },
      triage: {},
      chatSessions: [],
      activeChatSessionId: null,
      workbenchLayout: null,
      workspaceSession: null,
      readerFormat: null,
      settings: {},
    };

    applyPortableWorkspaceState(emptyTargetState, 'ws-b');

    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(storage.getItem('litsift_active_session_id_v1')).toBeNull();
    expect(storage.getItem('litsift_workbench_layout')).toBeNull();
    expect(storage.getItem('litsift_session_ws-b')).toBeNull();
    expect(storage.getItem('litsift_preferred_reader_format')).toBeNull();
    expect(storage.getItem('litsift_chat_sessions_v1')).toBe('[]');
    expect(dispatched).toContain('litsift-grid-state-changed');
    expect(dispatched).toContain(WORKSPACE_STATE_RESTORED_EVENT);
  });

  it('clears workspace-scoped keys on close while preserving API keys and model presets', () => {
    const storage = createMemoryStorage();
    const dispatched: string[] = [];
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', {
      dispatchEvent: (event: Event) => {
        dispatched.push(event.type);
        return true;
      },
    });

    storage.setItem(STORAGE_KEY, JSON.stringify(originalGrid));
    storage.setItem('litsift_chat_sessions_v1', '[{"id":"s1"}]');
    storage.setItem('litsift_active_session_id_v1', 's1');
    storage.setItem(
      'litsift_workbench_layout',
      '{"isPrimarySidebarOpen":true}',
    );
    storage.setItem('litsift_preferred_reader_format', 'pdf');
    storage.setItem('litsift_active_workspace_id', 'ws-a');
    storage.setItem('litsift_triage_ws-a', '{"paper":"done"}');
    storage.setItem('litsift_session_ws-a', '{"openTabs":[]}');
    storage.setItem('litsift_gemini_api_key', 'keep-me');
    storage.setItem('litsift_saved_model_presets_v3', '[{"id":"p1"}]');

    clearActiveBrowserWorkspaceState();

    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(storage.getItem('litsift_chat_sessions_v1')).toBeNull();
    expect(storage.getItem('litsift_active_session_id_v1')).toBeNull();
    expect(storage.getItem('litsift_workbench_layout')).toBeNull();
    expect(storage.getItem('litsift_preferred_reader_format')).toBeNull();
    expect(storage.getItem('litsift_active_workspace_id')).toBeNull();
    expect(storage.getItem('litsift_triage_ws-a')).toBeNull();
    expect(storage.getItem('litsift_session_ws-a')).toBeNull();
    expect(storage.getItem('litsift_gemini_api_key')).toBe('keep-me');
    expect(storage.getItem('litsift_saved_model_presets_v3')).toBe(
      '[{"id":"p1"}]',
    );
    expect(dispatched).toContain('litsift-grid-state-changed');
    expect(dispatched).toContain(WORKSPACE_STATE_CLEARED_EVENT);
  });

  it('flushPortableWorkspaceWrites resolves cleanly', async () => {
    await expect(flushPortableWorkspaceWrites()).resolves.toBeUndefined();
  });
});
