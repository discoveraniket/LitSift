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
import { notifyWorkspaceFileChanged } from './fileSystemService/events';
export {
  WORKSPACE_FILE_CHANGED_EVENT,
  notifyWorkspaceFileChanged,
} from './fileSystemService/events';
import type {
  CreateWorkspaceFileOptions,
  DeletePaperOptions,
  ManifestPaperEntry,
  RemovableDirectoryHandle,
  WorkspaceFileChangeSource,
  WorkspaceManifest,
} from './fileSystemService/types';
import {
  ensureWritePermission,
  removeFileByRelativePath,
  renameFileHandle,
  resolveDirectoryPath,
  writeWorkspaceFileContent,
} from './fileSystemService/handleIo';
import {
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
} from './fileSystemService/manifestStore';
export {
  ensureWritePermission,
  fileExistsOnDisk,
  readBlobFileHandle,
  readTextFileHandle,
  readWorkspaceRelativeFile,
  removeFileByRelativePath,
  renameFileHandle,
  resolveDirectoryPath,
  writeBinaryWorkspaceFile,
  writeDelimitedFileHandle,
  writeWorkspaceFileContent,
} from './fileSystemService/handleIo';
export {
  getWorkspaceExtractionTarget,
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  setWorkspaceExtractionTarget,
} from './fileSystemService/manifestStore';

export type {
  CachedBibliographicMetadata,
  CreateWorkspaceFileOptions,
  DeletePaperOptions,
  ManifestPaperEntry,
  OnlineMetadataCheckStatus,
  PaperTriageStatus,
  WorkspaceFileChangeDetail,
  WorkspaceFileChangeSource,
  WorkspaceManifest,
} from './fileSystemService/types';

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
