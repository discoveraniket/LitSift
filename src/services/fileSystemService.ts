/**
 * LitSift2 File System Service
 * Native W3C File System Access API integration for local-first research workspace folders.
 */

export interface ScannedFileItem {
  name: string;
  relativePath: string;
  kind: 'file' | 'directory';
  extension?: string;
  size?: number;
  lastModified?: number;
  handle: FileSystemFileHandle | FileSystemDirectoryHandle;
}

export interface WorkspaceManifest {
  version: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  description?: string;
}

const MANIFEST_FILE_NAME = 'litsift.json';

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
      'The File System Access API is not supported in this browser. Please use a modern Chromium browser (Chrome, Edge, Brave).'
    );
  }

  try {
    const dirHandle = await (window as unknown as { showDirectoryPicker: (opts: { mode: string }) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({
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
 */
export async function verifyHandlePermission(
  handle: FileSystemHandle,
  readWrite = true
): Promise<boolean> {
  const options: { mode: 'read' | 'readwrite' } = {
    mode: readWrite ? 'readwrite' : 'read',
  };

  const handleWithPerms = handle as unknown as {
    queryPermission: (opts: typeof options) => Promise<PermissionState>;
    requestPermission: (opts: typeof options) => Promise<PermissionState>;
  };

  if (!handleWithPerms.queryPermission) return true;

  const current = await handleWithPerms.queryPermission(options);
  if (current === 'granted') return true;

  const requested = await handleWithPerms.requestPermission(options);
  return requested === 'granted';
}

/**
 * Recursively scan the selected directory for research files (.pdf, .csv, .tsv, .md, .txt).
 */
export async function scanWorkspaceFiles(
  dirHandle: FileSystemDirectoryHandle,
  currentRelPath = '',
  maxDepth = 3
): Promise<ScannedFileItem[]> {
  const items: ScannedFileItem[] = [];
  if (maxDepth < 0) return items;

  const iterableDir = dirHandle as unknown as {
    entries: () => AsyncIterable<[string, FileSystemFileHandle | FileSystemDirectoryHandle]>;
  };

  for await (const [name, handle] of iterableDir.entries()) {
    const lowerName = name.toLowerCase();
    if (
      IGNORED_NAMES.has(lowerName) ||
      IGNORED_NAMES.has(name) ||
      name.startsWith('.') ||
      lowerName.endsWith('.meta.json') ||
      lowerName === 'litsift.json'
    ) {
      continue;
    }

    const relPath = currentRelPath ? `${currentRelPath}/${name}` : name;

    if (handle.kind === 'file') {
      const fileHandle = handle as FileSystemFileHandle;
      const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() : undefined;
      let size: number | undefined;
      let lastModified: number | undefined;

      try {
        const f = await fileHandle.getFile();
        size = f.size;
        lastModified = f.lastModified;
      } catch {
        // Handle read error gracefully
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

      const subItems = await scanWorkspaceFiles(subDirHandle, relPath, maxDepth - 1);
      items.push(...subItems);
    }
  }

  return items;
}

/**
 * Read the workspace manifest (litsift.json). If it does not exist,
 * creates a new default manifest initialized from the directory name.
 */
export async function readOrCreateWorkspaceManifest(
  dirHandle: FileSystemDirectoryHandle
): Promise<WorkspaceManifest> {
  const iterableDir = dirHandle as unknown as {
    getFileHandle: (name: string, opts?: { create: boolean }) => Promise<FileSystemFileHandle>;
  };

  try {
    const fileHandle = await iterableDir.getFileHandle(MANIFEST_FILE_NAME, { create: false });
    const file = await fileHandle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text) as WorkspaceManifest;
    if (parsed && parsed.name) {
      return parsed;
    }
  } catch {
    // File doesn't exist or is invalid JSON; fallback to creating one
  }

  // Create new default manifest based on the directory name
  const newManifest: WorkspaceManifest = {
    version: 1,
    id: `ws-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: dirHandle.name || 'Untitled Workspace',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await saveWorkspaceManifest(dirHandle, newManifest);
  return newManifest;
}

/**
 * Save / update the workspace manifest (litsift.json) on disk.
 */
export async function saveWorkspaceManifest(
  dirHandle: FileSystemDirectoryHandle,
  manifest: WorkspaceManifest
): Promise<void> {
  const iterableDir = dirHandle as unknown as {
    getFileHandle: (name: string, opts?: { create: boolean }) => Promise<FileSystemFileHandle>;
  };

  const fileHandle = await iterableDir.getFileHandle(MANIFEST_FILE_NAME, { create: true });
  const writable = await (fileHandle as unknown as {
    createWritable: () => Promise<{
      write: (data: string) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }).createWritable();

  manifest.updatedAt = Date.now();
  await writable.write(JSON.stringify(manifest, null, 2));
  await writable.close();
}

/**
 * Read text from a FileSystemFileHandle.
 */
export async function readTextFileHandle(fileHandle: FileSystemFileHandle): Promise<string> {
  const file = await fileHandle.getFile();
  return file.text();
}

/**
 * Read File blob from a FileSystemFileHandle.
 */
export async function readBlobFileHandle(fileHandle: FileSystemFileHandle): Promise<File> {
  return fileHandle.getFile();
}
