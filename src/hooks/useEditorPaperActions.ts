import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import type { EditorTab } from '../types/layout';
import {
  deletePaperWithCascade,
  readOrCreateWorkspaceManifest,
  verifyHandlePermission,
  WORKSPACE_FILE_CHANGED_EVENT,
  type ManifestPaperEntry,
  type WorkspaceFileChangeDetail,
} from '../services/fileSystemService';
import {
  hydrateManifestEntryWithOnlineCache,
  normalizeDoi,
  removePaperOnlineMetadata,
  resolvePaperMetadataWithCache,
} from '../services/doiMetadataService';
import { removePaperTriageEntries } from '../services/paperTriageService';
import { saveLocalPdfToWorkspace } from '../services/openAccessService';
import { loadPaperFrontMatterSnippet } from '../agent/adapters/documentIngestionAdapter';
import { setStatusBarMessage } from '../services/statusService';
import { agentLogger } from '../agent/telemetry/logger';
import {
  getPaperFileBase,
  normalizePaperKey,
  type AvailableFormats,
  type PaperMetadata,
  type ReaderViewFormat,
} from '../utils/paperReaderUtils';

export interface UseEditorPaperActionsOptions {
  openTabs: EditorTab[];
  activeTab: EditorTab | undefined;
  workspaceId: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  isPaperDoc: boolean;
  activeFileBase: string;
  paperInfoMap: Record<
    string,
    { availableFormats: AvailableFormats; metadata: PaperMetadata }
  >;
  onSetFormat: (format: ReaderViewFormat) => void;
  onCloseTabsForPaper?: (fileBase: string) => void;
  onCloseTab: (id: string, e: React.MouseEvent) => void;
  onRefreshFolder?: () => void;
}

export function useEditorPaperActions({
  openTabs,
  activeTab,
  workspaceId,
  workspaceDirHandle,
  isPaperDoc,
  activeFileBase,
  paperInfoMap,
  onSetFormat,
  onCloseTabsForPaper,
  onCloseTab,
  onRefreshFolder,
}: UseEditorPaperActionsOptions) {
  const [activePaperManifest, setActivePaperManifest] =
    useState<ManifestPaperEntry | null>(null);
  const [isRefetchingPmc, setIsRefetchingPmc] = useState(false);
  const [pmcErrorMap, setPmcErrorMap] = useState<Record<string, string>>({});

  const activeTabDoiValue = activeTab
    ? paperInfoMap[activeTab.id]?.metadata?.doi
    : undefined;
  const activeTabDoi = activeTabDoiValue
    ? normalizeDoi(activeTabDoiValue).toLowerCase()
    : '';

  const loadActivePaperManifestEntry = useCallback(async () => {
    if (!workspaceDirHandle || !isPaperDoc || !activeFileBase) {
      setActivePaperManifest((previous) =>
        previous === null ? previous : null,
      );
      return;
    }
    let manifestId: string | undefined;
    let entry: ManifestPaperEntry | undefined;
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      manifestId = manifest.id;
      const papers = Object.values(manifest.papers || {});
      const targetKey = normalizePaperKey(activeFileBase);
      entry =
        papers.find(
          (p) =>
            normalizePaperKey(getPaperFileBase(p.pdfPath || p.id)) ===
              targetKey ||
            (p.mdPath &&
              normalizePaperKey(getPaperFileBase(p.mdPath)) === targetKey) ||
            (p.pmid && p.pmid.trim() === activeFileBase.trim()),
        ) ||
        (activeTabDoi
          ? papers.find(
              (p) =>
                p.doi && normalizeDoi(p.doi).toLowerCase() === activeTabDoi,
            )
          : undefined);
    } catch {
      // Fallback to Dexie cache below if litsift.json cannot be read yet
    }

    try {
      const hydrated = await hydrateManifestEntryWithOnlineCache({
        workspaceDirHandle,
        workspaceId: manifestId,
        entry,
        fileBase: activeFileBase,
        doi: activeTabDoi,
      });
      setActivePaperManifest((previous) =>
        JSON.stringify(previous) === JSON.stringify(hydrated)
          ? previous
          : hydrated,
      );
    } catch {
      const fallback = entry || null;
      setActivePaperManifest((previous) =>
        JSON.stringify(previous) === JSON.stringify(fallback)
          ? previous
          : fallback,
      );
    }
  }, [workspaceDirHandle, isPaperDoc, activeFileBase, activeTabDoi]);

  useEffect(() => {
    void loadActivePaperManifestEntry();
  }, [loadActivePaperManifestEntry]);

  useEffect(() => {
    const handleManifestChanged = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (detail?.source === 'manifest' || detail?.path === 'litsift.json') {
        void loadActivePaperManifestEntry();
      }
    };
    window.addEventListener(
      WORKSPACE_FILE_CHANGED_EVENT,
      handleManifestChanged,
    );
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleManifestChanged,
      );
  }, [loadActivePaperManifestEntry]);

  const handleRefetchPmcStatus = useCallback(async () => {
    if (!workspaceDirHandle || !activeTab || !activeFileBase || isRefetchingPmc)
      return;
    setIsRefetchingPmc(true);
    const activeInfo = paperInfoMap[activeTab.id];
    agentLogger.info(
      'PMC Check',
      `Checking Europe PMC status for "${activeFileBase}"...`,
    );
    setStatusBarMessage(`Checking Europe PMC for "${activeFileBase}"...`, {
      kind: 'loading',
      duration: 0,
    });
    try {
      await verifyHandlePermission(workspaceDirHandle, true, true).catch(
        () => false,
      );
      const frontMatterText = await loadPaperFrontMatterSnippet({
        handle: workspaceDirHandle,
        paperBase: activeFileBase,
        resolvedPaper: activePaperManifest,
      });
      const result = await resolvePaperMetadataWithCache({
        workspaceDirHandle,
        paperEntry: activePaperManifest || undefined,
        doi: activeInfo?.metadata?.doi || activePaperManifest?.doi,
        title: activeInfo?.metadata?.title || activePaperManifest?.title,
        fileBase: activeFileBase,
        frontMatterText,
        forceRefresh: true,
      });
      if (result.paperEntry) {
        setActivePaperManifest({ ...result.paperEntry });
      } else {
        setActivePaperManifest((prev) => ({
          id: prev?.id || activeFileBase,
          pdfPath: prev?.pdfPath || `${activeFileBase}.pdf`,
          mdPath: prev?.mdPath || `markdown/${activeFileBase}.md`,
          doi: result.metadata?.doi || prev?.doi,
          pmcid: result.metadata?.pmcid || prev?.pmcid,
          pmid: result.metadata?.pmid || prev?.pmid,
          isOpenAccess: result.isOpenAccess,
          hasOnlineJson: result.hasOnlineJson,
          onlineCheckStatus: result.status,
          onlineCheckedAt: Date.now(),
          addedAt: prev?.addedAt || Date.now(),
          updatedAt: Date.now(),
        }));
      }
      const error = result.error;
      if (error) {
        setPmcErrorMap((prev) => ({ ...prev, [activeFileBase]: error }));
        agentLogger.error(
          'PMC Check',
          `Europe PMC check failed for "${activeFileBase}": ${error}`,
          { doi: result.metadata?.doi },
        );
        setStatusBarMessage(`Europe PMC check failed: ${error}`, {
          kind: 'error',
          duration: 5000,
          actionTarget: 'output',
        });
        return;
      }

      setPmcErrorMap((prev) => {
        if (!prev[activeFileBase]) return prev;
        const { [activeFileBase]: _removed, ...next } = prev;
        return next;
      });

      const label =
        result.isOpenAccess === true
          ? 'Europe PMC: Open Access'
          : result.status === 'resolved' || result.status === 'partial'
            ? 'Europe PMC: Closed Access'
            : result.status === 'not_found'
              ? 'Europe PMC: Not Found'
              : 'Europe PMC: No DOI/PMID found';
      agentLogger.info('PMC Check', `${label} (${activeFileBase})`, {
        status: result.status,
        isOpenAccess: result.isOpenAccess,
        hasOnlineJson: result.hasOnlineJson,
        doi: result.metadata?.doi,
        pmcid: result.metadata?.pmcid,
      });
      setStatusBarMessage(label, {
        kind:
          result.status === 'not_found' || result.status === 'no_identifier'
            ? 'info'
            : 'success',
        duration: 4500,
        actionTarget: 'output',
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setPmcErrorMap((prev) => ({ ...prev, [activeFileBase]: errMsg }));
      agentLogger.error(
        'PMC Check',
        `Europe PMC check failed for "${activeFileBase}": ${errMsg}`,
      );
      setStatusBarMessage('Europe PMC check failed', {
        kind: 'error',
        duration: 4500,
        actionTarget: 'output',
      });
    } finally {
      setIsRefetchingPmc(false);
    }
  }, [
    workspaceDirHandle,
    activeTab,
    activeFileBase,
    isRefetchingPmc,
    paperInfoMap,
    activePaperManifest,
  ]);

  const handlePdfFileSelected = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!e.target.files || e.target.files.length === 0 || !activeTab) return;
      const file = e.target.files[0];
      if (
        !file.name.toLowerCase().endsWith('.pdf') &&
        file.type !== 'application/pdf'
      ) {
        agentLogger.warn('PDF', 'Selected file is not a valid PDF.');
        return;
      }

      const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
      if (workspaceDirHandle) {
        const res = await saveLocalPdfToWorkspace(
          workspaceDirHandle,
          fileBase,
          file,
        );
        if (res.success) {
          window.dispatchEvent(
            new CustomEvent('litsift-pdf-attached', {
              detail: { fileBase, blob: file },
            }),
          );
          onSetFormat('pdf');
          onRefreshFolder?.();
        }
      }
      e.target.value = '';
    },
    [activeTab, workspaceDirHandle, onSetFormat, onRefreshFolder],
  );

  const handleConfirmDeletePaper = useCallback(async () => {
    if (!workspaceDirHandle || !activeTab) return;
    const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
    const targetPath = activeTab.path || activeTab.title;

    const res = await deletePaperWithCascade(workspaceDirHandle, targetPath, {
      knownPaths: activeTab.path ? [activeTab.path] : undefined,
      requestPermission: true,
    });
    if (!res.success) {
      throw new Error(
        res.error ||
          `Failed to delete files for "${activeTab.title}" from disk.`,
      );
    }

    const keysToPurge = [fileBase, ...(res.removedTriageKeys || [])];
    await removePaperTriageEntries(
      workspaceId,
      keysToPurge,
      workspaceDirHandle,
    );
    await removePaperOnlineMetadata(workspaceId, keysToPurge);

    if (onCloseTabsForPaper) {
      onCloseTabsForPaper(fileBase);
    } else {
      const matchingTabs = openTabs.filter(
        (t) => getPaperFileBase(t.path || t.title) === fileBase,
      );
      for (const t of matchingTabs) {
        onCloseTab(t.id, { stopPropagation: () => {} } as React.MouseEvent);
      }
    }

    if (onRefreshFolder) {
      await onRefreshFolder();
    }

    window.dispatchEvent(
      new CustomEvent('litsift-paper-deleted', {
        detail: { fileBase, permanent: true },
      }),
    );

    agentLogger.info(
      'Workspace',
      `Deleted paper "${fileBase}" from workspace folder.`,
    );
  }, [
    workspaceDirHandle,
    activeTab,
    workspaceId,
    onCloseTabsForPaper,
    openTabs,
    onCloseTab,
    onRefreshFolder,
  ]);

  return {
    activePaperManifest,
    isRefetchingPmc,
    pmcErrorMap,
    handleRefetchPmcStatus,
    handlePdfFileSelected,
    handleConfirmDeletePaper,
  };
}
