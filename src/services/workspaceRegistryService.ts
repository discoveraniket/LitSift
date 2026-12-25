import { db, type WorkspaceRecord } from './db';
import { verifyHandlePermission } from './workspaceAccessService';

export const ACTIVE_WORKSPACE_STORAGE_KEY = 'litsift_active_workspace_id';

export interface WorkspaceRegistryStore {
  list(limit: number): Promise<WorkspaceRecord[]>;
  get(id: string): Promise<WorkspaceRecord | undefined>;
  put(record: WorkspaceRecord): Promise<void>;
  delete(id: string): Promise<void>;
}

const defaultDexieStore: WorkspaceRegistryStore = {
  async list(limit: number): Promise<WorkspaceRecord[]> {
    return db.workspaces.orderBy('updatedAt').reverse().limit(limit).toArray();
  },
  async get(id: string): Promise<WorkspaceRecord | undefined> {
    return db.workspaces.get(id);
  },
  async put(record: WorkspaceRecord): Promise<void> {
    await db.workspaces.put(record);
  },
  async delete(id: string): Promise<void> {
    await db.workspaces.delete(id);
  },
};

export function isMissingDirectoryError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  return (
    'name' in error && (error as { name?: unknown }).name === 'NotFoundError'
  );
}

export async function listRecentWorkspaces(
  limit = 20,
  store: WorkspaceRegistryStore = defaultDexieStore,
): Promise<WorkspaceRecord[]> {
  try {
    return await store.list(limit);
  } catch (err) {
    console.warn('Could not list recent workspaces:', err);
    return [];
  }
}

export async function getWorkspaceRecord(
  id: string,
  store: WorkspaceRegistryStore = defaultDexieStore,
): Promise<WorkspaceRecord | undefined> {
  return store.get(id);
}

export async function upsertWorkspaceRecord(
  record: WorkspaceRecord,
  store: WorkspaceRegistryStore = defaultDexieStore,
): Promise<void> {
  await store.put(record);
}

export async function removeWorkspaceRecord(
  id: string,
  store: WorkspaceRegistryStore = defaultDexieStore,
): Promise<void> {
  await store.delete(id);
  try {
    if (localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY) === id) {
      localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export async function getReconnectCandidate(
  activeId: string | null,
  store: WorkspaceRegistryStore = defaultDexieStore,
  checkPermission: (
    handle: FileSystemHandle,
    readWrite?: boolean,
    requestIfNeeded?: boolean,
  ) => Promise<boolean> = verifyHandlePermission,
): Promise<WorkspaceRecord | null> {
  if (!activeId) return null;
  const record = await store.get(activeId);
  if (!record?.handle) return null;
  const hasPermission = await checkPermission(record.handle, false, false);
  return hasPermission ? null : record;
}

export function formatRelativeWorkspaceTime(
  timestamp: number,
  now = Date.now(),
): string {
  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  return `${Math.floor(diffMonths / 12)}y ago`;
}
