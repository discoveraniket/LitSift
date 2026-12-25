import { describe, expect, it } from 'vitest';
import { deleteWorkspaceData } from '../src/services/workspaceDeletionService';

function createMockRoot(
  initialEntries: string[],
  options?: { permission?: PermissionState; failOn?: Set<string> },
): {
  handle: FileSystemDirectoryHandle;
  remaining: () => string[];
} {
  const entries = new Set(initialEntries);
  const handle = {
    kind: 'directory',
    name: 'my-workspace',
    queryPermission: async () => options?.permission ?? 'granted',
    requestPermission: async () => options?.permission ?? 'granted',
    async *entries() {
      for (const name of Array.from(entries)) {
        yield [name, { kind: name.includes('.') ? 'file' : 'directory', name }];
      }
    },
    async removeEntry(name: string) {
      if (options?.failOn?.has(name)) {
        throw new Error('EBUSY');
      }
      if (!entries.delete(name)) {
        throw Object.assign(new Error(name), { name: 'NotFoundError' });
      }
    },
  } as unknown as FileSystemDirectoryHandle;

  return {
    handle,
    remaining: () => Array.from(entries).sort(),
  };
}

describe('deleteWorkspaceData', () => {
  it('removes only litsift.json and .litsift in data_only mode and preserves user files', async () => {
    const fs = createMockRoot([
      'litsift.json',
      '.litsift',
      'paper.pdf',
      'notes.md',
      'results.csv',
    ]);

    const result = await deleteWorkspaceData(fs.handle, 'ws-1', 'data_only', {
      skipBrowserCleanup: true,
    });

    expect(result.mode).toBe('data_only');
    expect(result.removedEntries).toEqual(['litsift.json', '.litsift']);
    expect(fs.remaining()).toEqual(['notes.md', 'paper.pdf', 'results.csv']);
  });

  it('removes every file and folder inside workspace in all_contents mode', async () => {
    const fs = createMockRoot([
      'litsift.json',
      '.litsift',
      'papers',
      'paper.pdf',
      'results.csv',
    ]);

    const result = await deleteWorkspaceData(
      fs.handle,
      'ws-2',
      'all_contents',
      { skipBrowserCleanup: true },
    );

    expect(result.removedEntries).toHaveLength(5);
    expect(fs.remaining()).toEqual([]);
  });

  it('throws and leaves all entries intact when write permission is denied', async () => {
    const fs = createMockRoot(['litsift.json', '.litsift', 'paper.pdf'], {
      permission: 'denied',
    });

    await expect(
      deleteWorkspaceData(fs.handle, 'ws-3', 'all_contents', {
        skipBrowserCleanup: true,
      }),
    ).rejects.toThrow(/write permission/i);
    expect(fs.remaining()).toEqual(['.litsift', 'litsift.json', 'paper.pdf']);
  });

  it('surfaces entry removal failures instead of silently succeeding', async () => {
    const fs = createMockRoot(['litsift.json', '.litsift', 'locked.pdf'], {
      failOn: new Set(['locked.pdf']),
    });

    await expect(
      deleteWorkspaceData(fs.handle, 'ws-4', 'all_contents', {
        skipBrowserCleanup: true,
      }),
    ).rejects.toThrow(/locked\.pdf/);
    expect(fs.remaining()).toEqual(['locked.pdf']);
  });
});
