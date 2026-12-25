import { useState, useEffect, useRef, useCallback } from 'react';
import type { WorkspaceFolder, WorkspaceFile } from '../types/layout';
import {
  pickWorkspaceDirectory,
  scanWorkspaceFilesDetailed,
  fileExistsOnDisk,
  readOrCreateWorkspaceManifest,
  mutateWorkspaceManifest,
  isFileSystemAccessSupported,
  verifyHandlePermission,
  renamePaperWithCascade,
  syncWorkspacePdfRegistry,
  type ScannedFileItem,
  type WorkspaceManifest,
} from '../services/fileSystemService';
import { invalidateTriageCache } from '../services/paperTriageService';
import { reconcileWorkspaceWithDisk } from '../services/workspaceReconciliationService';
import { db, type WorkspaceRecord } from '../services/db';
import {
  applyPortableWorkspaceState,
  clearActiveBrowserWorkspaceState,
  flushPortableWorkspaceWrites,
  initializeWorkspaceState,
  readPortableWorkspaceState,
  resetWorkspaceStateFresh,
  restoreWorkspaceStateBackup,
  reinitializeWorkspaceState,
  setActivePortableWorkspace,
  type PortableWorkspaceState,
} from '../services/workspaceStateService';
import {
  resetGridHistoryForWorkspace,
  setPortableGridWorkspace,
} from '../services/gridStateService';
import {
  deleteWorkspaceData,
  type WorkspaceDeleteMode,
} from '../services/workspaceDeletionService';
import {
  ACTIVE_WORKSPACE_STORAGE_KEY,
  getReconnectCandidate,
  getWorkspaceRecord,
  isMissingDirectoryError,
  listRecentWorkspaces,
  removeWorkspaceRecord,
  upsertWorkspaceRecord,
} from '../services/workspaceRegistryService';

export interface UseWorkspaceManagerOptions {
  onBeforeWorkspaceSwitch?: () => Promise<void> | void;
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

export interface WorkspaceSwitchError {
  message: string;
  workspaceId?: string;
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
    onBeforeWorkspaceSwitch,
    onWorkspaceLoaded,
    onWorkspaceClosed,
    onRenameFileCascade,
    onDefaultContentRequested,
  } = options;

  // Keep latest callbacks in refs so mount auto-restore runs once cleanly
  const onBeforeWorkspaceSwitchRef = useRef(onBeforeWorkspaceSwitch);
  const onWorkspaceLoadedRef = useRef(onWorkspaceLoaded);
  onBeforeWorkspaceSwitchRef.current = onBeforeWorkspaceSwitch;
  onWorkspaceLoadedRef.current = onWorkspaceLoaded;

  // Workspace Folder State (Null by default: No folder opened)
  const [workspaceFolder, setWorkspaceFolder] =
    useState<WorkspaceFolder | null>(null);
  const [recentWorkspaces, setRecentWorkspaces] = useState<WorkspaceRecord[]>(
    [],
  );
  const [pendingReconnect, setPendingReconnect] =
    useState<WorkspaceRecord | null>(null);
  const [isSwitchingWorkspace, setIsSwitchingWorkspace] = useState(false);
  const [workspaceSwitchError, setWorkspaceSwitchError] =
    useState<WorkspaceSwitchError | null>(null);

  // Modal dialog state for Open / Create Folder fallback
  const [folderModalState, setFolderModalState] = useState<{
    isOpen: boolean;
    mode: 'open' | 'create';
  }>({
    isOpen: false,
    mode: 'open',
  });
  const [recoveryRequest, setRecoveryRequest] = useState<{
    handle: FileSystemDirectoryHandle;
    workspaceId?: string;
    reason: 'corrupt_state' | 'missing_manifest';
    error: string;
    isFreshOpen?: boolean;
    folderName?: string;
  } | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isRecovering, setIsRecovering] = useState(false);
  const [reconciliationWarning, setReconciliationWarning] = useState<{
    missingCount: number;
    missingPaperIds: string[];
  } | null>(null);

  const refreshRecentWorkspaces = useCallback(async () => {
    const recent = await listRecentWorkspaces();
    setRecentWorkspaces(recent);
    return recent;
  }, []);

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

  const commitActivatedWorkspace = useCallback(
    async (
      handle: FileSystemDirectoryHandle,
      manifest: WorkspaceManifest,
      state: PortableWorkspaceState,
      folderName: string,
    ) => {
      await onBeforeWorkspaceSwitchRef.current?.();
      await flushPortableWorkspaceWrites();

      invalidateTriageCache(manifest.id);
      applyPortableWorkspaceState(state, manifest.id);
      resetGridHistoryForWorkspace();
      setActivePortableWorkspace(handle, manifest.id);
      setPortableGridWorkspace(handle, manifest.id);

      await upsertWorkspaceRecord({
        id: manifest.id,
        name: manifest.name,
        folderName,
        createdAt: manifest.createdAt,
        updatedAt: Date.now(),
        handle,
      });
      localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, manifest.id);
      setPendingReconnect(null);
    },
    [],
  );

  /**
   * Unified activation path for mount restore, native folder picker, and Recent switching.
   * Verifies permission, manifest, and .litsift/state.json BEFORE swapping active workspace state,
   * so failures leave the currently open workspace intact.
   */
  const activateWorkspaceHandle = useCallback(
    async (
      handle: FileSystemDirectoryHandle,
      opts: {
        isFreshOpen: boolean;
        requestPermission: boolean;
        workspaceIdHint?: string;
        folderNameHint?: string;
      },
    ): Promise<boolean> => {
      setIsSwitchingWorkspace(true);
      setWorkspaceSwitchError(null);
      try {
        const hasPerm = await verifyHandlePermission(
          handle,
          opts.requestPermission,
          opts.requestPermission,
        );
        if (!hasPerm) {
          if (opts.requestPermission) {
            setWorkspaceSwitchError({
              message:
                'Permission to access this folder was denied. Grant read/write access or choose the folder again.',
              workspaceId: opts.workspaceIdHint,
            });
          }
          return false;
        }

        const folderName = opts.folderNameHint || handle.name;
        const hasManifest = await fileExistsOnDisk(handle, 'litsift.json');

        let existingPortableState: PortableWorkspaceState | null = null;
        try {
          existingPortableState = await readPortableWorkspaceState(handle);
        } catch (error) {
          const manifest = await readOrCreateWorkspaceManifest(handle);
          setRecoveryRequest({
            handle,
            workspaceId: manifest.id,
            reason: 'corrupt_state',
            error: error instanceof Error ? error.message : String(error),
            isFreshOpen: opts.isFreshOpen,
            folderName,
          });
          return false;
        }

        // Split-brain guard: litsift.json was deleted while hidden .litsift/state.json survived.
        // Never silently adopt orphaned chat/triage/grid state or silently wipe it.
        if (!hasManifest && existingPortableState !== null) {
          setRecoveryRequest({
            handle,
            reason: 'missing_manifest',
            error:
              'Found existing hidden .litsift/ workspace data (chat history, triage categories, or Data Grid), but litsift.json is missing.',
            isFreshOpen: opts.isFreshOpen,
            folderName,
          });
          return false;
        }

        const manifest = await readOrCreateWorkspaceManifest(handle);
        const portableState =
          existingPortableState ??
          (await initializeWorkspaceState(
            handle,
            manifest.id,
            manifest.activeExtractionTarget,
          ));

        await commitActivatedWorkspace(
          handle,
          manifest,
          portableState,
          folderName,
        );
        setReconciliationWarning(null);

        const scanResult = await scanWorkspaceFilesDetailed(handle);
        const files = mapScannedToWorkspaceFiles(scanResult.items);

        // Reconcile disk truth BEFORE mounting/updating React triage consumers
        // so initWorkspaceTriage never races and overwrites .litsift/state.json with stale keys.
        await runPostScanSync(handle, manifest.id, scanResult, files);

        setWorkspaceFolder({
          id: manifest.id,
          name: manifest.name,
          path: folderName,
          handle,
          files,
        });

        await refreshRecentWorkspaces();
        await onWorkspaceLoadedRef.current?.(
          manifest.id,
          files,
          opts.isFreshOpen,
        );
        return true;
      } catch (err) {
        if (isMissingDirectoryError(err)) {
          setWorkspaceSwitchError({
            message:
              'This folder could not be found on disk (it may have been moved or deleted).',
            workspaceId: opts.workspaceIdHint,
          });
        } else {
          setWorkspaceSwitchError({
            message:
              err instanceof Error
                ? err.message
                : 'Could not open this workspace folder.',
            workspaceId: opts.workspaceIdHint,
          });
        }
        return false;
      } finally {
        setIsSwitchingWorkspace(false);
      }
    },
    [commitActivatedWorkspace, refreshRecentWorkspaces, runPostScanSync],
  );

  const finishRecovery = async (choice: 'restore' | 'reinitialize') => {
    if (!recoveryRequest) return;
    setIsRecovering(true);
    setRecoveryError(null);
    const { handle, workspaceId, reason, isFreshOpen, folderName } =
      recoveryRequest;
    try {
      const hasPermission = await verifyHandlePermission(handle, true, true);
      if (!hasPermission) {
        throw new Error(
          'LitSift needs read/write access to this folder. Cancel this dialog and select the workspace folder again to renew access.',
        );
      }

      let state: PortableWorkspaceState;
      if (reason === 'missing_manifest') {
        state =
          choice === 'restore'
            ? await initializeWorkspaceState(handle, workspaceId || '')
            : await resetWorkspaceStateFresh(handle);
      } else {
        state =
          choice === 'restore'
            ? await restoreWorkspaceStateBackup(handle)
            : await reinitializeWorkspaceState(handle, workspaceId || '');
      }

      const manifest = await readOrCreateWorkspaceManifest(handle);
      const effectiveFolderName = folderName || handle.name;
      await commitActivatedWorkspace(
        handle,
        manifest,
        state,
        effectiveFolderName,
      );
      setRecoveryRequest(null);
      setRecoveryError(null);
      await refreshRecentWorkspaces();

      // Folder scanning can be slow for large paper collections. The managed
      // state is restored/reset, so dismiss the blocking recovery dialog first
      // and finish reconciliation before mounting triage state.
      void (async () => {
        try {
          const scanResult = await scanWorkspaceFilesDetailed(handle);
          const files = mapScannedToWorkspaceFiles(scanResult.items);
          await runPostScanSync(handle, manifest.id, scanResult, files);
          setWorkspaceFolder({
            id: manifest.id,
            name: manifest.name,
            path: effectiveFolderName,
            handle,
            files,
          });
          await onWorkspaceLoadedRef.current?.(
            manifest.id,
            files,
            isFreshOpen ?? true,
          );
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

  // Load recent workspaces and silently auto-restore previous workspace on mount if permission exists
  useEffect(() => {
    const initWorkspaces = async () => {
      try {
        await refreshRecentWorkspaces();
        const lastId = localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
        if (!lastId) return;

        const record = await getWorkspaceRecord(lastId);
        if (!record?.handle) return;

        const reconnectCandidate = await getReconnectCandidate(lastId);
        if (reconnectCandidate) {
          setPendingReconnect(reconnectCandidate);
          return;
        }

        await activateWorkspaceHandle(record.handle, {
          isFreshOpen: false,
          requestPermission: false,
          workspaceIdHint: record.id,
          folderNameHint: record.folderName,
        });
      } catch (e) {
        console.warn('Could not auto-restore last workspace:', e);
      }
    };

    void initWorkspaces();
  }, [activateWorkspaceHandle, refreshRecentWorkspaces]);

  // Folder Actions: Native File System Access API
  const handleOpenFolderClick = useCallback(async (): Promise<boolean> => {
    try {
      if (isFileSystemAccessSupported()) {
        const dirHandle = await pickWorkspaceDirectory();
        if (!dirHandle) return false; // User cancelled

        return await activateWorkspaceHandle(dirHandle, {
          isFreshOpen: true,
          requestPermission: true,
          folderNameHint: dirHandle.name,
        });
      }
      // Fallback for non-supporting browsers
      setFolderModalState({ isOpen: true, mode: 'open' });
      return false;
    } catch (err: unknown) {
      console.error('Error opening workspace:', err);
      setFolderModalState({ isOpen: true, mode: 'open' });
      return false;
    }
  }, [activateWorkspaceHandle]);

  const handleOpenRecentWorkspace = useCallback(
    async (workspaceId: string): Promise<boolean> => {
      if (workspaceId === workspaceFolder?.id) {
        return true;
      }
      const record = await getWorkspaceRecord(workspaceId);
      if (!record?.handle) {
        setWorkspaceSwitchError({
          message:
            'This workspace no longer has a saved folder handle. Open the folder again to reconnect.',
          workspaceId,
        });
        return false;
      }
      return activateWorkspaceHandle(record.handle, {
        isFreshOpen: false,
        requestPermission: true,
        workspaceIdHint: record.id,
        folderNameHint: record.folderName,
      });
    },
    [activateWorkspaceHandle, workspaceFolder?.id],
  );

  const handleReconnectWorkspace = useCallback(async (): Promise<boolean> => {
    if (!pendingReconnect) return false;
    return handleOpenRecentWorkspace(pendingReconnect.id);
  }, [handleOpenRecentWorkspace, pendingReconnect]);

  const handleRemoveRecentWorkspace = useCallback(
    async (workspaceId: string): Promise<void> => {
      await removeWorkspaceRecord(workspaceId);
      setPendingReconnect((prev) => (prev?.id === workspaceId ? null : prev));
      setWorkspaceSwitchError((prev) =>
        prev?.workspaceId === workspaceId ? null : prev,
      );
      await refreshRecentWorkspaces();
    },
    [refreshRecentWorkspaces],
  );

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
      await refreshRecentWorkspaces();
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
    void handleOpenFolderClick();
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

  const handleCloseFolder = useCallback(async () => {
    const closingId = workspaceFolder?.id;
    await onBeforeWorkspaceSwitchRef.current?.();
    await flushPortableWorkspaceWrites();
    setActivePortableWorkspace(null, null);
    setPortableGridWorkspace(null, null);
    invalidateTriageCache(closingId);
    clearActiveBrowserWorkspaceState(closingId);
    resetGridHistoryForWorkspace();
    setWorkspaceFolder(null);
    setReconciliationWarning(null);
    setWorkspaceSwitchError(null);
    await refreshRecentWorkspaces();
    if (onWorkspaceClosed) {
      onWorkspaceClosed();
    }
  }, [onWorkspaceClosed, refreshRecentWorkspaces, workspaceFolder?.id]);

  const handleDeleteWorkspace = useCallback(
    async (mode: WorkspaceDeleteMode) => {
      if (!workspaceFolder?.handle || !workspaceFolder.id) {
        throw new Error('No open workspace folder is available to delete.');
      }
      await onBeforeWorkspaceSwitchRef.current?.();
      await deleteWorkspaceData(
        workspaceFolder.handle,
        workspaceFolder.id,
        mode,
        { requestPermission: true },
      );
      setWorkspaceFolder(null);
      setReconciliationWarning(null);
      setWorkspaceSwitchError(null);
      setPendingReconnect(null);
      await refreshRecentWorkspaces();
      if (onWorkspaceClosed) {
        onWorkspaceClosed();
      }
    },
    [onWorkspaceClosed, refreshRecentWorkspaces, workspaceFolder],
  );

  return {
    workspaceFolder,
    setWorkspaceFolder,
    recentWorkspaces,
    pendingReconnect,
    isSwitchingWorkspace,
    workspaceSwitchError,
    dismissWorkspaceSwitchError: () => setWorkspaceSwitchError(null),
    folderModalState,
    setFolderModalState,
    recoveryRequest,
    recoveryError,
    isRecovering,
    finishRecovery,
    dismissRecovery: () => setRecoveryRequest(null),
    handleOpenFolderClick,
    handleOpenRecentWorkspace,
    handleReconnectWorkspace,
    handleRemoveRecentWorkspace,
    handleRefreshFolder,
    handleRenameWorkspace,
    handleRenameFile,
    handleNewFolderClick,
    handleFolderSubmit,
    handleCloseFolder,
    handleDeleteWorkspace,
    reconciliationWarning,
    confirmEmptyPrune,
    dismissReconciliationWarning,
  };
}
