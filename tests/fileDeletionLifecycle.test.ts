import { describe, expect, it } from 'vitest';
import {
  createWorkspaceFile,
  deletePaperWithCascade,
  type WorkspaceManifest,
} from '../src/services/fileSystemService';
import {
  batchSetPaperStatus,
  getPaperStatus,
  removePaperTriageEntries,
  undoLastAction,
} from '../src/services/paperTriageService';
import {
  getItemTriageKey,
  isItemDescendantOfFolders,
} from '../src/hooks/usePaperTriage';
import type { UnifiedPaperItem } from '../src/utils/paperReaderUtils';

type MockFileNode = { kind: 'file'; content: string };
type MockDirNode = { kind: 'directory'; children: Map<string, MockNode> };
type MockNode = MockFileNode | MockDirNode;

function createMemoryFs(
  initialFiles: Record<string, string>,
  permission: PermissionState = 'granted',
) {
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
      getFile: async () =>
        ({
          name,
          size: node.content.length,
          lastModified: 1,
          text: async () => node.content,
        }) as File,
      createWritable: async () => {
        let buf = '';
        return {
          write: async (d: string) => {
            buf += String(d);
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
      queryPermission: async () => permission,
      requestPermission: async () => permission,
      async *entries() {
        for (const [k, v] of node.children.entries()) {
          yield [
            k,
            v.kind === 'directory' ? makeDirHandle(k, v) : makeFileHandle(k, v),
          ];
        }
      },
      getDirectoryHandle: async (n: string, opts?: { create?: boolean }) => {
        const existing = node.children.get(n);
        if (existing?.kind === 'directory') return makeDirHandle(n, existing);
        if (opts?.create) {
          const created: MockDirNode = {
            kind: 'directory',
            children: new Map(),
          };
          node.children.set(n, created);
          return makeDirHandle(n, created);
        }
        throw notFound(n);
      },
      getFileHandle: async (n: string, opts?: { create?: boolean }) => {
        const existing = node.children.get(n);
        if (existing?.kind === 'file') return makeFileHandle(n, existing);
        if (opts?.create) {
          const created: MockFileNode = { kind: 'file', content: '' };
          node.children.set(n, created);
          return makeFileHandle(n, created);
        }
        throw notFound(n);
      },
      removeEntry: async (n: string) => {
        if (!node.children.delete(n)) throw notFound(n);
      },
    }) as unknown as FileSystemDirectoryHandle;

  const collect = (node: MockDirNode, prefix = ''): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [n, child] of node.children.entries()) {
      const p = prefix ? `${prefix}/${n}` : n;
      if (child.kind === 'file') out[p] = child.content;
      else Object.assign(out, collect(child, p));
    }
    return out;
  };

  return {
    root: makeDirHandle('ws', rootNode),
    files: () => collect(rootNode),
  };
}

describe('file deletion lifecycle', () => {
  it('never recreates a deleted file when createIfMissing is false', async () => {
    const fs = createMemoryFs({});
    await expect(
      createWorkspaceFile(fs.root, 'notes/deleted.md', 'should not recreate', {
        createIfMissing: false,
      }),
    ).rejects.toMatchObject({ name: 'NotFoundError' });
    expect(fs.files()['notes/deleted.md']).toBeUndefined();
  });

  it('returns failure on denied permission and deletes known subfolder + legacy artifacts when granted', async () => {
    const manifest: WorkspaceManifest = {
      version: 1,
      id: 'ws-del',
      name: 'Del WS',
      createdAt: 1,
      updatedAt: 1,
      papers: {
        'p-sub': {
          id: 'p-sub',
          pdfPath: 'archive/study.pdf',
          mdPath: 'custom_md/study.md',
          addedAt: 1,
          updatedAt: 1,
        },
      },
      triage: { study: 'deleted' },
    };

    const denied = createMemoryFs(
      { 'litsift.json': JSON.stringify(manifest), 'archive/study.pdf': 'pdf' },
      'denied',
    );
    const deniedRes = await deletePaperWithCascade(
      denied.root,
      'archive/study.pdf',
      { requestPermission: true },
    );
    expect(deniedRes.success).toBe(false);
    expect(denied.files()['archive/study.pdf']).toBe('pdf');

    const granted = createMemoryFs({
      'litsift.json': JSON.stringify(manifest),
      'archive/study.pdf': 'pdf',
      'custom_md/study.md': 'md',
      '.litsift/data/p-sub.json': '{}',
      '.litsift/llm/study.llm.txt': 'legacy',
      '.litsift/assets/p-sub/fig.png': 'img',
    });
    const res = await deletePaperWithCascade(
      granted.root,
      'archive/study.pdf',
      {
        knownPaths: ['archive/study.pdf', 'custom_md/study.md'],
        requestPermission: true,
      },
    );
    expect(res.success).toBe(true);
    expect(granted.files()['archive/study.pdf']).toBeUndefined();
    expect(granted.files()['custom_md/study.md']).toBeUndefined();
    expect(granted.files()['.litsift/data/p-sub.json']).toBeUndefined();
    expect(granted.files()['.litsift/llm/study.llm.txt']).toBeUndefined();
    expect(granted.files()['.litsift/assets/p-sub/fig.png']).toBeUndefined();
    const nextManifest = JSON.parse(
      granted.files()['litsift.json'],
    ) as WorkspaceManifest;
    expect(nextManifest.papers?.['p-sub']).toBeUndefined();
    expect(nextManifest.triage?.study).toBeUndefined();
  });

  it('purges permanently deleted keys from undo/redo history so Ctrl+Z cannot resurrect them', async () => {
    const wsId = `ws-undo-${Date.now()}`;
    await batchSetPaperStatus(wsId, ['paper-x'], 'deleted', undefined, true);
    expect(getPaperStatus(wsId, 'paper-x')).toBe('deleted');

    await removePaperTriageEntries(wsId, ['paper-x']);
    expect(getPaperStatus(wsId, 'paper-x')).toBe('pending');

    const undone = await undoLastAction();
    expect(undone).toBeNull();
    expect(getPaperStatus(wsId, 'paper-x')).toBe('pending');
  });

  it('uses distinct normalized relativePath triage keys for non-paper items with identical names', () => {
    const rootNote: UnifiedPaperItem = {
      id: 'file-notes.txt',
      fileBase: 'notes.txt',
      title: 'notes.txt',
      hasPdf: false,
      hasMd: false,
      isOther: true,
      rawFile: { name: 'notes.txt', path: 'notes.txt' },
    };
    const subNote: UnifiedPaperItem = {
      id: 'file-sub/notes.txt',
      fileBase: 'notes.txt',
      title: 'notes.txt',
      hasPdf: false,
      hasMd: false,
      isOther: true,
      rawFile: { name: 'notes.txt', path: 'sub/notes.txt' },
    };
    expect(getItemTriageKey(rootNote)).toBe('notes.txt');
    expect(getItemTriageKey(subNote)).toBe('sub/notes.txt');
    expect(getItemTriageKey(rootNote)).not.toBe(getItemTriageKey(subNote));
  });

  it('hides descendants of folders currently in DELETED', () => {
    const childPdf: UnifiedPaperItem = {
      id: 'paper-inner',
      fileBase: 'inner',
      title: 'inner',
      hasPdf: true,
      hasMd: false,
      pdfFile: { name: 'inner.pdf', path: 'archive/inner.pdf' },
    };
    const siblingPdf: UnifiedPaperItem = {
      id: 'paper-other',
      fileBase: 'other',
      title: 'other',
      hasPdf: true,
      hasMd: false,
      pdfFile: { name: 'other.pdf', path: 'active/other.pdf' },
    };
    const deletedFolder: UnifiedPaperItem = {
      id: 'dir-archive',
      fileBase: 'archive',
      title: 'archive',
      hasPdf: false,
      hasMd: false,
      isOther: true,
      rawFile: { name: 'archive', path: 'archive', isDir: true },
    };

    expect(isItemDescendantOfFolders(childPdf, ['archive'])).toBe(true);
    expect(isItemDescendantOfFolders(siblingPdf, ['archive'])).toBe(false);
    expect(isItemDescendantOfFolders(deletedFolder, ['archive'])).toBe(false);
  });
});
