/**
 * litsift File System Service
 * Native W3C File System Access API integration for local-first research workspace folders.
 */

import { getPaperFileBase } from '../utils/paperReaderUtils';
import type { WorkspaceFile } from '../types/layout';
import { agentLogger } from '../agent/telemetry/logger';

type WritableFileHandle = FileSystemFileHandle & {
  createWritable: () => Promise<FileSystemWritableFileStream>;
};

type RemovableDirectoryHandle = FileSystemDirectoryHandle & {
  removeEntry: (
    name: string,
    options?: { recursive?: boolean },
  ) => Promise<void>;
};

export interface ScannedFileItem {
  name: string;
  relativePath: string;
  kind: 'file' | 'directory';
  extension?: string;
  size?: number;
  lastModified?: number;
  handle: FileSystemFileHandle | FileSystemDirectoryHandle;
}

export type OnlineMetadataCheckStatus =
  | 'unchecked'
  | 'resolved'
  | 'partial'
  | 'not_found'
  | 'no_identifier';

export interface CachedBibliographicMetadata {
  correspondingAuthor?: string;
  authorEmail?: string;
  authorInstitution?: string;
  authorOrcid?: string;
  journal?: string;
  license?: string;
  source?: 'jats' | 'europepmc' | 'llm' | 'merged';
}

export interface ManifestPaperEntry {
  id: string; // Persistent canonical ID (e.g. "p_..." or DOI hash)
  pdfPath: string; // e.g. "Attention_Is_All_You_Need.pdf"
  mdPath?: string; // e.g. "markdown/Attention_Is_All_You_Need.md"
  dataPath?: string; // e.g. ".litsift/data/{id}.json"
  llmPath?: string; // e.g. ".litsift/llm/{id}.llm.txt"
  title?: string;
  doi?: string;
  pmcid?: string;
  pmid?: string;
  authors?: string[];
  year?: number;
  isOfflineConverted?: boolean;
  conversionSource?: string;
  mineruJsonPath?: string; // e.g. ".litsift/data/{id}.mineru.json"
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
  onlineCheckStatus?: OnlineMetadataCheckStatus;
  onlineCheckedAt?: number;
  checkedDoi?: string;
  bibliographicMetadata?: CachedBibliographicMetadata;
  addedAt: number;
  updatedAt: number;
}

export type PaperTriageStatus = 'pending' | 'done' | 'review' | 'deleted';

export interface WorkspaceManifest {
  version: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  description?: string;
  papers?: Record<string, ManifestPaperEntry>;
  triage?: Record<string, PaperTriageStatus>;
  activeExtractionTarget?: string; // Relative path to target tabular file e.g. "phages.csv"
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
 * Recursively scan the selected directory for research files (.pdf, .csv, .tsv, .md, .txt).
 */
export async function scanWorkspaceFiles(
  dirHandle: FileSystemDirectoryHandle,
  currentRelPath = '',
  maxDepth = 3,
): Promise<ScannedFileItem[]> {
  const items: ScannedFileItem[] = [];
  if (maxDepth < 0) return items;

  const iterableDir = dirHandle as unknown as {
    entries: () => AsyncIterable<
      [string, FileSystemFileHandle | FileSystemDirectoryHandle]
    >;
  };

  for await (const [name, handle] of iterableDir.entries()) {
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

      const subItems = await scanWorkspaceFiles(
        subDirHandle,
        relPath,
        maxDepth - 1,
      );
      items.push(...subItems);
    }
  }

  return items;
}

// Serialize all manifest reads/writes in-process so concurrent callers never observe truncated .crswap states
let manifestIoTail: Promise<void> = Promise.resolve();

function withManifestLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = manifestIoTail.then(operation, operation);
  manifestIoTail = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function writeManifestUnlocked(
  dirHandle: FileSystemDirectoryHandle,
  manifest: WorkspaceManifest,
): Promise<void> {
  const hasWritePerm = await verifyHandlePermission(dirHandle, true, false);
  if (!hasWritePerm) {
    throw new Error(
      'File System write permission is not granted for this workspace folder.',
    );
  }

  const iterableDir = dirHandle as unknown as {
    getFileHandle: (
      name: string,
      opts?: { create: boolean },
    ) => Promise<FileSystemFileHandle>;
  };

  const fileHandle = await iterableDir.getFileHandle(MANIFEST_FILE_NAME, {
    create: true,
  });
  const writable = await (
    fileHandle as unknown as {
      createWritable: () => Promise<{
        write: (data: string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }
  ).createWritable();

  manifest.updatedAt = Date.now();
  await writable.write(JSON.stringify(manifest, null, 2));
  await writable.close();

  notifyWorkspaceFileChanged({
    action: 'write',
    path: MANIFEST_FILE_NAME,
    source: 'manifest',
  });
}

async function readManifestUnlocked(
  dirHandle: FileSystemDirectoryHandle,
): Promise<WorkspaceManifest> {
  const iterableDir = dirHandle as unknown as {
    getFileHandle: (
      name: string,
      opts?: { create: boolean },
    ) => Promise<FileSystemFileHandle>;
  };

  let shouldInitialize = false;
  try {
    const fileHandle = await iterableDir.getFileHandle(MANIFEST_FILE_NAME, {
      create: false,
    });
    const file = await fileHandle.getFile();
    const text = await file.text();
    if (text.trim().length > 0) {
      const parsed = JSON.parse(text) as WorkspaceManifest;
      if (parsed?.name) {
        return parsed;
      }
      throw new Error(
        'Workspace manifest (litsift.json) is missing required workspace metadata.',
      );
    }
    shouldInitialize = true;
  } catch (err) {
    const errName = err instanceof Error ? err.name : '';
    if (errName === 'NotFoundError') {
      shouldInitialize = true;
    } else if (!shouldInitialize) {
      throw err;
    }
  }

  // Create new default manifest ONLY when litsift.json genuinely does not exist or is empty
  const newManifest: WorkspaceManifest = {
    version: 1,
    id: `ws-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    name: dirHandle.name || 'Untitled Workspace',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  await writeManifestUnlocked(dirHandle, newManifest);
  return newManifest;
}

/**
 * Read the workspace manifest (litsift.json). Creates a default manifest only
 * if it does not exist (never on parse or permission errors).
 */
export function readOrCreateWorkspaceManifest(
  dirHandle: FileSystemDirectoryHandle,
): Promise<WorkspaceManifest> {
  return withManifestLock(() => readManifestUnlocked(dirHandle));
}

/**
 * Save / update the workspace manifest (litsift.json) on disk.
 */
export function saveWorkspaceManifest(
  dirHandle: FileSystemDirectoryHandle,
  manifest: WorkspaceManifest,
): Promise<void> {
  return withManifestLock(() => writeManifestUnlocked(dirHandle, manifest));
}

/**
 * Atomically read, mutate, and persist litsift.json under the in-process lock.
 */
export function mutateWorkspaceManifest<T>(
  dirHandle: FileSystemDirectoryHandle,
  mutator: (
    manifest: WorkspaceManifest,
  ) => { save: boolean; result: T } | Promise<{ save: boolean; result: T }>,
): Promise<T> {
  return withManifestLock(async () => {
    const manifest = await readManifestUnlocked(dirHandle);
    const { save, result } = await mutator(manifest);
    if (save) {
      await writeManifestUnlocked(dirHandle, manifest);
    }
    return result;
  });
}

/**
 * Gets the designated extraction target file path from manifest.
 */
export function getWorkspaceExtractionTarget(
  manifest: WorkspaceManifest,
): string | undefined {
  return manifest.activeExtractionTarget || undefined;
}

/**
 * Sets the designated extraction target file in workspace manifest (litsift.json).
 */
export async function setWorkspaceExtractionTarget(
  dirHandle: FileSystemDirectoryHandle,
  filePath: string,
): Promise<WorkspaceManifest> {
  const manifest = await readOrCreateWorkspaceManifest(dirHandle);
  manifest.activeExtractionTarget = filePath;
  await saveWorkspaceManifest(dirHandle, manifest);
  return manifest;
}

/**
 * Writes delimited table data directly to a file handle in the workspace.
 */
export async function writeDelimitedFileHandle(
  fileHandle: FileSystemFileHandle,
  content: string,
): Promise<void> {
  const writable = await (
    fileHandle as unknown as {
      createWritable: () => Promise<{
        write: (data: string) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }
  ).createWritable();
  await writable.write(content);
  await writable.close();
  notifyWorkspaceFileChanged({
    action: 'write',
    path: fileHandle.name,
    source: 'user',
  });
}

/**
 * Read text from a FileSystemFileHandle.
 */
export async function readTextFileHandle(
  fileHandle: FileSystemFileHandle,
): Promise<string> {
  const file = await fileHandle.getFile();
  return file.text();
}

/**
 * Read File blob from a FileSystemFileHandle.
 */
export async function readBlobFileHandle(
  fileHandle: FileSystemFileHandle,
): Promise<File> {
  return fileHandle.getFile();
}

/**
 * Locate a registered paper entry in manifest by its PDF filename or path.
 */
export function findPaperInManifestByPdf(
  manifest: WorkspaceManifest,
  pdfPathOrName: string,
): ManifestPaperEntry | undefined {
  if (!manifest.papers) return undefined;
  const target = pdfPathOrName.split(/[/\\]/).pop()?.toLowerCase();
  if (!target) return undefined;

  for (const entry of Object.values(manifest.papers)) {
    const entryPdf = entry.pdfPath.split(/[/\\]/).pop()?.toLowerCase();
    if (entryPdf === target) {
      return entry;
    }
  }
  return undefined;
}

/**
 * Register or update a paper entry in the workspace manifest.
 */
export function registerPaperInManifest(
  dirHandle: FileSystemDirectoryHandle,
  entry: Omit<ManifestPaperEntry, 'addedAt' | 'updatedAt'> & {
    addedAt?: number;
  },
): Promise<ManifestPaperEntry> {
  return mutateWorkspaceManifest(dirHandle, (manifest) => {
    if (!manifest.papers) {
      manifest.papers = {};
    }
    const now = Date.now();
    const existing = manifest.papers[entry.id];
    const fullEntry: ManifestPaperEntry = {
      ...entry,
      addedAt: existing?.addedAt || entry.addedAt || now,
      updatedAt: now,
    };
    manifest.papers[entry.id] = fullEntry;
    return { save: true, result: fullEntry };
  });
}

/**
 * Update a paper entry's dynamic paths (e.g. after rename).
 */
export function updatePaperInManifest(
  dirHandle: FileSystemDirectoryHandle,
  paperId: string,
  updates: Partial<ManifestPaperEntry>,
): Promise<ManifestPaperEntry | undefined> {
  return mutateWorkspaceManifest(dirHandle, (manifest) => {
    if (!manifest.papers || !manifest.papers[paperId]) {
      return { save: false, result: undefined };
    }
    const updatedEntry: ManifestPaperEntry = {
      ...manifest.papers[paperId],
      ...updates,
      updatedAt: Date.now(),
    };
    manifest.papers[paperId] = updatedEntry;
    return { save: true, result: updatedEntry };
  });
}

/**
 * Renames a file within a directory handle, with fallback for browsers without handle.move().
 */
export async function renameFileHandle(
  parentDirHandle: FileSystemDirectoryHandle,
  oldName: string,
  newName: string,
): Promise<FileSystemFileHandle> {
  const oldHandle = await parentDirHandle.getFileHandle(oldName);

  // 1. Try native .move() if supported
  if (
    typeof (oldHandle as unknown as { move?: (name: string) => Promise<void> })
      .move === 'function'
  ) {
    try {
      await (
        oldHandle as unknown as { move: (name: string) => Promise<void> }
      ).move(newName);
      return await parentDirHandle.getFileHandle(newName);
    } catch {
      // Fallback below
    }
  }

  // 2. Fallback: Copy content to new file and remove old entry
  const file = await oldHandle.getFile();
  const newHandle = await parentDirHandle.getFileHandle(newName, {
    create: true,
  });
  const writable = await (
    newHandle as unknown as {
      createWritable: () => Promise<{
        write: (data: Blob) => Promise<void>;
        close: () => Promise<void>;
      }>;
    }
  ).createWritable();
  await writable.write(file);
  await writable.close();

  // Remove old entry
  await (
    parentDirHandle as unknown as {
      removeEntry: (name: string) => Promise<void>;
    }
  ).removeEntry(oldName);
  return newHandle;
}

/**
 * Renames a paper PDF with automatic cascade synchronization to companion Markdown and manifest.
 */
export async function renamePaperWithCascade(
  workspaceDirHandle: FileSystemDirectoryHandle,
  oldFileName: string,
  newFileName: string,
): Promise<{
  success: boolean;
  newPdfName: string;
  newMdName?: string;
  error?: string;
}> {
  try {
    const cleanNewName = newFileName.trim();
    if (!cleanNewName || cleanNewName === oldFileName) {
      return { success: false, newPdfName: oldFileName };
    }

    const oldBase = getPaperFileBase(oldFileName);
    const newBase = getPaperFileBase(cleanNewName);

    const oldPdfName = `${oldBase}.pdf`;
    const newPdfName = `${newBase}.pdf`;
    const oldMdName = `${oldBase}.md`;
    const newMdName = `${newBase}.md`;

    // 1. Rename PDF in root if it exists
    let pdfRenamed = false;
    try {
      await renameFileHandle(workspaceDirHandle, oldPdfName, newPdfName);
      pdfRenamed = true;
    } catch {
      // Check legacy papers/ subfolder
      try {
        const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
        await renameFileHandle(papersDir, oldPdfName, newPdfName);
        pdfRenamed = true;
      } catch {}
    }

    // 2. Cascade rename companion Markdown in markdown/
    let mdRenamed = false;
    try {
      const mdDir = await workspaceDirHandle.getDirectoryHandle('markdown');
      await renameFileHandle(mdDir, oldMdName, newMdName);
      mdRenamed = true;
    } catch {
      // Check legacy papers/
      try {
        const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
        await renameFileHandle(papersDir, oldMdName, newMdName);
        mdRenamed = true;
      } catch {}
    }

    // 3. Update manifest litsift.json
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      if (manifest.papers) {
        for (const [id, entry] of Object.entries(manifest.papers)) {
          const entryPdfBase = getPaperFileBase(entry.pdfPath);
          if (entryPdfBase === oldBase) {
            await updatePaperInManifest(workspaceDirHandle, id, {
              pdfPath: newPdfName,
              mdPath: mdRenamed ? `markdown/${newMdName}` : entry.mdPath,
            });
            break;
          }
        }
      }
    } catch (manifestErr) {
      console.warn(
        'Could not update manifest during rename cascade:',
        manifestErr,
      );
    }

    return {
      success: pdfRenamed || mdRenamed,
      newPdfName,
      newMdName: mdRenamed ? newMdName : undefined,
    };
  } catch (err) {
    return {
      success: false,
      newPdfName: oldFileName,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

let pdfRegistrySyncInFlight: Promise<{
  addedCount: number;
  manifest: WorkspaceManifest;
}> | null = null;

/**
 * Scans workspace files and auto-registers any unindexed root or papers/ PDFs into litsift.json.
 */
export async function syncWorkspacePdfRegistry(
  dirHandle: FileSystemDirectoryHandle,
  files: WorkspaceFile[],
): Promise<{ addedCount: number; manifest: WorkspaceManifest }> {
  if (pdfRegistrySyncInFlight) {
    return pdfRegistrySyncInFlight;
  }

  const run = (async () => {
    const manifest = await readOrCreateWorkspaceManifest(dirHandle);
    if (!manifest.papers) {
      manifest.papers = {};
    }

    let addedCount = 0;
    const now = Date.now();

    for (const file of files) {
      if (file.isDir) continue;
      const lowerName = file.name.toLowerCase();
      if (!lowerName.endsWith('.pdf')) continue;

      // Check if already registered in manifest
      const existing = findPaperInManifestByPdf(
        manifest,
        file.path || file.name,
      );
      if (!existing) {
        const fileBase = getPaperFileBase(file.path || file.name);
        const paperId = `paper-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

        // Check if companion markdown file exists in files list
        const companionMd = files.find(
          (f) =>
            !f.isDir &&
            f.name.toLowerCase().endsWith('.md') &&
            getPaperFileBase(f.path || f.name) === fileBase,
        );

        manifest.papers[paperId] = {
          id: paperId,
          title: fileBase,
          pdfPath: file.path || file.name,
          mdPath: companionMd
            ? companionMd.path || companionMd.name
            : undefined,
          addedAt: now,
          updatedAt: now,
        };
        addedCount++;
      }
    }

    if (addedCount > 0) {
      await saveWorkspaceManifest(dirHandle, manifest);
      agentLogger.info(
        'Workspace',
        `Auto-registered ${addedCount} unindexed PDF(s) into workspace manifest`,
      );
    }

    return { addedCount, manifest };
  })();

  pdfRegistrySyncInFlight = run;
  try {
    return await run;
  } finally {
    if (pdfRegistrySyncInFlight === run) {
      pdfRegistrySyncInFlight = null;
    }
  }
}

/**
 * Helper to remove a file by relative path from a directory handle.
 * Handles paths with slashes like "markdown/paper.md", "papers/paper.pdf", or "paper.md".
 */
export async function removeFileByRelativePath(
  rootDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<boolean> {
  try {
    const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/');
    const fileName = parts.pop();
    if (!fileName) return false;

    let currentDir = rootDirHandle;
    for (const part of parts) {
      currentDir = await currentDir.getDirectoryHandle(part);
    }
    await (currentDir as RemovableDirectoryHandle).removeEntry(fileName, {
      recursive: true,
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads a File from a nested relative path (e.g. ".litsift/assets/paper-1/fig1.jpg").
 */
export async function readWorkspaceRelativeFile(
  rootDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<File | null> {
  try {
    const parts = relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    const name = parts.pop();
    if (!name) return null;
    let currentDir = rootDirHandle;
    for (const part of parts) {
      currentDir = await currentDir.getDirectoryHandle(part);
    }
    const fh = await currentDir.getFileHandle(name);
    return await fh.getFile();
  } catch {
    return null;
  }
}

/**
 * Writes binary or text bytes to a nested relative path, creating parent directories as needed.
 */
export async function writeBinaryWorkspaceFile(
  rootDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
  data: Uint8Array | Blob | string,
): Promise<void> {
  const parts = relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
  const name = parts.pop();
  if (!name) throw new Error(`Invalid workspace file path: ${relativePath}`);
  let currentDir = rootDirHandle;
  for (const part of parts) {
    currentDir = await currentDir.getDirectoryHandle(part, { create: true });
  }
  const fh = await currentDir.getFileHandle(name, { create: true });
  const writable = await (fh as WritableFileHandle).createWritable();
  await writable.write(
    data instanceof Uint8Array ? new Blob([data.buffer as ArrayBuffer]) : data,
  );
  await writable.close();
}

/**
 * Completely deletes a paper and its associated representations (root PDF, companion markdown in markdown/,
 * root markdown, and .litsift metadata/LLM text, cleanly pruning it from the workspace manifest).
 */
export async function deletePaperWithCascade(
  workspaceDirHandle: FileSystemDirectoryHandle,
  paperFileNameOrPath: string,
): Promise<{
  success: boolean;
  deletedFiles: string[];
  paperId?: string;
  error?: string;
}> {
  try {
    // 0. Verify write permissions on directory handle
    const hasPerm = await verifyHandlePermission(
      workspaceDirHandle,
      true,
      false,
    );
    if (!hasPerm) {
      return {
        success: false,
        deletedFiles: [],
        error:
          'File System write permission was not granted for this workspace folder.',
      };
    }

    const baseName = getPaperFileBase(paperFileNameOrPath);
    const deletedFiles: string[] = [];
    let matchedPaperId: string | undefined;

    // 1. If an exact relative path was passed (e.g. "literature_plan.md" or "markdown/paper.md"), try removing it directly first
    if (
      paperFileNameOrPath.includes('.') ||
      paperFileNameOrPath.includes('/') ||
      paperFileNameOrPath.includes('\\')
    ) {
      const directRemoved = await removeFileByRelativePath(
        workspaceDirHandle,
        paperFileNameOrPath,
      );
      if (directRemoved) {
        deletedFiles.push(paperFileNameOrPath);
      }
    }

    // 2. Cascade delete all representations:
    // A. Root PDF and papers/ PDF
    const rootPdfDeleted = await removeFileByRelativePath(
      workspaceDirHandle,
      `${baseName}.pdf`,
    );
    if (rootPdfDeleted && !deletedFiles.includes(`${baseName}.pdf`))
      deletedFiles.push(`${baseName}.pdf`);

    const papersPdfDeleted = await removeFileByRelativePath(
      workspaceDirHandle,
      `papers/${baseName}.pdf`,
    );
    if (papersPdfDeleted && !deletedFiles.includes(`papers/${baseName}.pdf`))
      deletedFiles.push(`papers/${baseName}.pdf`);

    // B. Root Markdown, markdown/ Markdown, and papers/ Markdown
    const rootMdDeleted = await removeFileByRelativePath(
      workspaceDirHandle,
      `${baseName}.md`,
    );
    if (rootMdDeleted && !deletedFiles.includes(`${baseName}.md`))
      deletedFiles.push(`${baseName}.md`);

    const subMdDeleted = await removeFileByRelativePath(
      workspaceDirHandle,
      `markdown/${baseName}.md`,
    );
    if (subMdDeleted && !deletedFiles.includes(`markdown/${baseName}.md`))
      deletedFiles.push(`markdown/${baseName}.md`);

    const papersMdDeleted = await removeFileByRelativePath(
      workspaceDirHandle,
      `papers/${baseName}.md`,
    );
    if (papersMdDeleted && !deletedFiles.includes(`papers/${baseName}.md`))
      deletedFiles.push(`papers/${baseName}.md`);

    // 3. Inspect manifest and remove .litsift data/LLM artifacts
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      if (manifest.papers) {
        for (const [id, entry] of Object.entries(manifest.papers)) {
          const entryPdfBase = getPaperFileBase(entry.pdfPath);
          const entryMdBase = entry.mdPath
            ? getPaperFileBase(entry.mdPath)
            : '';
          if (
            entryPdfBase === baseName ||
            entryMdBase === baseName ||
            id === paperFileNameOrPath
          ) {
            matchedPaperId = id;
            delete manifest.papers[id];
            await saveWorkspaceManifest(workspaceDirHandle, manifest);
            break;
          }
        }
      }

      if (matchedPaperId) {
        const dataJsonDeleted = await removeFileByRelativePath(
          workspaceDirHandle,
          `.litsift/data/${matchedPaperId}.json`,
        );
        if (dataJsonDeleted)
          deletedFiles.push(`.litsift/data/${matchedPaperId}.json`);

        const mineruJsonDeleted = await removeFileByRelativePath(
          workspaceDirHandle,
          `.litsift/data/${matchedPaperId}.mineru.json`,
        );
        if (mineruJsonDeleted)
          deletedFiles.push(`.litsift/data/${matchedPaperId}.mineru.json`);

        const assetsDeleted = await removeFileByRelativePath(
          workspaceDirHandle,
          `.litsift/assets/${matchedPaperId}`,
        );
        if (assetsDeleted)
          deletedFiles.push(`.litsift/assets/${matchedPaperId}`);

        const llmTxtDeleted = await removeFileByRelativePath(
          workspaceDirHandle,
          `.litsift/llm/${matchedPaperId}.llm.txt`,
        );
        if (llmTxtDeleted)
          deletedFiles.push(`.litsift/llm/${matchedPaperId}.llm.txt`);
      }
    } catch (manifestErr) {
      console.warn(
        'Could not clean manifest or .litsift during paper delete:',
        manifestErr,
      );
    }

    if (deletedFiles.length === 0 && !matchedPaperId) {
      return {
        success: false,
        deletedFiles: [],
        error: `Could not find any files matching "${paperFileNameOrPath}" on disk to delete.`,
      };
    }

    return {
      success: true,
      deletedFiles,
      paperId: matchedPaperId,
    };
  } catch (err) {
    return {
      success: false,
      deletedFiles: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/* ========================================================================= */
/* Phase 65: In-App Collaborative File & Folder Operations                    */
/* ========================================================================= */

export const WORKSPACE_FILE_CHANGED_EVENT = 'litsift-workspace-file-changed';

export interface WorkspaceFileChangeDetail {
  action: 'create' | 'write' | 'delete' | 'rename';
  path: string;
  isDir?: boolean;
  source?: string;
}

export function notifyWorkspaceFileChanged(
  detail: WorkspaceFileChangeDetail,
): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(WORKSPACE_FILE_CHANGED_EVENT, { detail }),
    );
  }
}

/**
 * Resolves or creates a nested sub-directory path relative to root directory handle.
 */
export async function resolveDirectoryPath(
  rootDirHandle: FileSystemDirectoryHandle,
  relativeDir: string,
  create = false,
): Promise<FileSystemDirectoryHandle> {
  const normalized = relativeDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!normalized) return rootDirHandle;

  const parts = normalized.split('/').filter(Boolean);
  let currentDir = rootDirHandle;

  for (const part of parts) {
    currentDir = await currentDir.getDirectoryHandle(part, { create });
  }

  return currentDir;
}

export interface CreateWorkspaceFileOptions {
  defaultExtension?: '.txt' | '.md' | string;
  overwrite?: boolean;
}

/**
 * Creates a new file on disk within the workspace folder.
 * Defaults to `.txt` for human creation unless an extension is provided, or `.md` if requested by agent.
 */
export async function createWorkspaceFile(
  workspaceDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
  content = '',
  options?: CreateWorkspaceFileOptions,
): Promise<{
  handle: FileSystemFileHandle;
  relativePath: string;
  name: string;
}> {
  await verifyHandlePermission(workspaceDirHandle, true, false);

  const cleanPath = relativePath.replace(/\\/g, '/').trim().replace(/^\/+/, '');
  if (!cleanPath) {
    throw new Error('File path cannot be empty.');
  }

  // Ensure default extension if none provided
  const lastSlash = cleanPath.lastIndexOf('/');
  const rawFileName =
    lastSlash === -1 ? cleanPath : cleanPath.slice(lastSlash + 1);
  const dirPart = lastSlash === -1 ? '' : cleanPath.slice(0, lastSlash);

  let finalFileName = rawFileName;
  if (!finalFileName.includes('.')) {
    const ext = options?.defaultExtension || '.txt';
    finalFileName = `${finalFileName}${ext.startsWith('.') ? ext : `.${ext}`}`;
  }

  const finalRelativePath = dirPart
    ? `${dirPart}/${finalFileName}`
    : finalFileName;
  const targetDir = await resolveDirectoryPath(
    workspaceDirHandle,
    dirPart,
    true,
  );

  const fileHandle = await targetDir.getFileHandle(finalFileName, {
    create: true,
  });

  // Write initial content
  if (content !== undefined) {
    await writeWorkspaceFileContent(fileHandle, content);
  }

  notifyWorkspaceFileChanged({
    action: 'create',
    path: finalRelativePath,
    isDir: false,
  });

  return {
    handle: fileHandle,
    relativePath: finalRelativePath,
    name: finalFileName,
  };
}

/**
 * Creates a new directory on disk within the workspace folder.
 */
export async function createWorkspaceFolder(
  workspaceDirHandle: FileSystemDirectoryHandle,
  relativeDirPath: string,
): Promise<{
  handle: FileSystemDirectoryHandle;
  relativePath: string;
  name: string;
}> {
  await verifyHandlePermission(workspaceDirHandle, true, false);

  const cleanPath = relativeDirPath
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (!cleanPath) {
    throw new Error('Folder path cannot be empty.');
  }

  const parts = cleanPath.split('/').filter(Boolean);
  const folderName = parts[parts.length - 1];

  const handle = await resolveDirectoryPath(
    workspaceDirHandle,
    cleanPath,
    true,
  );

  notifyWorkspaceFileChanged({
    action: 'create',
    path: cleanPath,
    isDir: true,
  });

  return {
    handle,
    relativePath: cleanPath,
    name: folderName,
  };
}

/**
 * Writes text or markdown content to a FileSystemFileHandle.
 */
export async function writeWorkspaceFileContent(
  fileHandle: FileSystemFileHandle,
  content: string,
): Promise<void> {
  const writable = await (fileHandle as WritableFileHandle).createWritable();
  await writable.write(content);
  await writable.close();
}

/**
 * Deletes a file or directory from the workspace.
 * Safeguards: blocks root, `.litsift`, `litsift.json`, `.git`.
 */
export async function deleteWorkspaceFileOrFolder(
  workspaceDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
  options?: { recursive?: boolean },
): Promise<boolean> {
  await verifyHandlePermission(workspaceDirHandle, true, false);

  const cleanPath = relativePath
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  if (!cleanPath) {
    throw new Error('Cannot delete root workspace directory.');
  }

  const lower = cleanPath.toLowerCase();
  if (
    lower === 'litsift.json' ||
    lower.startsWith('.litsift') ||
    lower.startsWith('.git')
  ) {
    throw new Error(
      `Deletion of protected system file "${cleanPath}" is forbidden.`,
    );
  }

  const parts = cleanPath.split('/').filter(Boolean);
  const targetName = parts.pop();
  if (!targetName) throw new Error('Invalid deletion path.');
  const parentDirPath = parts.join('/');

  const parentDir = await resolveDirectoryPath(
    workspaceDirHandle,
    parentDirPath,
    false,
  );
  await (parentDir as RemovableDirectoryHandle).removeEntry(targetName, {
    recursive: options?.recursive ?? true,
  });

  notifyWorkspaceFileChanged({
    action: 'delete',
    path: cleanPath,
  });

  return true;
}

/**
 * Renames a non-paper workspace file or folder.
 */
export async function renameWorkspaceFileOrFolder(
  workspaceDirHandle: FileSystemDirectoryHandle,
  oldRelativePath: string,
  newName: string,
): Promise<FileSystemFileHandle | FileSystemDirectoryHandle> {
  await verifyHandlePermission(workspaceDirHandle, true, false);

  const cleanOldPath = oldRelativePath
    .replace(/\\/g, '/')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  const cleanNewName = newName.trim();

  if (!cleanOldPath || !cleanNewName) {
    throw new Error('Invalid path or new name provided.');
  }

  const parts = cleanOldPath.split('/').filter(Boolean);
  const oldName = parts.pop();
  if (!oldName) throw new Error('Invalid source path.');
  const parentDirPath = parts.join('/');

  const parentDir = await resolveDirectoryPath(
    workspaceDirHandle,
    parentDirPath,
    false,
  );
  const updatedHandle = await renameFileHandle(
    parentDir,
    oldName,
    cleanNewName,
  );

  const newRelativePath = parentDirPath
    ? `${parentDirPath}/${cleanNewName}`
    : cleanNewName;

  notifyWorkspaceFileChanged({
    action: 'rename',
    path: newRelativePath,
  });

  return updatedHandle;
}
