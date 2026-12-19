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
import {
  applyPortableWorkspaceState,
  initializeWorkspaceState,
  restoreWorkspaceStateBackup,
  reinitializeWorkspaceState,
  setActivePortableWorkspace,
  type PortableWorkspaceState,
} from '../services/workspaceStateService';
import { setPortableGridWorkspace } from '../services/gridStateService';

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
  const [recoveryRequest, setRecoveryRequest] = useState<{
    handle: FileSystemDirectoryHandle;
    workspaceId: string;
    error: string;
  } | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);

  const finishRecovery = async (choice: 'restore' | 'reinitialize') => {
    if (!recoveryRequest) return;
    setIsRecovering(true);
    setRecoveryError(null);
    const { handle, workspaceId } = recoveryRequest;
    try {
      const hasPermission = await verifyHandlePermission(handle, true, true);
      if (!hasPermission) {
        throw new Error(
          'LitSift needs read/write access to this folder. Cancel this dialog and select the workspace folder again to renew access.',
        );
      }
      const state =
        choice === 'restore'
          ? await restoreWorkspaceStateBackup(handle)
          : await reinitializeWorkspaceState(handle, workspaceId);
      applyPortableWorkspaceState(state, workspaceId);
      setActivePortableWorkspace(handle, workspaceId);
      setPortableGridWorkspace(handle, workspaceId);
      const manifest = await readOrCreateWorkspaceManifest(handle);
      const folder: WorkspaceFolder = {
        id: manifest.id,
        name: manifest.name,
        path: handle.name,
        handle,
        files: [],
      };
      setWorkspaceFolder(folder);
      await db.workspaces.put({
        id: manifest.id,
        name: manifest.name,
        folderName: handle.name,
        createdAt: manifest.createdAt,
        updatedAt: Date.now(),
        handle,
      });
      localStorage.setItem('litsift_active_workspace_id', manifest.id);
      setRecoveryRequest(null);
      setRecoveryError(null);

      // Folder scanning can be slow for large paper collections. The managed
      // state is restored, so dismiss the blocking recovery dialog first.
      void (async () => {
        try {
          const scanned = await scanWorkspaceFiles(handle);
          const files: WorkspaceFile[] = scanned.map((item) => ({
            name: item.name,
            isDir: item.kind === 'directory',
            path: item.relativePath,
            size: item.size,
            extension: item.extension,
            handle: item.handle,
          }));
          setWorkspaceFolder((current) =>
            current?.id === manifest.id ? { ...current, files } : current,
          );
          await syncWorkspacePdfRegistry(handle, files);
          await onWorkspaceLoaded?.(manifest.id, files, true);
        } catch (error) {
          console.warn(
            'Workspace recovered, but its file list could not refresh:',
            error,
          );
        }
      })();
    } catch (error) {
      setRecoveryError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsRecovering(false);
    }
  };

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
            const manifest = await readOrCreateWorkspaceManifest(record.handle);
            let portableState: PortableWorkspaceState;
            try {
              portableState = await initializeWorkspaceState(
                record.handle,
                manifest.id,
                manifest.activeExtractionTarget,
              );
            } catch (error) {
              setRecoveryRequest({
                handle: record.handle,
                workspaceId: manifest.id,
                error: error instanceof Error ? error.message : String(error),
              });
              return;
            }
            applyPortableWorkspaceState(portableState, manifest.id);
            setActivePortableWorkspace(record.handle, manifest.id);
            setPortableGridWorkspace(record.handle, manifest.id);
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
              id: manifest.id,
              name: manifest.name,
              path: record.folderName,
              handle: record.handle,
              files,
            });

            await syncWorkspacePdfRegistry(record.handle, files);
            if (onWorkspaceLoaded) {
              await onWorkspaceLoaded(manifest.id, files, false);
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
        let portableState: PortableWorkspaceState;
        try {
          portableState = await initializeWorkspaceState(
            dirHandle,
            manifest.id,
            manifest.activeExtractionTarget,
          );
        } catch (error) {
          setRecoveryRequest({
            handle: dirHandle,
            workspaceId: manifest.id,
            error: error instanceof Error ? error.message : String(error),
          });
          return;
        }
        applyPortableWorkspaceState(portableState, manifest.id);
        setActivePortableWorkspace(dirHandle, manifest.id);
        setPortableGridWorkspace(dirHandle, manifest.id);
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
    setActivePortableWorkspace(null, null);
    setPortableGridWorkspace(null, null);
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
    recoveryRequest,
    recoveryError,
    isRecovering,
    finishRecovery,
    dismissRecovery: () => setRecoveryRequest(null),
    handleOpenFolderClick,
    handleRefreshFolder,
    handleRenameWorkspace,
    handleRenameFile,
    handleNewFolderClick,
    handleFolderSubmit,
    handleCloseFolder,
  };
}
