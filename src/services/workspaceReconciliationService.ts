/**
 * Disk-Truth Workspace Reconciliation Service.
 * Keeps litsift.json, .litsift/{data,llm,assets}, triage, and Dexie metadata
 * strictly aligned with the files actually present in the workspace folder,
 * following VS Code's conservative safety guarantees:
 *   - Never prunes on incomplete/unreadable scans or read-only permissions.
 *   - Never prunes paths beyond a depth-truncated scan.
 *   - Detects external moves/renames before sweeping orphans.
 *   - Guards against sudden mass-disappearance (e.g. cloud sync glitches).
 *   - Never deletes extracted Data Grid rows or provenance text.
 */

import { getPaperFileBase } from '../utils/paperReaderUtils';
import {
  type ManifestPaperEntry,
  mutateWorkspaceManifest,
  normalizeWorkspacePath,
  removeFileByRelativePath,
  verifyHandlePermission,
} from './fileSystemService';
import type {
  ScannedFileItem,
  ScanWorkspaceResult,
} from './workspaceAccessService';
import {
  getAllPaperStatuses,
  removePaperTriageEntries,
} from './paperTriageService';
import { removePaperOnlineMetadata } from './doiMetadataService';
import {
  prunePortableTriageKeys,
  readPortableWorkspaceState,
} from './workspaceStateService';

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterable<
    [string, FileSystemFileHandle | FileSystemDirectoryHandle]
  >;
};

export interface ReconciliationOptions {
  /** Scan depth used to produce `scanResult` (default: 8). */
  maxDepth?: number;
  /** Explicitly allow pruning even when all previously indexed papers are missing. */
  allowEmptyPrune?: boolean;
}

export interface ReconciliationResult {
  skippedReason?: 'incomplete_scan' | 'readonly';
  needsConfirmation?: boolean;
  missingPaperIds: string[];
  movedPaperIds: string[];
  removedPaperIds: string[];
  removedTriageKeys: string[];
  removedArtifacts: string[];
  clearedExtractionTarget: boolean;
}

function getDirectoryDepth(relPath: string): number {
  const normalized = normalizeWorkspacePath(relPath);
  if (!normalized) return 0;
  const parts = normalized.split('/').filter(Boolean);
  return Math.max(0, parts.length - 1);
}

function stripInternalArtifactSuffix(name: string): string {
  return name
    .replace(/\.mineru\.json$/i, '')
    .replace(/\.llm\.txt$/i, '')
    .replace(/\.json$/i, '');
}

async function sweepOrphanedSubdir(
  dirHandle: FileSystemDirectoryHandle,
  subdirPath: string,
  allowedKeysLower: Set<string>,
): Promise<string[]> {
  const removed: string[] = [];
  let targetDir: FileSystemDirectoryHandle;
  try {
    let current = dirHandle;
    for (const segment of subdirPath.split('/').filter(Boolean)) {
      current = await current.getDirectoryHandle(segment, { create: false });
    }
    targetDir = current;
  } catch {
    return removed;
  }

  const names: string[] = [];
  try {
    for await (const [name] of (
      targetDir as IterableDirectoryHandle
    ).entries()) {
      names.push(name);
    }
  } catch {
    return removed;
  }

  for (const name of names) {
    const stem = stripInternalArtifactSuffix(name).toLowerCase();
    if (
      !allowedKeysLower.has(stem) &&
      !allowedKeysLower.has(name.toLowerCase())
    ) {
      const fullPath = `${subdirPath}/${name}`;
      const ok = await removeFileByRelativePath(dirHandle, fullPath);
      if (ok) removed.push(fullPath);
    }
  }

  return removed;
}

/**
 * Reconciles workspace metadata and internal .litsift artifacts against a completed
 * filesystem scan. Returns a detailed report of actions taken or why it skipped.
 */
export async function reconcileWorkspaceWithDisk(
  dirHandle: FileSystemDirectoryHandle,
  workspaceId: string,
  scanResult: ScanWorkspaceResult,
  options: ReconciliationOptions = {},
): Promise<ReconciliationResult> {
  const maxDepth = options.maxDepth ?? 8;
  const emptyResult: ReconciliationResult = {
    missingPaperIds: [],
    movedPaperIds: [],
    removedPaperIds: [],
    removedTriageKeys: [],
    removedArtifacts: [],
    clearedExtractionTarget: false,
  };

  // Gate 1: Never prune on incomplete or unreadable scans
  if (!scanResult.scanComplete || scanResult.unreadablePaths.length > 0) {
    return { ...emptyResult, skippedReason: 'incomplete_scan' };
  }

  // Gate 2: Require write permission without prompting during background scans
  const hasWritePerm = await verifyHandlePermission(dirHandle, true, false);
  if (!hasWritePerm) {
    return { ...emptyResult, skippedReason: 'readonly' };
  }

  const presentFilesByPath = new Map<string, ScannedFileItem>();
  const presentDirsLower = new Set<string>();
  const presentNamesLower = new Set<string>();
  const presentPdfsByBase = new Map<string, ScannedFileItem[]>();
  const presentMdsByBase = new Map<string, ScannedFileItem[]>();
  const presentPaperBasesLower = new Set<string>();

  for (const item of scanResult.items) {
    const norm = normalizeWorkspacePath(item.relativePath);
    const normLower = norm.toLowerCase();
    presentNamesLower.add(item.name.toLowerCase());

    if (item.kind === 'directory') {
      presentDirsLower.add(normLower);
      continue;
    }

    presentFilesByPath.set(normLower, item);
    const lowerName = item.name.toLowerCase();
    if (lowerName.endsWith('.pdf')) {
      const base = getPaperFileBase(norm).toLowerCase();
      presentPaperBasesLower.add(base);
      const list = presentPdfsByBase.get(base) || [];
      list.push(item);
      presentPdfsByBase.set(base, list);
    } else if (lowerName.endsWith('.md')) {
      const base = getPaperFileBase(norm).toLowerCase();
      presentPaperBasesLower.add(base);
      const list = presentMdsByBase.get(base) || [];
      list.push(item);
      presentMdsByBase.set(base, list);
    }
  }

  const presentPaperCount = presentPdfsByBase.size + presentMdsByBase.size;

  const isPathProtectedByDepth = (relPath?: string): boolean => {
    if (!scanResult.maxDepthReached || !relPath) return false;
    return getDirectoryDepth(relPath) > maxDepth;
  };

  let needsConfirmation = false;
  let hasDepthProtectedPaper = false;
  const missingPaperIds: string[] = [];
  const movedPaperIds: string[] = [];
  const removedPaperIds: string[] = [];
  const removedTriageKeys: string[] = [];
  const explicitArtifactsToRemove = new Set<string>();
  const survivingAllowedKeysLower = new Set<string>();
  let clearedExtractionTarget = false;

  await mutateWorkspaceManifest(dirHandle, (manifest) => {
    const papers = manifest.papers || {};
    const paperEntries = Object.entries(papers);

    // Gate 3: Mass-disappearance circuit breaker (e.g. cloud sync / broken mount)
    if (
      paperEntries.length > 0 &&
      presentPaperCount === 0 &&
      !options.allowEmptyPrune
    ) {
      needsConfirmation = true;
      for (const [id] of paperEntries) missingPaperIds.push(id);
      return { save: false, result: undefined };
    }

    let manifestDirty = false;
    const claimedPdfPaths = new Set<string>();
    const claimedMdPaths = new Set<string>();

    // First pass: claim paths that still exist verbatim
    for (const [, entry] of paperEntries) {
      if (entry.pdfPath) {
        const pNorm = normalizeWorkspacePath(entry.pdfPath).toLowerCase();
        if (presentFilesByPath.has(pNorm)) claimedPdfPaths.add(pNorm);
      }
      if (entry.mdPath) {
        const mNorm = normalizeWorkspacePath(entry.mdPath).toLowerCase();
        if (presentFilesByPath.has(mNorm)) claimedMdPaths.add(mNorm);
      }
    }

    // Second pass: detect external moves, partial deletes, and full deletes
    const registerSurvivingEntry = (id: string, entry: ManifestPaperEntry) => {
      survivingAllowedKeysLower.add(id.toLowerCase());
      if (entry.pdfPath) {
        survivingAllowedKeysLower.add(
          getPaperFileBase(entry.pdfPath).toLowerCase(),
        );
      }
      if (entry.mdPath) {
        survivingAllowedKeysLower.add(
          getPaperFileBase(entry.mdPath).toLowerCase(),
        );
      }
    };

    for (const [id, entry] of paperEntries) {
      const pdfNorm = entry.pdfPath
        ? normalizeWorkspacePath(entry.pdfPath)
        : '';
      const mdNorm = entry.mdPath ? normalizeWorkspacePath(entry.mdPath) : '';
      const pdfExists = Boolean(
        pdfNorm && presentFilesByPath.has(pdfNorm.toLowerCase()),
      );
      const mdExists = Boolean(
        mdNorm && presentFilesByPath.has(mdNorm.toLowerCase()),
      );

      // Protect entries beyond truncated scan depth
      if (isPathProtectedByDepth(pdfNorm) || isPathProtectedByDepth(mdNorm)) {
        hasDepthProtectedPaper = true;
        registerSurvivingEntry(id, entry);
        continue;
      }

      if (pdfExists && (!mdNorm || mdExists)) {
        registerSurvivingEntry(id, entry);
        continue;
      }

      // Attempt unique move/rename match by fileBase BEFORE pruning
      let updated = false;
      if (pdfNorm && !pdfExists) {
        const base = getPaperFileBase(pdfNorm).toLowerCase();
        const candidates = (presentPdfsByBase.get(base) || []).filter(
          (item) =>
            !claimedPdfPaths.has(
              normalizeWorkspacePath(item.relativePath).toLowerCase(),
            ),
        );
        if (candidates.length === 1) {
          const movedPath = normalizeWorkspacePath(candidates[0].relativePath);
          entry.pdfPath = movedPath;
          entry.updatedAt = Date.now();
          claimedPdfPaths.add(movedPath.toLowerCase());
          movedPaperIds.push(id);
          manifestDirty = true;
          updated = true;
        }
      }

      if (mdNorm && !mdExists) {
        const base = getPaperFileBase(mdNorm).toLowerCase();
        const candidates = (presentMdsByBase.get(base) || []).filter(
          (item) =>
            !claimedMdPaths.has(
              normalizeWorkspacePath(item.relativePath).toLowerCase(),
            ),
        );
        if (candidates.length === 1) {
          const movedPath = normalizeWorkspacePath(candidates[0].relativePath);
          entry.mdPath = movedPath;
          entry.updatedAt = Date.now();
          claimedMdPaths.add(movedPath.toLowerCase());
          if (!movedPaperIds.includes(id)) movedPaperIds.push(id);
          manifestDirty = true;
          updated = true;
        }
      }

      const finalPdfExists = Boolean(
        entry.pdfPath &&
          presentFilesByPath.has(
            normalizeWorkspacePath(entry.pdfPath).toLowerCase(),
          ),
      );
      const finalMdExists = Boolean(
        entry.mdPath &&
          presentFilesByPath.has(
            normalizeWorkspacePath(entry.mdPath).toLowerCase(),
          ),
      );

      // Partial deletion (only companion .md removed while PDF remains)
      if (finalPdfExists && entry.mdPath && !finalMdExists) {
        entry.mdPath = undefined;
        entry.updatedAt = Date.now();
        manifestDirty = true;
      }

      if (finalPdfExists || finalMdExists || updated) {
        registerSurvivingEntry(id, entry);
        continue;
      }

      // Neither PDF nor MD exists on disk — prune paper entry & queue internal cleanup
      missingPaperIds.push(id);
      removedPaperIds.push(id);
      if (entry.dataPath)
        explicitArtifactsToRemove.add(normalizeWorkspacePath(entry.dataPath));
      if (entry.llmPath)
        explicitArtifactsToRemove.add(normalizeWorkspacePath(entry.llmPath));
      if (entry.mineruJsonPath) {
        explicitArtifactsToRemove.add(
          normalizeWorkspacePath(entry.mineruJsonPath),
        );
      }
      if (pdfNorm) {
        const base = getPaperFileBase(pdfNorm);
        explicitArtifactsToRemove.add(`.litsift/data/${base}.json`);
        explicitArtifactsToRemove.add(`.litsift/data/${base}.mineru.json`);
        explicitArtifactsToRemove.add(`.litsift/llm/${base}.llm.txt`);
        explicitArtifactsToRemove.add(`.litsift/assets/${base}`);
        removedTriageKeys.push(base);
      }
      if (mdNorm) {
        const base = getPaperFileBase(mdNorm);
        if (!removedTriageKeys.includes(base)) removedTriageKeys.push(base);
      }
      explicitArtifactsToRemove.add(`.litsift/data/${id}.json`);
      explicitArtifactsToRemove.add(`.litsift/data/${id}.mineru.json`);
      explicitArtifactsToRemove.add(`.litsift/llm/${id}.llm.txt`);
      explicitArtifactsToRemove.add(`.litsift/assets/${id}`);

      delete papers[id];
      manifestDirty = true;
    }

    // Prune orphaned manifest.triage entries (skip when depth truncation hides items)
    if (manifest.triage && !scanResult.maxDepthReached) {
      for (const key of Object.keys(manifest.triage)) {
        const normKeyLower = normalizeWorkspacePath(key).toLowerCase();
        const keyBaseLower = getPaperFileBase(key).toLowerCase();
        const exists =
          presentFilesByPath.has(normKeyLower) ||
          presentDirsLower.has(normKeyLower) ||
          presentPaperBasesLower.has(keyBaseLower) ||
          presentNamesLower.has(normKeyLower);

        if (!exists) {
          delete manifest.triage[key];
          if (!removedTriageKeys.includes(key)) removedTriageKeys.push(key);
          manifestDirty = true;
        }
      }
    }

    // Clear dangling activeExtractionTarget (never auto-recreate deleted CSV)
    if (manifest.activeExtractionTarget && !scanResult.maxDepthReached) {
      const targetNormLower = normalizeWorkspacePath(
        manifest.activeExtractionTarget,
      ).toLowerCase();
      if (!presentFilesByPath.has(targetNormLower)) {
        manifest.activeExtractionTarget = undefined;
        clearedExtractionTarget = true;
        manifestDirty = true;
      }
    }

    return { save: manifestDirty, result: undefined };
  });

  if (needsConfirmation) {
    return {
      ...emptyResult,
      needsConfirmation: true,
      missingPaperIds,
    };
  }

  // Delete explicit internal artifacts belonging to removed papers
  const removedArtifacts: string[] = [];
  for (const artPath of explicitArtifactsToRemove) {
    const ok = await removeFileByRelativePath(dirHandle, artPath);
    if (ok) removedArtifacts.push(artPath);
  }

  // Sweep orphaned .litsift/{data,llm,assets} only when no papers were hidden by scan depth
  if (!hasDepthProtectedPaper) {
    for (const base of presentPaperBasesLower) {
      survivingAllowedKeysLower.add(base);
    }
    for (const subdir of ['.litsift/data', '.litsift/llm', '.litsift/assets']) {
      const swept = await sweepOrphanedSubdir(
        dirHandle,
        subdir,
        survivingAllowedKeysLower,
      );
      removedArtifacts.push(...swept);
    }
  }

  // Purge browser-side & portable-state triage caches (Data Grid rows are NEVER touched).
  // Checks ALL triage stores (manifest.triage, .litsift/state.json triage, localStorage/cache)
  // so deleting litsift.json or losing manifest sync never leaves orphaned triage behind.
  if (!scanResult.maxDepthReached) {
    const candidateTriageKeys = new Set<string>(removedTriageKeys);
    try {
      const portable = await readPortableWorkspaceState(dirHandle);
      if (portable?.triage) {
        for (const key of Object.keys(portable.triage)) {
          candidateTriageKeys.add(key);
        }
      }
    } catch {
      // Missing or invalid state.json is handled by workspace recovery flow.
    }
    for (const key of Object.keys(getAllPaperStatuses(workspaceId))) {
      candidateTriageKeys.add(key);
    }

    for (const key of candidateTriageKeys) {
      const normKeyLower = normalizeWorkspacePath(key).toLowerCase();
      const keyBaseLower = getPaperFileBase(key).toLowerCase();
      const exists =
        presentFilesByPath.has(normKeyLower) ||
        presentDirsLower.has(normKeyLower) ||
        presentPaperBasesLower.has(keyBaseLower) ||
        presentNamesLower.has(normKeyLower);
      if (!exists && !removedTriageKeys.includes(key)) {
        removedTriageKeys.push(key);
      }
    }
  }

  if (removedTriageKeys.length > 0) {
    try {
      await prunePortableTriageKeys(dirHandle, removedTriageKeys);
    } catch {
      // Missing or invalid state.json is handled by workspace recovery flow.
    }
    await removePaperTriageEntries(workspaceId, removedTriageKeys, dirHandle);
    await removePaperOnlineMetadata(workspaceId, removedTriageKeys);
  }

  return {
    missingPaperIds,
    movedPaperIds,
    removedPaperIds,
    removedTriageKeys,
    removedArtifacts,
    clearedExtractionTarget,
  };
}
