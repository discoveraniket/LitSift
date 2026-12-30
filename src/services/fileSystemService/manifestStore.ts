import { verifyHandlePermission } from '../workspaceAccessService';
import type { WorkspaceManifest } from './types';
import { notifyWorkspaceFileChanged } from './events';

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
