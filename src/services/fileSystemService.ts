/**
 * litsift File System Service
 * Native W3C File System Access API integration for local-first research workspace folders.
 */

import { getPaperFileBase } from '../utils/paperReaderUtils';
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
import type { DeletePaperOptions } from './fileSystemService/types';
import {
  removeFileByRelativePath,
  renameFileHandle,
} from './fileSystemService/handleIo';
import {
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
} from './fileSystemService/manifestStore';
import { updatePaperInManifest } from './fileSystemService/paperRegistry';
export {
  findPaperInManifestByPdf,
  registerPaperInManifest,
  syncWorkspacePdfRegistry,
  updatePaperInManifest,
} from './fileSystemService/paperRegistry';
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
export {
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  renameWorkspaceFileOrFolder,
} from './fileSystemService/workspaceFs';

export type {
  CachedBibliographicMetadata,
  DeletePaperOptions,
  ManifestPaperEntry,
  OnlineMetadataCheckStatus,
  PaperTriageStatus,
  WorkspaceFileChangeDetail,
  WorkspaceFileChangeSource,
  WorkspaceManifest,
} from './fileSystemService/types';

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
