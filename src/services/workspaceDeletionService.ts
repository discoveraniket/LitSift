/**
 * Workspace Deletion Service.
 * Cleanly removes either LitSift's managed metadata (`litsift.json` + `.litsift/`)
 * or every file and subfolder inside the workspace directory, plus all Dexie,
 * localStorage, and in-memory caches.
 *
 * NOTE: The browser File System Access API cannot delete the root directory handle
 * itself; only its contents can be removed.
 */

import { db } from './db';
import { ensureWritePermission } from './fileSystemService';
import {
  resetGridHistoryForWorkspace,
  setPortableGridWorkspace,
} from './gridStateService';
import { invalidateTriageCache } from './paperTriageService';
import { removeWorkspaceRecord } from './workspaceRegistryService';
import {
  clearActiveBrowserWorkspaceState,
  flushPortableWorkspaceWrites,
  setActivePortableWorkspace,
} from './workspaceStateService';

export type WorkspaceDeleteMode = 'data_only' | 'all_contents';

export interface DeleteWorkspaceOptions {
  requestPermission?: boolean;
  /** Skip browser/Dexie cleanup (useful in pure filesystem tests). */
  skipBrowserCleanup?: boolean;
}

export interface DeleteWorkspaceResult {
  mode: WorkspaceDeleteMode;
  removedEntries: string[];
  failedEntries: Array<{ name: string; error: string }>;
}

type RemovableDirHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterable<
    [string, FileSystemFileHandle | FileSystemDirectoryHandle]
  >;
  removeEntry: (
    name: string,
    options?: { recursive?: boolean },
  ) => Promise<void>;
};

function isNotFoundError(err: unknown): boolean {
  return (
    (err instanceof DOMException || err instanceof Error) &&
    err.name === 'NotFoundError'
  );
}

/**
 * Purges all Dexie, localStorage, and in-memory state belonging to `workspaceId`.
 */
export async function purgeWorkspaceBrowserData(
  workspaceId: string,
): Promise<void> {
  try {
    await db.transaction(
      'rw',
      [db.paperTriage, db.paperOnlineMetadata],
      async () => {
        const triageIds = (
          await db.paperTriage
            .where('workspaceId')
            .equals(workspaceId)
            .toArray()
        )
          .map((r) => r.id)
          .filter((id): id is number => id !== undefined);
        if (triageIds.length > 0) {
          await db.paperTriage.bulkDelete(triageIds);
        }

        const metaIds = (
          await db.paperOnlineMetadata
            .where('workspaceId')
            .equals(workspaceId)
            .toArray()
        )
          .map((r) => r.id)
          .filter((id): id is number => id !== undefined);
        if (metaIds.length > 0) {
          await db.paperOnlineMetadata.bulkDelete(metaIds);
        }
      },
    );
  } catch (err) {
    console.warn('Could not purge Dexie records for deleted workspace:', err);
  }

  try {
    await removeWorkspaceRecord(workspaceId);
  } catch (err) {
    console.warn('Could not remove workspace from recent registry:', err);
  }

  invalidateTriageCache(workspaceId);
  clearActiveBrowserWorkspaceState(workspaceId);
  resetGridHistoryForWorkspace();
}

/**
 * Deletes either LitSift's managed metadata (`data_only`) or every entry inside
 * the workspace folder (`all_contents`), detaching portable writers first so no
 * queued write can recreate `.litsift/state.json` after deletion.
 */
export async function deleteWorkspaceData(
  dirHandle: FileSystemDirectoryHandle,
  workspaceId: string,
  mode: WorkspaceDeleteMode,
  options: DeleteWorkspaceOptions = {},
): Promise<DeleteWorkspaceResult> {
  // 1. Ensure write permission before detaching state so denials leave the workspace intact
  await ensureWritePermission(dirHandle, options.requestPermission ?? true);

  // 2. Drain pending writes and detach portable handles BEFORE removing .litsift/
  await flushPortableWorkspaceWrites();
  setActivePortableWorkspace(null, null);
  setPortableGridWorkspace(null, null);

  const removable = dirHandle as RemovableDirHandle;
  const removedEntries: string[] = [];
  const failedEntries: Array<{ name: string; error: string }> = [];

  if (mode === 'data_only') {
    for (const target of ['litsift.json', '.litsift']) {
      try {
        await removable.removeEntry(target, { recursive: true });
        removedEntries.push(target);
      } catch (err) {
        if (!isNotFoundError(err)) {
          failedEntries.push({
            name: target,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  } else {
    const names: string[] = [];
    for await (const [name] of removable.entries()) {
      names.push(name);
    }

    for (const name of names) {
      try {
        await removable.removeEntry(name, { recursive: true });
        removedEntries.push(name);
      } catch (err) {
        if (!isNotFoundError(err)) {
          failedEntries.push({
            name,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  }

  if (failedEntries.length > 0) {
    const summary = failedEntries
      .map((f) => `${f.name} (${f.error})`)
      .join(', ');
    throw new Error(`Could not remove all workspace entries: ${summary}`);
  }

  if (!options.skipBrowserCleanup) {
    await purgeWorkspaceBrowserData(workspaceId);
  }

  return { mode, removedEntries, failedEntries };
}
