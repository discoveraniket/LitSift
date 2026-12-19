/**
 * Paper Triage Service
 * Local-first, portable triage management (Pending, Done, Review, Deleted).
 * Synchronizes with Dexie, localStorage, and the workspace's litsift.json manifest.
 */

import { db, type PaperTriageStatus } from './db';
import {
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
} from './fileSystemService';
import { savePortableSection } from './workspaceStateService';

export type { PaperTriageStatus };

export interface TriageChange {
  fileBase: string;
  previousStatus: PaperTriageStatus;
  newStatus: PaperTriageStatus;
}

export interface TriageHistoryAction {
  workspaceId: string;
  changes: TriageChange[];
  description: string;
  timestamp: number;
}

const LOCAL_STORAGE_KEY_PREFIX = 'litsift_triage_';
const MAX_UNDO_STACK = 50;

// In-memory cache: workspaceId -> Map<fileBase, PaperTriageStatus>
const triageCache = new Map<string, Map<string, PaperTriageStatus>>();

// Undo / Redo history stacks
const undoStack: TriageHistoryAction[] = [];
const redoStack: TriageHistoryAction[] = [];

/**
 * Returns true for temporary swap/lock/manifest filenames (e.g. Chromium `*.crswap`)
 * that must never be indexed or persisted as paper triage records.
 */
export function isNonPaperTriageKey(fileBase: string): boolean {
  const trimmed = fileBase.trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    trimmed.startsWith('.') ||
    trimmed.startsWith('~$') ||
    lower === 'litsift.json' ||
    lower.startsWith('litsift.json.') ||
    lower.endsWith('.crswap') ||
    lower.endsWith('.tmp') ||
    lower.endsWith('.part') ||
    lower.endsWith('.swp') ||
    lower.endsWith('.meta.json')
  );
}

function getCache(workspaceId: string): Map<string, PaperTriageStatus> {
  let cache = triageCache.get(workspaceId);
  if (!cache) {
    cache = new Map<string, PaperTriageStatus>();
    triageCache.set(workspaceId, cache);
    // Hydrate from localStorage while purging any stale non-paper keys
    try {
      const raw = localStorage.getItem(
        `${LOCAL_STORAGE_KEY_PREFIX}${workspaceId}`,
      );
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, PaperTriageStatus>;
        let prunedStale = false;
        for (const [k, v] of Object.entries(parsed)) {
          if (isNonPaperTriageKey(k)) {
            prunedStale = true;
            continue;
          }
          cache.set(k, v);
        }
        if (prunedStale) {
          persistToLocalStorage(workspaceId, cache);
        }
      }
    } catch {
      // Ignore parse failure
    }
  }
  return cache;
}

function persistToLocalStorage(
  workspaceId: string,
  cache: Map<string, PaperTriageStatus>,
) {
  try {
    const obj: Record<string, PaperTriageStatus> = {};
    for (const [k, v] of cache.entries()) {
      obj[k] = v;
    }
    localStorage.setItem(
      `${LOCAL_STORAGE_KEY_PREFIX}${workspaceId}`,
      JSON.stringify(obj),
    );
  } catch (err) {
    console.warn('Failed to cache triage in localStorage:', err);
  }
}

/**
 * Initialize triage state for a workspace. Prioritizes litsift.json, then Dexie, then cache.
 */
export async function initWorkspaceTriage(
  workspaceId: string,
  dirHandle?: FileSystemDirectoryHandle,
): Promise<Record<string, PaperTriageStatus>> {
  const cache = getCache(workspaceId);

  // 1. Try reading from litsift.json inside folder and purge stale non-paper entries
  if (dirHandle) {
    try {
      const manifest = await readOrCreateWorkspaceManifest(dirHandle);
      if (manifest.triage) {
        let manifestPruned = false;
        for (const [fileBase, status] of Object.entries(manifest.triage)) {
          if (isNonPaperTriageKey(fileBase)) {
            delete manifest.triage[fileBase];
            manifestPruned = true;
            continue;
          }
          cache.set(fileBase, status);
        }
        if (manifestPruned) {
          await saveWorkspaceManifest(dirHandle, manifest);
        }
      }
    } catch (err) {
      console.warn('Could not read triage from litsift.json:', err);
    }
  }

  // 2. Hydrate any Dexie records not already present and purge stale non-paper rows
  try {
    const records = await db.paperTriage
      .where('workspaceId')
      .equals(workspaceId)
      .toArray();
    const staleDbIds: number[] = [];
    for (const rec of records) {
      if (isNonPaperTriageKey(rec.fileBase)) {
        if (rec.id !== undefined) staleDbIds.push(rec.id);
        continue;
      }
      if (!cache.has(rec.fileBase)) {
        cache.set(rec.fileBase, rec.status);
      }
    }
    if (staleDbIds.length > 0) {
      await db.paperTriage.bulkDelete(staleDbIds);
    }
  } catch (err) {
    console.warn('Could not read triage from Dexie:', err);
  }

  persistToLocalStorage(workspaceId, cache);
  if (workspaceId) {
    void savePortableSection('triage', getAllPaperStatuses(workspaceId)).catch(
      (err: unknown) =>
        console.warn('Failed to persist workspace triage:', err),
    );
  }
  return getAllPaperStatuses(workspaceId);
}

export function getPaperStatus(
  workspaceId: string,
  fileBase: string,
): PaperTriageStatus {
  return getCache(workspaceId).get(fileBase) || 'pending';
}

export function getAllPaperStatuses(
  workspaceId: string,
): Record<string, PaperTriageStatus> {
  const cache = getCache(workspaceId);
  const result: Record<string, PaperTriageStatus> = {};
  for (const [k, v] of cache.entries()) {
    if (!isNonPaperTriageKey(k)) {
      result[k] = v;
    }
  }
  return result;
}

/**
 * Persist triage status changes to memory, localStorage, Dexie, and litsift.json.
 */
export async function batchSetPaperStatus(
  workspaceId: string,
  fileBases: string[],
  newStatus: PaperTriageStatus,
  dirHandle?: FileSystemDirectoryHandle,
  recordUndo = true,
): Promise<TriageChange[]> {
  if (fileBases.length === 0) return [];
  const cache = getCache(workspaceId);
  const changes: TriageChange[] = [];

  for (const fileBase of fileBases) {
    if (isNonPaperTriageKey(fileBase)) continue;
    const previousStatus = cache.get(fileBase) || 'pending';
    if (previousStatus !== newStatus) {
      cache.set(fileBase, newStatus);
      changes.push({ fileBase, previousStatus, newStatus });
    }
  }

  if (changes.length === 0) return [];

  persistToLocalStorage(workspaceId, cache);
  void savePortableSection('triage', getAllPaperStatuses(workspaceId)).catch(
    (err: unknown) => console.warn('Failed to persist workspace triage:', err),
  );

  // Record into Undo stack
  if (recordUndo) {
    undoStack.push({
      workspaceId,
      changes,
      description: `Moved ${changes.length} paper${changes.length > 1 ? 's' : ''} to ${newStatus}`,
      timestamp: Date.now(),
    });
    if (undoStack.length > MAX_UNDO_STACK) undoStack.shift();
    redoStack.length = 0; // Clear redo on fresh user action
  }

  // Async update Dexie
  try {
    await db.transaction('rw', db.paperTriage, async () => {
      for (const change of changes) {
        const existing = await db.paperTriage
          .where('[workspaceId+fileBase]')
          .equals([workspaceId, change.fileBase])
          .first();
        if (existing?.id !== undefined) {
          await db.paperTriage.update(existing.id, {
            status: newStatus,
            updatedAt: Date.now(),
          });
        } else {
          await db.paperTriage.add({
            workspaceId,
            fileBase: change.fileBase,
            status: newStatus,
            updatedAt: Date.now(),
          });
        }
      }
    });
  } catch (err) {
    console.warn('Failed to update Dexie paperTriage:', err);
  }

  // Async sync to litsift.json
  if (dirHandle) {
    saveTriageToManifest(dirHandle, workspaceId).catch((err) =>
      console.warn('Failed to save triage to manifest:', err),
    );
  }

  // Broadcast event for UI and Agent listeners
  window.dispatchEvent(
    new CustomEvent('litsift-triage-updated', {
      detail: { workspaceId, changes, newStatus },
    }),
  );

  return changes;
}

export async function setPaperStatus(
  workspaceId: string,
  fileBase: string,
  newStatus: PaperTriageStatus,
  dirHandle?: FileSystemDirectoryHandle,
  recordUndo = true,
): Promise<void> {
  await batchSetPaperStatus(
    workspaceId,
    [fileBase],
    newStatus,
    dirHandle,
    recordUndo,
  );
}

export async function saveTriageToManifest(
  dirHandle: FileSystemDirectoryHandle,
  workspaceId: string,
): Promise<void> {
  try {
    const manifest = await readOrCreateWorkspaceManifest(dirHandle);
    manifest.triage = getAllPaperStatuses(workspaceId);
    manifest.updatedAt = Date.now();
    await saveWorkspaceManifest(dirHandle, manifest);
  } catch (err) {
    console.warn('Could not save triage to litsift.json:', err);
  }
}

export function canUndo(): boolean {
  return undoStack.length > 0;
}

export function canRedo(): boolean {
  return redoStack.length > 0;
}

export async function undoLastAction(
  dirHandle?: FileSystemDirectoryHandle,
): Promise<TriageHistoryAction | null> {
  const action = undoStack.pop();
  if (!action) return null;

  const { workspaceId, changes } = action;
  const cache = getCache(workspaceId);
  const revertedChanges: TriageChange[] = [];

  for (const change of changes) {
    cache.set(change.fileBase, change.previousStatus);
    revertedChanges.push({
      fileBase: change.fileBase,
      previousStatus: change.newStatus,
      newStatus: change.previousStatus,
    });
  }

  persistToLocalStorage(workspaceId, cache);
  void savePortableSection('triage', getAllPaperStatuses(workspaceId)).catch(
    (err: unknown) => console.warn('Failed to persist workspace triage:', err),
  );
  redoStack.push(action);

  if (dirHandle) {
    saveTriageToManifest(dirHandle, workspaceId).catch(() => {});
  }

  window.dispatchEvent(
    new CustomEvent('litsift-triage-updated', {
      detail: { workspaceId, changes: revertedChanges },
    }),
  );

  return action;
}

export async function redoLastAction(
  dirHandle?: FileSystemDirectoryHandle,
): Promise<TriageHistoryAction | null> {
  const action = redoStack.pop();
  if (!action) return null;

  const { workspaceId, changes } = action;
  const cache = getCache(workspaceId);

  for (const change of changes) {
    cache.set(change.fileBase, change.newStatus);
  }

  persistToLocalStorage(workspaceId, cache);
  void savePortableSection('triage', getAllPaperStatuses(workspaceId)).catch(
    (err: unknown) => console.warn('Failed to persist workspace triage:', err),
  );
  undoStack.push(action);

  if (dirHandle) {
    saveTriageToManifest(dirHandle, workspaceId).catch(() => {});
  }

  window.dispatchEvent(
    new CustomEvent('litsift-triage-updated', {
      detail: { workspaceId, changes },
    }),
  );

  return action;
}
