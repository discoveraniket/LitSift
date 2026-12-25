/** Workspace directory access, permissions, and file scanning. */

export interface ScannedFileItem {
  name: string;
  relativePath: string;
  kind: 'file' | 'directory';
  extension?: string;
  size?: number;
  lastModified?: number;
  handle: FileSystemFileHandle | FileSystemDirectoryHandle;
}

export interface ScanWorkspaceResult {
  items: ScannedFileItem[];
  scanComplete: boolean;
  unreadablePaths: string[];
  maxDepthReached: boolean;
}

/**
 * Normalizes a workspace-relative path for consistent cross-platform keying.
 */
export function normalizeWorkspacePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\/+|\/+$/g, '');
}

// Folders and prefixes to ignore when scanning
const IGNORED_NAMES = new Set([
  'node_modules',
  '.git',
  '.vscode',
  '.idea',
  'dist',
  'build',
  '__MACOSX',
  '.DS_Store',
  'Thumbs.db',
  'litsift.json',
  '.litsift',
]);

/**
 * Check if the browser supports the native File System Access API.
 */
export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

/**
 * Prompt user to select an existing directory on their local filesystem.
 * Returns the directory handle, or null if the user cancelled.
 */
export async function pickWorkspaceDirectory(): Promise<FileSystemDirectoryHandle | null> {
  if (!isFileSystemAccessSupported()) {
    throw new Error(
      'The File System Access API is not supported in this browser. Please use a modern Chromium browser (Chrome, Edge, Brave).',
    );
  }

  try {
    const dirHandle = await (
      window as unknown as {
        showDirectoryPicker: (opts: {
          mode: string;
        }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker({
      mode: 'readwrite',
    });
    return dirHandle;
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') {
      return null; // User dismissed file dialog
    }
    throw err;
  }
}

/**
 * Verify or query permission for an existing handle (e.g. restored from Dexie).
 * When `requestIfNeeded` is false, it only queries existing permission without triggering
 * prompt dialogs, avoiding browser DOMException errors during automatic page load.
 */
export async function verifyHandlePermission(
  handle: FileSystemHandle,
  readWrite = true,
  requestIfNeeded = true,
): Promise<boolean> {
  const options: { mode: 'read' | 'readwrite' } = {
    mode: readWrite ? 'readwrite' : 'read',
  };

  const handleWithPerms = handle as unknown as {
    queryPermission: (opts: typeof options) => Promise<PermissionState>;
    requestPermission: (opts: typeof options) => Promise<PermissionState>;
  };

  if (!handleWithPerms.queryPermission) return true;

  try {
    const current = await handleWithPerms.queryPermission(options);
    if (current === 'granted') return true;
  } catch (err) {
    console.warn('Could not query handle permission:', err);
  }

  if (requestIfNeeded && handleWithPerms.requestPermission) {
    try {
      const requested = await handleWithPerms.requestPermission(options);
      return requested === 'granted';
    } catch (err) {
      console.warn(
        'Could not request handle permission (user gesture may be required):',
        err,
      );
    }
  }

  return false;
}

export function isIgnoredWorkspaceFileName(name: string): boolean {
  const lowerName = name.toLowerCase();
  return (
    IGNORED_NAMES.has(lowerName) ||
    IGNORED_NAMES.has(name) ||
    name.startsWith('.') ||
    name.startsWith('~$') ||
    lowerName.endsWith('.meta.json') ||
    lowerName === 'litsift.json' ||
    lowerName.endsWith('.crswap') ||
    lowerName.endsWith('.tmp') ||
    lowerName.endsWith('.part') ||
    lowerName.endsWith('.swp')
  );
}

/**
 * Recursively scan the selected directory and report scan completeness so
 * callers can safely reconcile metadata without pruning on partial/error scans.
 */
export async function scanWorkspaceFilesDetailed(
  dirHandle: FileSystemDirectoryHandle,
  currentRelPath = '',
  maxDepth = 8,
): Promise<ScanWorkspaceResult> {
  const items: ScannedFileItem[] = [];
  const unreadablePaths: string[] = [];
  let scanComplete = true;
  let maxDepthReached = false;

  if (maxDepth < 0) {
    return { items, scanComplete, unreadablePaths, maxDepthReached: true };
  }

  const iterableDir = dirHandle as unknown as {
    entries: () => AsyncIterable<
      [string, FileSystemFileHandle | FileSystemDirectoryHandle]
    >;
  };

  const entries: Array<
    [string, FileSystemFileHandle | FileSystemDirectoryHandle]
  > = [];
  try {
    for await (const entry of iterableDir.entries()) {
      entries.push(entry);
    }
  } catch {
    scanComplete = false;
    unreadablePaths.push(currentRelPath || '/');
    return { items, scanComplete, unreadablePaths, maxDepthReached };
  }

  for (const [name, handle] of entries) {
    if (isIgnoredWorkspaceFileName(name)) {
      continue;
    }

    const relPath = currentRelPath ? `${currentRelPath}/${name}` : name;

    if (handle.kind === 'file') {
      const fileHandle = handle as FileSystemFileHandle;
      const ext = name.includes('.')
        ? name.split('.').pop()?.toLowerCase()
        : undefined;
      let size: number | undefined;
      let lastModified: number | undefined;

      try {
        const f = await fileHandle.getFile();
        size = f.size;
        lastModified = f.lastModified;
      } catch {
        // File metadata may fail transiently; still keep the item visible.
      }

      items.push({
        name,
        relativePath: relPath,
        kind: 'file',
        extension: ext,
        size,
        lastModified,
        handle: fileHandle,
      });
    } else if (handle.kind === 'directory') {
      const subDirHandle = handle as FileSystemDirectoryHandle;
      items.push({
        name,
        relativePath: relPath,
        kind: 'directory',
        handle: subDirHandle,
      });

      if (maxDepth === 0) {
        maxDepthReached = true;
        continue;
      }

      const subResult = await scanWorkspaceFilesDetailed(
        subDirHandle,
        relPath,
        maxDepth - 1,
      );
      items.push(...subResult.items);
      if (!subResult.scanComplete) scanComplete = false;
      if (subResult.maxDepthReached) maxDepthReached = true;
      if (subResult.unreadablePaths.length > 0) {
        unreadablePaths.push(...subResult.unreadablePaths);
      }
    }
  }

  return { items, scanComplete, unreadablePaths, maxDepthReached };
}

/**
 * Recursively scan the selected directory for research files (.pdf, .csv, .tsv, .md, .txt).
 */
export async function scanWorkspaceFiles(
  dirHandle: FileSystemDirectoryHandle,
  currentRelPath = '',
  maxDepth = 8,
): Promise<ScannedFileItem[]> {
  const result = await scanWorkspaceFilesDetailed(
    dirHandle,
    currentRelPath,
    maxDepth,
  );
  return result.items;
}
