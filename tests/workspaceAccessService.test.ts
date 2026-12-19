import { describe, expect, it } from 'vitest';
import {
  isIgnoredWorkspaceFileName,
  scanWorkspaceFiles,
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
});
