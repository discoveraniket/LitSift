import { describe, expect, it } from 'vitest';
import {
  isIgnoredWorkspaceFileName,
  scanWorkspaceFiles,
  scanWorkspaceFilesDetailed,
} from '../src/services/fileSystemService';

type WorkspaceEntry = [
  string,
  FileSystemFileHandle | FileSystemDirectoryHandle,
];

function createFileHandle(
  name: string,
  size: number,
  lastModified: number,
): FileSystemFileHandle {
  const file = Object.assign(new Blob(['x'.repeat(size)]), {
    name,
    lastModified,
  }) as File;

  return {
    kind: 'file',
    name,
    getFile: async () => file,
  } as FileSystemFileHandle;
}

function createDirectoryHandle(
  name: string,
  entries: WorkspaceEntry[],
): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    async *entries() {
      yield* entries;
    },
  } as FileSystemDirectoryHandle;
}

describe('workspace access service', () => {
  it.each([
    '.litsift',
    'NODE_MODULES',
    'paper.meta.json',
    'draft.tmp',
    '~$draft.docx',
  ])('ignores workspace support file %s', (name) => {
    expect(isIgnoredWorkspaceFileName(name)).toBe(true);
  });

  it('scans nested files while preserving relative paths and metadata', async () => {
    const root = createDirectoryHandle('workspace', [
      [
        'papers',
        createDirectoryHandle('papers', [
          ['study.PDF', createFileHandle('study.PDF', 7, 123)],
          ['temporary.part', createFileHandle('temporary.part', 4, 321)],
        ]),
      ],
      ['notes.md', createFileHandle('notes.md', 5, 456)],
      ['litsift.json', createFileHandle('litsift.json', 12, 789)],
    ]);

    const scanned = await scanWorkspaceFiles(root);

    expect(scanned.map((item) => item.relativePath)).toEqual([
      'papers',
      'papers/study.PDF',
      'notes.md',
    ]);
    expect(scanned[1]).toMatchObject({
      name: 'study.PDF',
      kind: 'file',
      extension: 'pdf',
      size: 7,
      lastModified: 123,
    });
  });

  it('marks scan incomplete and records unreadable directories', async () => {
    const brokenDir = {
      kind: 'directory',
      name: 'restricted',
      entries() {
        return {
          [Symbol.asyncIterator]() {
            return {
              next: async () => {
                throw new Error('Permission denied');
              },
            };
          },
        };
      },
    } as unknown as FileSystemDirectoryHandle;

    const root = createDirectoryHandle('workspace', [
      ['notes.md', createFileHandle('notes.md', 5, 100)],
      ['restricted', brokenDir],
    ]);

    const result = await scanWorkspaceFilesDetailed(root);
    expect(result.scanComplete).toBe(false);
    expect(result.unreadablePaths).toEqual(['restricted']);
    expect(result.items.map((item) => item.relativePath)).toEqual([
      'notes.md',
      'restricted',
    ]);
  });

  it('flags maxDepthReached when subdirectories exist beyond scan depth', async () => {
    const deepLeaf = createDirectoryHandle('deep', [
      ['buried.pdf', createFileHandle('buried.pdf', 10, 200)],
    ]);
    const level1 = createDirectoryHandle('level1', [['deep', deepLeaf]]);
    const root = createDirectoryHandle('workspace', [['level1', level1]]);

    const result = await scanWorkspaceFilesDetailed(root, '', 0);
    expect(result.scanComplete).toBe(true);
    expect(result.maxDepthReached).toBe(true);
    expect(result.items.map((item) => item.relativePath)).toEqual(['level1']);
  });
});
