import {
  normalizeWorkspacePath,
  verifyHandlePermission,
} from '../workspaceAccessService';
import type {
  CreateWorkspaceFileOptions,
  RemovableDirectoryHandle,
  WorkspaceFileChangeSource,
} from './types';
import { notifyWorkspaceFileChanged } from './events';
import {
  ensureWritePermission,
  renameFileHandle,
  resolveDirectoryPath,
  writeWorkspaceFileContent,
} from './handleIo';
import { mutateWorkspaceManifest } from './manifestStore';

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
