import type { EditorTab, WorkspaceFile } from '../types/layout';
import { readTextFileHandle } from '../services/fileSystemService';
import { getPaperFileBase } from './paperReaderUtils';

/**
 * Locate the first available PDF in a workspace (prioritizing papers/ subfolder)
 */
export function findFirstWorkspacePdf(
  fileList: WorkspaceFile[],
): WorkspaceFile | undefined {
  const inPapers = fileList.find(
    (f) =>
      !f.isDir &&
      (f.path?.startsWith('papers/') || f.path?.startsWith('papers\\')) &&
      (f.extension === 'pdf' || f.name.toLowerCase().endsWith('.pdf')) &&
      f.handle &&
      f.handle.kind === 'file',
  );
  if (inPapers) return inPapers;

  return fileList.find(
    (f) =>
      !f.isDir &&
      (f.extension === 'pdf' || f.name.toLowerCase().endsWith('.pdf')) &&
      f.handle &&
      f.handle.kind === 'file',
  );
}

/**
 * Find an existing open tab that matches the canonical base paper identity
 */
export function findExistingPaperTab(
  openTabs: EditorTab[],
  targetIdentifier: string,
): EditorTab | undefined {
  const targetBase = getPaperFileBase(targetIdentifier);
  return openTabs.find((t) => {
    if (t.id === 'welcome' || t.id === 'search-import' || t.id === 'settings')
      return false;
    const tIsPaper =
      t.title.toLowerCase().endsWith('.md') ||
      t.title.toLowerCase().endsWith('.pdf') ||
      (t.path &&
        (t.path.toLowerCase().endsWith('.md') ||
          t.path.toLowerCase().endsWith('.pdf')));
    if (!tIsPaper) return false;
    return getPaperFileBase(t.path || t.title) === targetBase;
  });
}

/**
 * Restores tabs from a saved session against active workspace files
 */
export async function restoreTabsFromSession(
  savedTabs: Array<{ id: string; title: string; path?: string }>,
  files: WorkspaceFile[],
): Promise<EditorTab[]> {
  const restoredTabs: EditorTab[] = [];

  for (const savedTab of savedTabs) {
    if (savedTab.id === 'search-import') {
      restoredTabs.push({ id: 'search-import', title: 'Search & Import' });
      continue;
    }

    if (savedTab.id === 'data-grid') {
      restoredTabs.push({
        id: 'data-grid',
        title: savedTab.title || 'Data Grid',
      });
      continue;
    }

    if (savedTab.id === 'settings') {
      restoredTabs.push({ id: 'settings', title: 'Settings' });
      continue;
    }

    const matchingFile = files.find(
      (f) =>
        f.path === savedTab.path ||
        f.name === savedTab.title ||
        f.path === savedTab.id,
    );

    if (
      matchingFile?.handle &&
      matchingFile.handle.kind === 'file'
    ) {
      const fileHandle = matchingFile.handle as FileSystemFileHandle;
      let content = '';
      if (!matchingFile.name.toLowerCase().endsWith('.pdf')) {
        try {
          content = await readTextFileHandle(fileHandle);
        } catch (readErr) {
          console.warn('Could not read restored file content:', readErr);
        }
      }
      restoredTabs.push({
        id: savedTab.id,
        title: savedTab.title,
        path: matchingFile.path || matchingFile.name,
        handle: fileHandle,
        content,
      });
    }
  }

  return restoredTabs;
}
