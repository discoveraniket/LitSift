/**
 * litsift File System Service
 * Native W3C File System Access API integration for local-first research workspace folders.
 */

import { getPaperFileBase } from '../utils/paperReaderUtils';
import type { WorkspaceFile } from '../types/layout';
import { agentLogger } from '../agent/telemetry/logger';
import {
  normalizeWorkspacePath,
  verifyHandlePermission,
} from './workspaceAccessService';
export * from './workspaceAccessService';

type WritableFileHandle = FileSystemFileHandle & {
  createWritable: () => Promise<FileSystemWritableFileStream>;
};

type RemovableDirectoryHandle = FileSystemDirectoryHandle & {
  removeEntry: (
    name: string,
    options?: { recursive?: boolean },
  ) => Promise<void>;
};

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
 * Ensures write permission is granted on a directory handle; throws a clear error on denial.
 */
export async function ensureWritePermission(
  dirHandle: FileSystemDirectoryHandle,
  requestIfNeeded = true,
): Promise<void> {
  const hasPerm = await verifyHandlePermission(
    dirHandle,
    true,
    requestIfNeeded,
  );
  if (!hasPerm) {
    throw new Error(
      'File System write permission was not granted for this workspace folder.',
    );
  }
}

/**
 * Checks whether a relative file path exists on disk.
 * Returns `false` strictly on NotFoundError so transient permission/IO errors never
 * falsely mark an open file as deleted.
 */
export async function fileExistsOnDisk(
  rootDirHandle: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<boolean> {
  const cleanPath = normalizeWorkspacePath(relativePath);
  if (!cleanPath) return false;
  const parts = cleanPath.split('/').filter(Boolean);
  const fileName = parts.pop();
  if (!fileName) return false;

  try {
    let currentDir = rootDirHandle;
    for (const part of parts) {
      currentDir = await currentDir.getDirectoryHandle(part, { create: false });
    }
    await currentDir.getFileHandle(fileName, { create: false });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotFoundError') {
      return false;
    }
    if (err instanceof Error && err.name === 'NotFoundError') {
      return false;
    }
    return true;
  }
}

export interface DeletePaperOptions {
  /** Additional known workspace-relative paths (e.g. pdfFile.path, mdFile.path). */
  knownPaths?: string[];
  /** Prompt browser for write permission if missing (default: true for user actions). */
  requestPermission?: boolean;
}

/**
 * Completely deletes a paper and its associated representations (all known paths,
 * companion markdown, .litsift metadata/LLM text/assets, and manifest/triage entries).
 */
export async function deletePaperWithCascade(
  workspaceDirHandle: FileSystemDirectoryHandle,
  paperFileNameOrPath: string,
  options?: DeletePaperOptions,
): Promise<{
  success: boolean;
  deletedFiles: string[];
  paperId?: string;
  removedTriageKeys?: string[];
  error?: string;
}> {
  try {
    // 0. Verify (and optionally request) write permission on directory handle
    const hasPerm = await verifyHandlePermission(
      workspaceDirHandle,
      true,
      options?.requestPermission ?? true,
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
    const deletedPathSet = new Set<string>();
    const trackDeleted = (relPath: string) => {
      const normalized = normalizeWorkspacePath(relPath);
      if (normalized && !deletedPathSet.has(normalized)) {
        deletedPathSet.add(normalized);
        deletedFiles.push(normalized);
      }
    };

    const candidatePaths = new Set<string>();
    const addCandidate = (p?: string) => {
      if (!p) return;
      const normalized = normalizeWorkspacePath(p);
      if (normalized) candidatePaths.add(normalized);
    };

    if (
      paperFileNameOrPath.includes('.') ||
      paperFileNameOrPath.includes('/') ||
      paperFileNameOrPath.includes('\\')
    ) {
      addCandidate(paperFileNameOrPath);
    }
    for (const extra of options?.knownPaths || []) {
      addCandidate(extra);
    }
    // Standard layout locations
    addCandidate(`${baseName}.pdf`);
    addCandidate(`papers/${baseName}.pdf`);
    addCandidate(`${baseName}.md`);
    addCandidate(`markdown/${baseName}.md`);
    addCandidate(`papers/${baseName}.md`);

    // 1. Inspect manifest to collect all tracked paths and explicit .litsift artifact paths
    let matchedPaperId: string | undefined;
    const artifactPaths = new Set<string>();
    const removedTriageKeys = new Set<string>([baseName]);

    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      if (manifest.papers) {
        const normalizedTarget = normalizeWorkspacePath(paperFileNameOrPath);
        for (const [id, entry] of Object.entries(manifest.papers)) {
          const entryPdfNorm = entry.pdfPath
            ? normalizeWorkspacePath(entry.pdfPath)
            : '';
          const entryMdNorm = entry.mdPath
            ? normalizeWorkspacePath(entry.mdPath)
            : '';
          const entryPdfBase = entryPdfNorm
            ? getPaperFileBase(entryPdfNorm)
            : '';
          const entryMdBase = entryMdNorm ? getPaperFileBase(entryMdNorm) : '';

          if (
            entryPdfBase === baseName ||
            entryMdBase === baseName ||
            entryPdfNorm === normalizedTarget ||
            entryMdNorm === normalizedTarget ||
            id === paperFileNameOrPath
          ) {
            matchedPaperId = id;
            addCandidate(entry.pdfPath);
            addCandidate(entry.mdPath);
            if (entry.dataPath)
              artifactPaths.add(normalizeWorkspacePath(entry.dataPath));
            if (entry.llmPath)
              artifactPaths.add(normalizeWorkspacePath(entry.llmPath));
            if (entry.mineruJsonPath)
              artifactPaths.add(normalizeWorkspacePath(entry.mineruJsonPath));
            if (entryPdfBase) removedTriageKeys.add(entryPdfBase);
            if (entryMdBase) removedTriageKeys.add(entryMdBase);
            break;
          }
        }
      }
    } catch (manifestErr) {
      console.warn(
        'Could not inspect manifest prior to paper delete:',
        manifestErr,
      );
    }

    // 2. Delete all candidate paper files from disk
    for (const relPath of candidatePaths) {
      const removed = await removeFileByRelativePath(
        workspaceDirHandle,
        relPath,
      );
      if (removed) {
        trackDeleted(relPath);
      }
    }

    // 3. Delete all internal .litsift artifacts (by paperId, explicit path, AND legacy fileBase)
    const idCandidates = new Set<string>([baseName]);
    if (matchedPaperId) idCandidates.add(matchedPaperId);
    for (const key of idCandidates) {
      artifactPaths.add(`.litsift/data/${key}.json`);
      artifactPaths.add(`.litsift/data/${key}.mineru.json`);
      artifactPaths.add(`.litsift/llm/${key}.llm.txt`);
      artifactPaths.add(`.litsift/assets/${key}`);
    }

    for (const artPath of artifactPaths) {
      const removed = await removeFileByRelativePath(
        workspaceDirHandle,
        artPath,
      );
      if (removed) {
        trackDeleted(artPath);
      }
    }

    // 4. Atomically prune manifest.papers, manifest.triage, and stale activeExtractionTarget
    try {
      await mutateWorkspaceManifest(workspaceDirHandle, (manifest) => {
        let dirty = false;
        if (matchedPaperId && manifest.papers?.[matchedPaperId]) {
          delete manifest.papers[matchedPaperId];
          dirty = true;
        }
        if (manifest.triage) {
          for (const key of removedTriageKeys) {
            if (key in manifest.triage) {
              delete manifest.triage[key];
              dirty = true;
            }
          }
        }
        if (
          manifest.activeExtractionTarget &&
          deletedPathSet.has(
            normalizeWorkspacePath(manifest.activeExtractionTarget),
          )
        ) {
          manifest.activeExtractionTarget = undefined;
          dirty = true;
        }
        return { save: dirty, result: undefined };
      });
    } catch (manifestErr) {
      console.warn(
        'Could not clean manifest during paper delete:',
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

    // Notify listeners only AFTER deletion succeeded
    for (const relPath of deletedFiles) {
      if (relPath.startsWith('.litsift/')) continue;
      notifyWorkspaceFileChanged({
        action: 'delete',
        path: relPath,
        isDir: false,
        source: 'user',
      });
    }

    return {
      success: true,
      deletedFiles,
      paperId: matchedPaperId,
      removedTriageKeys: Array.from(removedTriageKeys),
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

export type WorkspaceFileChangeSource =
  | 'user'
  | 'agent'
  | 'editor'
  | 'manifest'
  | 'internal'
  | 'mineru-import';

export interface WorkspaceFileChangeDetail {
  action: 'create' | 'write' | 'delete' | 'rename';
  path: string;
  isDir?: boolean;
  source?: WorkspaceFileChangeSource;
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
  /** When false, throws NotFoundError instead of recreating a missing file (for auto-save). */
  createIfMissing?: boolean;
  /** Prompt browser for write permission if needed (default: false). */
  requestPermission?: boolean;
  /** Originating actor for the change event. */
  source?: WorkspaceFileChangeSource;
  /** Suppress emitting litsift-workspace-file-changed (e.g. internal .litsift writes). */
  silent?: boolean;
}

/**
 * Creates or updates a file on disk within the workspace folder.
 * Defaults to `.txt` for human creation unless an extension is provided, or `.md` if requested by agent.
 * Pass `createIfMissing: false` for background auto-saves so deleted files are never recreated.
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
  const createIfMissing = options?.createIfMissing ?? true;
  await ensureWritePermission(
    workspaceDirHandle,
    options?.requestPermission ?? false,
  );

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
    createIfMissing,
  );

  const fileHandle = await targetDir.getFileHandle(finalFileName, {
    create: createIfMissing,
  });

  // Write initial content
  if (content !== undefined) {
    await writeWorkspaceFileContent(fileHandle, content);
  }

  if (!options?.silent) {
    notifyWorkspaceFileChanged({
      action: createIfMissing ? 'create' : 'write',
      path: finalRelativePath,
      isDir: false,
      source: options?.source,
    });
  }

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
  options?: {
    recursive?: boolean;
    requestPermission?: boolean;
    isDir?: boolean;
    source?: WorkspaceFileChangeSource;
  },
): Promise<boolean> {
  await ensureWritePermission(
    workspaceDirHandle,
    options?.requestPermission ?? true,
  );

  const cleanPath = normalizeWorkspacePath(relativePath);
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

  // Clear stale activeExtractionTarget if it pointed to this file or a child of this folder
  try {
    await mutateWorkspaceManifest(workspaceDirHandle, (manifest) => {
      const target = manifest.activeExtractionTarget
        ? normalizeWorkspacePath(manifest.activeExtractionTarget)
        : '';
      if (
        target &&
        (target === cleanPath || target.startsWith(`${cleanPath}/`))
      ) {
        manifest.activeExtractionTarget = undefined;
        return { save: true, result: undefined };
      }
      return { save: false, result: undefined };
    });
  } catch {
    // Non-fatal: manifest may be absent or temporarily busy
  }

  notifyWorkspaceFileChanged({
    action: 'delete',
    path: cleanPath,
    isDir: options?.isDir,
    source: options?.source ?? 'user',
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
