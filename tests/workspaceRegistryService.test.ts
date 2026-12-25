import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceRecord } from '../src/services/db';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  formatRelativeWorkspaceTime,
  getReconnectCandidate,
  isMissingDirectoryError,
  listRecentWorkspaces,
  removeWorkspaceRecord,
  upsertWorkspaceRecord,
  type WorkspaceRegistryStore,
} from '../src/services/workspaceRegistryService';
import { createMemoryStorage } from './helpers/memoryStorage';

function createFakeStore(initial: WorkspaceRecord[] = []) {
  const records = new Map(initial.map((item) => [item.id, item]));
  const store: WorkspaceRegistryStore = {
    async list(limit: number) {
      return [...records.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, limit);
    },
    async get(id: string) {
      return records.get(id);
    },
    async put(record: WorkspaceRecord) {
      records.set(record.id, record);
    },
    async delete(id: string) {
      records.delete(id);
    },
  };
  return { store, records };
}

describe('workspaceRegistryService', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists recent workspaces ordered by updatedAt descending and respects limit', async () => {
    const { store } = createFakeStore([
      {
        id: 'ws-1',
        name: 'Old',
        folderName: 'old',
        createdAt: 1,
        updatedAt: 10,
      },
      {
        id: 'ws-3',
        name: 'New',
        folderName: 'new',
        createdAt: 3,
        updatedAt: 30,
      },
      {
        id: 'ws-2',
        name: 'Mid',
        folderName: 'mid',
        createdAt: 2,
        updatedAt: 20,
      },
    ]);

    const recent = await listRecentWorkspaces(2, store);
    expect(recent.map((r) => r.id)).toEqual(['ws-3', 'ws-2']);
  });

  it('upserts and removes records, clearing active workspace key when matched', async () => {
    const { store, records } = createFakeStore();
    await upsertWorkspaceRecord(
      {
        id: 'ws-a',
        name: 'Alpha',
        folderName: 'alpha',
        createdAt: 1,
        updatedAt: 100,
      },
      store,
    );
    expect(records.has('ws-a')).toBe(true);

    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, 'ws-a');
    await removeWorkspaceRecord('ws-a', store);

    expect(records.has('ws-a')).toBe(false);
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeNull();
  });

  it('preserves active workspace key when removing a different recent entry', async () => {
    const { store } = createFakeStore([
      {
        id: 'ws-a',
        name: 'Alpha',
        folderName: 'alpha',
        createdAt: 1,
        updatedAt: 100,
      },
      {
        id: 'ws-b',
        name: 'Beta',
        folderName: 'beta',
        createdAt: 2,
        updatedAt: 200,
      },
    ]);
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, 'ws-a');

    await removeWorkspaceRecord('ws-b', store);
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBe('ws-a');
  });

  it('returns reconnect candidate only when handle lacks silent permission', async () => {
    const fakeHandle = {
      kind: 'directory',
      name: 'alpha',
    } as FileSystemDirectoryHandle;
    const { store } = createFakeStore([
      {
        id: 'ws-a',
        name: 'Alpha',
        folderName: 'alpha',
        createdAt: 1,
        updatedAt: 100,
        handle: fakeHandle,
      },
    ]);

    const needsReconnect = await getReconnectCandidate(
      'ws-a',
      store,
      async () => false,
    );
    expect(needsReconnect?.id).toBe('ws-a');

    const alreadyGranted = await getReconnectCandidate(
      'ws-a',
      store,
      async () => true,
    );
    expect(alreadyGranted).toBeNull();

    const none = await getReconnectCandidate(null, store, async () => false);
    expect(none).toBeNull();
  });

  it('detects NotFoundError reliably', () => {
    expect(
      isMissingDirectoryError(new DOMException('missing', 'NotFoundError')),
    ).toBe(true);
    expect(
      isMissingDirectoryError(new DOMException('denied', 'NotAllowedError')),
    ).toBe(false);
    expect(isMissingDirectoryError(new Error('other'))).toBe(false);
    expect(isMissingDirectoryError(null)).toBe(false);
  });

  it('formats relative timestamps cleanly', () => {
    const now = 1_000_000_000;
    expect(formatRelativeWorkspaceTime(now - 5_000, now)).toBe('Just now');
    expect(formatRelativeWorkspaceTime(now - 5 * 60_000, now)).toBe('5m ago');
    expect(formatRelativeWorkspaceTime(now - 3 * 3_600_000, now)).toBe(
      '3h ago',
    );
    expect(formatRelativeWorkspaceTime(now - 4 * 86_400_000, now)).toBe(
      '4d ago',
    );
  });
});
