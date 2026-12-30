import {
  normalizeWorkspacePath,
  verifyHandlePermission,
} from '../workspaceAccessService';
import type { RemovableDirectoryHandle, WritableFileHandle } from './types';
import { notifyWorkspaceFileChanged } from './events';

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
