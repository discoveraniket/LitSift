import { useState, useEffect, useRef, useCallback } from 'react';
import type { WorkspaceFolder, WorkspaceFile } from '../types/layout';
import {
  pickWorkspaceDirectory,
  scanWorkspaceFilesDetailed,
  readOrCreateWorkspaceManifest,
  mutateWorkspaceManifest,
  isFileSystemAccessSupported,
  verifyHandlePermission,
  renamePaperWithCascade,
  syncWorkspacePdfRegistry,
  type ScannedFileItem,
} from '../services/fileSystemService';
import { reconcileWorkspaceWithDisk } from '../services/workspaceReconciliationService';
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

function mapScannedToWorkspaceFiles(items: ScannedFileItem[]): WorkspaceFile[] {
  return items.map((item) => ({
    name: item.name,
    isDir: item.kind === 'directory',
    path: item.relativePath,
    size: item.size,
    extension: item.extension,
    handle: item.handle,
  }));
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
  const [reconciliationWarning, setReconciliationWarning] = useState<{
    missingCount: number;
    missingPaperIds: string[];
  } | null>(null);

  const runPostScanSync = useCallback(
    async (
      handle: FileSystemDirectoryHandle,
      workspaceId: string,
      scanResult: Awaited<ReturnType<typeof scanWorkspaceFilesDetailed>>,
      files: WorkspaceFile[],
      allowEmptyPrune = false,
    ) => {
      try {
        const recon = await reconcileWorkspaceWithDisk(
          handle,
          workspaceId,
          scanResult,
          { allowEmptyPrune },
        );
        if (recon.needsConfirmation) {
          setReconciliationWarning({
            missingCount: recon.missingPaperIds.length,
            missingPaperIds: recon.missingPaperIds,
          });
        } else {
          setReconciliationWarning(null);
        }
      } catch (reconErr) {
        console.warn(
          'Workspace reconciliation skipped due to error:',
          reconErr,
        );
      }
      await syncWorkspacePdfRegistry(handle, files);
    },
    [],
  );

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
          const scanResult = await scanWorkspaceFilesDetailed(handle);
          const files = mapScannedToWorkspaceFiles(scanResult.items);
          setWorkspaceFolder((current) =>
            current?.id === manifest.id ? { ...current, files } : current,
          );
          await runPostScanSync(handle, manifest.id, scanResult, files);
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
            const scanResult = await scanWorkspaceFilesDetailed(record.handle);
            const files = mapScannedToWorkspaceFiles(scanResult.items);

            setWorkspaceFolder({
              id: manifest.id,
              name: manifest.name,
              path: record.folderName,
              handle: record.handle,
              files,
            });

            await runPostScanSync(
              record.handle,
              manifest.id,
              scanResult,
              files,
            );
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
  }, [onWorkspaceLoaded, runPostScanSync]);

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
        const scanResult = await scanWorkspaceFilesDetailed(dirHandle);
        const files = mapScannedToWorkspaceFiles(scanResult.items);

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
        await runPostScanSync(dirHandle, manifest.id, scanResult, files);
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

  const handleRefreshFolder = async (options?: {
    allowEmptyPrune?: boolean;
  }) => {
    const folderHandle = workspaceFolder?.handle;
    if (!folderHandle) return;
    if (refreshInFlightRef.current && !options?.allowEmptyPrune) {
      return refreshInFlightRef.current;
    }

    const run = (async () => {
      try {
        const scanResult = await scanWorkspaceFilesDetailed(folderHandle);
        const files = mapScannedToWorkspaceFiles(scanResult.items);

        setWorkspaceFolder((prev) => (prev ? { ...prev, files } : null));
        if (workspaceFolder?.id) {
          await runPostScanSync(
            folderHandle,
            workspaceFolder.id,
            scanResult,
            files,
            options?.allowEmptyPrune,
          );
        } else {
          await syncWorkspacePdfRegistry(folderHandle, files);
        }
      } catch (err) {
        console.warn('Failed to refresh folder:', err);
      } finally {
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = run;
    return run;
  };

  const confirmEmptyPrune = async () => {
    setReconciliationWarning(null);
    await handleRefreshFolder({ allowEmptyPrune: true });
  };

  const dismissReconciliationWarning = () => {
    setReconciliationWarning(null);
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
    reconciliationWarning,
    confirmEmptyPrune,
    dismissReconciliationWarning,
  };
}
