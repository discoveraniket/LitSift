import { describe, expect, it } from 'vitest';
import { reconcileWorkspaceWithDisk } from '../src/services/workspaceReconciliationService';
import {
  scanWorkspaceFilesDetailed,
  type WorkspaceManifest,
} from '../src/services/fileSystemService';

type MockFileNode = { kind: 'file'; content: string };
type MockDirNode = { kind: 'directory'; children: Map<string, MockNode> };
type MockNode = MockFileNode | MockDirNode;

function createMemoryFs(
  initialFiles: Record<string, string>,
  options?: { permission?: PermissionState },
): {
  root: FileSystemDirectoryHandle;
  files: () => Record<string, string>;
} {
  const rootNode: MockDirNode = { kind: 'directory', children: new Map() };

  const putFile = (relPath: string, content: string) => {
    const parts = relPath.split('/').filter(Boolean);
    const name = parts.pop();
    if (!name) return;
    let cur: MockDirNode = rootNode;
    for (const part of parts) {
      let next = cur.children.get(part);
      if (!next || next.kind !== 'directory') {
        next = { kind: 'directory', children: new Map() };
        cur.children.set(part, next);
      }
      cur = next;
    }
    cur.children.set(name, { kind: 'file', content });
  };

  for (const [k, v] of Object.entries(initialFiles)) putFile(k, v);

  const notFound = (msg: string) =>
    Object.assign(new Error(msg), { name: 'NotFoundError' });

  const makeFileHandle = (
    name: string,
    node: MockFileNode,
  ): FileSystemFileHandle =>
    ({
      kind: 'file',
      name,
      async getFile() {
        const text = node.content;
        return {
          name,
          size: text.length,
          lastModified: 1,
          text: async () => text,
        } as File;
      },
      async createWritable() {
        let buf = '';
        return {
          write: async (data: string) => {
            buf += String(data);
          },
          close: async () => {
            node.content = buf;
          },
        };
      },
    }) as unknown as FileSystemFileHandle;

  const makeDirHandle = (
    name: string,
    node: MockDirNode,
  ): FileSystemDirectoryHandle =>
    ({
      kind: 'directory',
      name,
      queryPermission: async () => options?.permission ?? 'granted',
      requestPermission: async () => options?.permission ?? 'granted',
      async *entries() {
        for (const [childName, childNode] of node.children.entries()) {
          yield [
            childName,
            childNode.kind === 'directory'
              ? makeDirHandle(childName, childNode)
              : makeFileHandle(childName, childNode),
          ];
        }
      },
      async getDirectoryHandle(childName: string, opts?: { create?: boolean }) {
        const existing = node.children.get(childName);
        if (existing) {
          if (existing.kind !== 'directory') throw notFound(childName);
          return makeDirHandle(childName, existing);
        }
        if (opts?.create) {
          const created: MockDirNode = {
            kind: 'directory',
            children: new Map(),
          };
          node.children.set(childName, created);
          return makeDirHandle(childName, created);
        }
        throw notFound(childName);
      },
      async getFileHandle(childName: string, opts?: { create?: boolean }) {
        const existing = node.children.get(childName);
        if (existing) {
          if (existing.kind !== 'file') throw notFound(childName);
          return makeFileHandle(childName, existing);
        }
        if (opts?.create) {
          const created: MockFileNode = { kind: 'file', content: '' };
          node.children.set(childName, created);
          return makeFileHandle(childName, created);
        }
        throw notFound(childName);
      },
      async removeEntry(childName: string) {
        if (!node.children.delete(childName)) throw notFound(childName);
      },
    }) as unknown as FileSystemDirectoryHandle;

  const collectFiles = (
    node: MockDirNode,
    prefix = '',
  ): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [name, child] of node.children.entries()) {
      const path = prefix ? `${prefix}/${name}` : name;
      if (child.kind === 'file') out[path] = child.content;
      else Object.assign(out, collectFiles(child, path));
    }
    return out;
  };

  return {
    root: makeDirHandle('ws', rootNode),
    files: () => collectFiles(rootNode),
  };
}

describe('workspaceReconciliationService', () => {
  it('prunes missing papers, orphaned .litsift artifacts, stale triage, and dangling activeExtractionTarget while preserving state.json & backups', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-1',
      name: 'Test WS',
      createdAt: 1,
      updatedAt: 1,
      activeExtractionTarget: 'deleted_results.csv',
      papers: {
        'p-alive': {
          id: 'p-alive',
          pdfPath: 'alive.pdf',
          addedAt: 1,
          updatedAt: 1,
        },
        'p-gone': {
          id: 'p-gone',
          pdfPath: 'gone.pdf',
          mdPath: 'markdown/gone.md',
          addedAt: 1,
          updatedAt: 1,
        },
      },
      triage: {
        alive: 'done',
        gone: 'deleted',
        'notes/orphan.txt': 'deleted',
      },
    };

    const fs = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      'alive.pdf': 'pdf-bytes',
      '.litsift/state.json': '{"version":1}',
      '.litsift/backups/state-1.json': '{"version":1}',
      '.litsift/data/p-alive.json': '{}',
      '.litsift/data/p-gone.json': '{}',
      '.litsift/llm/p-gone.llm.txt': 'old llm',
      '.litsift/llm/gone.llm.txt': 'legacy llm',
      '.litsift/assets/p-gone/fig1.png': 'img',
      '.litsift/data/stray-orphan.mineru.json': '{}',
    });

    const scan = await scanWorkspaceFilesDetailed(fs.root);
    const result = await reconcileWorkspaceWithDisk(fs.root, 'ws-1', scan);

    expect(result.removedPaperIds).toEqual(['p-gone']);
    expect(result.clearedExtractionTarget).toBe(true);
    expect(result.removedArtifacts).toEqual(
      expect.arrayContaining([
        '.litsift/data/p-gone.json',
        '.litsift/llm/p-gone.llm.txt',
        '.litsift/llm/gone.llm.txt',
        '.litsift/assets/p-gone',
        '.litsift/data/stray-orphan.mineru.json',
      ]),
    );

    const remaining = fs.files();
    expect(remaining['.litsift/state.json']).toBe('{"version":1}');
    expect(remaining['.litsift/backups/state-1.json']).toBe('{"version":1}');
    expect(remaining['.litsift/data/p-alive.json']).toBe('{}');
    expect(remaining['.litsift/data/p-gone.json']).toBeUndefined();

    const updatedManifest = JSON.parse(
      remaining['litsift.json'],
    ) as WorkspaceManifest;
    expect(Object.keys(updatedManifest.papers || {})).toEqual(['p-alive']);
    expect(updatedManifest.triage).toEqual({ alive: 'done' });
    expect(updatedManifest.activeExtractionTarget).toBeUndefined();
  });

  it('detects unique external PDF move and updates pdfPath instead of deleting internal data', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-2',
      name: 'Move WS',
      createdAt: 1,
      updatedAt: 1,
      papers: {
        'p-moved': {
          id: 'p-moved',
          pdfPath: 'study.pdf',
          addedAt: 1,
          updatedAt: 1,
        },
      },
      triage: { study: 'review' },
    };

    const fs = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      'papers/study.pdf': 'moved-bytes',
      '.litsift/data/p-moved.json': '{"ok":true}',
    });

    const scan = await scanWorkspaceFilesDetailed(fs.root);
    const result = await reconcileWorkspaceWithDisk(fs.root, 'ws-2', scan);

    expect(result.movedPaperIds).toEqual(['p-moved']);
    expect(result.removedPaperIds).toEqual([]);
    expect(fs.files()['.litsift/data/p-moved.json']).toBe('{"ok":true}');

    const updated = JSON.parse(fs.files()['litsift.json']) as WorkspaceManifest;
    expect(updated.papers?.['p-moved']?.pdfPath).toBe('papers/study.pdf');
    expect(updated.triage).toEqual({ study: 'review' });
  });

  it('triggers mass-disappearance circuit breaker when all indexed papers vanish and allows explicit prune', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-3',
      name: 'Guard WS',
      createdAt: 1,
      updatedAt: 1,
      papers: {
        'p-1': { id: 'p-1', pdfPath: 'one.pdf', addedAt: 1, updatedAt: 1 },
      },
    };

    const fs = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      '.litsift/data/p-1.json': '{"keep":true}',
    });

    const scan = await scanWorkspaceFilesDetailed(fs.root);
    const blocked = await reconcileWorkspaceWithDisk(fs.root, 'ws-3', scan);
    expect(blocked.needsConfirmation).toBe(true);
    expect(blocked.missingPaperIds).toEqual(['p-1']);
    expect(fs.files()['.litsift/data/p-1.json']).toBe('{"keep":true}');

    const confirmed = await reconcileWorkspaceWithDisk(fs.root, 'ws-3', scan, {
      allowEmptyPrune: true,
    });
    expect(confirmed.needsConfirmation).toBeUndefined();
    expect(confirmed.removedPaperIds).toEqual(['p-1']);
    expect(fs.files()['.litsift/data/p-1.json']).toBeUndefined();
  });

  it('skips pruning when scan is incomplete or permission is read-only', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-4',
      name: 'Skip WS',
      createdAt: 1,
      updatedAt: 1,
      papers: {
        'p-1': { id: 'p-1', pdfPath: 'missing.pdf', addedAt: 1, updatedAt: 1 },
      },
    };

    const fs = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      '.litsift/data/p-1.json': '{"keep":true}',
    });

    const incomplete = await reconcileWorkspaceWithDisk(fs.root, 'ws-4', {
      items: [],
      scanComplete: false,
      unreadablePaths: ['papers'],
      maxDepthReached: false,
    });
    expect(incomplete.skippedReason).toBe('incomplete_scan');
    expect(fs.files()['.litsift/data/p-1.json']).toBe('{"keep":true}');

    const readonlyFs = createMemoryFs(
      {
        'litsift.json': JSON.stringify(manifest),
        '.litsift/data/p-1.json': '{"keep":true}',
      },
      { permission: 'prompt' },
    );
    const readonlyScan = await scanWorkspaceFilesDetailed(readonlyFs.root);
    const ro = await reconcileWorkspaceWithDisk(
      readonlyFs.root,
      'ws-4',
      readonlyScan,
    );
    expect(ro.skippedReason).toBe('readonly');
    expect(readonlyFs.files()['.litsift/data/p-1.json']).toBe('{"keep":true}');
  });

  it('prunes orphaned triage keys that exist only in .litsift/state.json when manifest.triage is empty', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-state-only',
      name: 'State Only WS',
      createdAt: 1,
      updatedAt: 1,
      papers: {
        'p-live': {
          id: 'p-live',
          pdfPath: 'live.pdf',
          addedAt: 1,
          updatedAt: 1,
        },
      },
    };
    const state = {
      version: 1,
      migratedAt: 1,
      grid: { title: 'Untitled Grid.csv', columns: [], rows: [] },
      triage: {
        live: 'done',
        ghost_from_old_manifest: 'review',
      },
      chatSessions: [],
      activeChatSessionId: null,
      workbenchLayout: null,
      workspaceSession: null,
      readerFormat: null,
      settings: {},
    };

    const fs = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      'live.pdf': 'pdf-bytes',
      '.litsift/state.json': JSON.stringify(state),
    });

    const scan = await scanWorkspaceFilesDetailed(fs.root);
    const result = await reconcileWorkspaceWithDisk(
      fs.root,
      'ws-state-only',
      scan,
    );

    expect(result.removedTriageKeys).toContain('ghost_from_old_manifest');
    expect(result.removedTriageKeys).not.toContain('live');
    const updatedState = JSON.parse(fs.files()['.litsift/state.json']);
    expect(updatedState.triage).toEqual({ live: 'done' });
  });
});
