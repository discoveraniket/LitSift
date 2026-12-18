import { useState, useEffect, useRef } from 'react';
import type { WorkspaceFolder, WorkspaceFile } from '../types/layout';
import {
  pickWorkspaceDirectory,
  scanWorkspaceFiles,
  readOrCreateWorkspaceManifest,
  mutateWorkspaceManifest,
  isFileSystemAccessSupported,
  verifyHandlePermission,
  renamePaperWithCascade,
  syncWorkspacePdfRegistry,
} from '../services/fileSystemService';
import { db } from '../services/db';

export interface UseWorkspaceManagerOptions {
  onWorkspaceLoaded?: (
    workspaceId: string,
    files: WorkspaceFile[],
    isFreshOpen: boolean,
  ) => Promise<void> | void;
  onWorkspaceClosed?: () => void;
  onRenameFileCascade?: (
    oldBase: string,
    newBase: string,
    newPdfName: string,
  ) => void;
  onDefaultContentRequested?: (files: WorkspaceFile[]) => void;
}

export function useWorkspaceManager(options: UseWorkspaceManagerOptions = {}) {
  const {
    onWorkspaceLoaded,
    onWorkspaceClosed,
    onRenameFileCascade,
    onDefaultContentRequested,
  } = options;

  // Workspace Folder State (Null by default: No folder opened)
  const [workspaceFolder, setWorkspaceFolder] =
    useState<WorkspaceFolder | null>(null);

  // Modal dialog state for Open / Create Folder
  const [folderModalState, setFolderModalState] = useState<{
    isOpen: boolean;
    mode: 'open' | 'create';
  }>({
    isOpen: false,
    mode: 'open',
  });

  // Auto-restore previous workspace from Dexie on mount if permission exists
  useEffect(() => {
    const restoreLastWorkspace = async () => {
      try {
        const lastId = localStorage.getItem('litsift_active_workspace_id');
        if (!lastId) return;

        const record = await db.workspaces.get(lastId);
        if (record?.handle) {
          const hasPerm = await verifyHandlePermission(
            record.handle,
            false,
            false,
          );
          if (hasPerm) {
            const scannedItems = await scanWorkspaceFiles(record.handle);
            const files: WorkspaceFile[] = scannedItems.map((item) => ({
              name: item.name,
              isDir: item.kind === 'directory',
              path: item.relativePath,
              size: item.size,
              extension: item.extension,
              handle: item.handle,
            }));

            setWorkspaceFolder({
              id: record.id,
              name: record.name,
              path: record.folderName,
              handle: record.handle,
              files,
            });

            await syncWorkspacePdfRegistry(record.handle, files);
            if (onWorkspaceLoaded) {
              await onWorkspaceLoaded(record.id, files, false);
            }
          }
        }
      } catch (e) {
        console.warn('Could not auto-restore last workspace:', e);
      }
    };

    restoreLastWorkspace();
  }, [onWorkspaceLoaded]);

  // Folder Actions: Native File System Access API
  const handleOpenFolderClick = async () => {
    try {
      if (isFileSystemAccessSupported()) {
        const dirHandle = await pickWorkspaceDirectory();
        if (!dirHandle) return; // User cancelled

        const manifest = await readOrCreateWorkspaceManifest(dirHandle);
        const scannedItems = await scanWorkspaceFiles(dirHandle);

        const files: WorkspaceFile[] = scannedItems.map((item) => ({
          name: item.name,
          isDir: item.kind === 'directory',
          path: item.relativePath,
          size: item.size,
          extension: item.extension,
          handle: item.handle,
        }));

        const newFolder: WorkspaceFolder = {
          id: manifest.id,
          name: manifest.name,
          path: dirHandle.name,
          handle: dirHandle,
          files,
        };

        // Persist to Dexie
        await db.workspaces.put({
          id: manifest.id,
          name: manifest.name,
          folderName: dirHandle.name,
          createdAt: manifest.createdAt,
          updatedAt: Date.now(),
          handle: dirHandle,
        });

        localStorage.setItem('litsift_active_workspace_id', manifest.id);

        setWorkspaceFolder(newFolder);
        await syncWorkspacePdfRegistry(dirHandle, files);
        if (onWorkspaceLoaded) {
          await onWorkspaceLoaded(manifest.id, files, true);
        }
      } else {
        // Fallback for non-supporting browsers
        setFolderModalState({ isOpen: true, mode: 'open' });
      }
    } catch (err: unknown) {
      console.error('Error opening workspace:', err);
      setFolderModalState({ isOpen: true, mode: 'open' });
    }
  };

  const refreshInFlightRef = useRef<Promise<void> | null>(null);

  const handleRefreshFolder = async () => {
    const folderHandle = workspaceFolder?.handle;
    if (!folderHandle) return;
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const run = (async () => {
      try {
        const scannedItems = await scanWorkspaceFiles(folderHandle);
        const files: WorkspaceFile[] = scannedItems.map((item) => ({
          name: item.name,
          isDir: item.kind === 'directory',
          path: item.relativePath,
          size: item.size,
          extension: item.extension,
          handle: item.handle,
        }));

        setWorkspaceFolder((prev) => (prev ? { ...prev, files } : null));
        await syncWorkspacePdfRegistry(folderHandle, files);
      } catch (err) {
        console.warn('Failed to refresh folder:', err);
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = run;
    return run;
  };

  const handleRenameWorkspace = async (newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || !workspaceFolder) return;

    const updatedFolder: WorkspaceFolder = {
      ...workspaceFolder,
      name: trimmed,
    };
    setWorkspaceFolder(updatedFolder);

    // Update in Dexie
    if (workspaceFolder.id) {
      await db.workspaces.update(workspaceFolder.id, {
        name: trimmed,
        updatedAt: Date.now(),
      });
    }

    // Update on disk if handle exists without overwriting existing papers/triage
    if (workspaceFolder.handle) {
      try {
        await mutateWorkspaceManifest(workspaceFolder.handle, (manifest) => {
          manifest.name = trimmed;
          return { save: true, result: undefined };
        });
      } catch (err) {
        console.warn('Could not update manifest on disk:', err);
      }
    }
  };

  const handleRenameFile = async (file: WorkspaceFile, newName: string) => {
    if (!workspaceFolder?.handle) return;
    const res = await renamePaperWithCascade(
      workspaceFolder.handle,
      file.name,
      newName,
    );
    if (res.success) {
      if (onRenameFileCascade) {
        onRenameFileCascade(
          file.path || file.name,
          res.newPdfName,
          res.newPdfName,
        );
      }
      await handleRefreshFolder();
    }
  };

  const handleNewFolderClick = () => {
    handleOpenFolderClick();
  };

  const handleFolderSubmit = (name: string) => {
    setWorkspaceFolder({
      name,
      path: `/${name}`,
      files: [],
    });
    if (onDefaultContentRequested) {
      onDefaultContentRequested([]);
    }
  };

  const handleCloseFolder = () => {
    setWorkspaceFolder(null);
    localStorage.removeItem('litsift_active_workspace_id');
    if (onWorkspaceClosed) {
      onWorkspaceClosed();
    }
  };

  return {
    workspaceFolder,
    setWorkspaceFolder,
    folderModalState,
    setFolderModalState,
    handleOpenFolderClick,
    handleRefreshFolder,
    handleRenameWorkspace,
    handleRenameFile,
    handleNewFolderClick,
    handleFolderSubmit,
    handleCloseFolder,
  };
}
