import type React from 'react';
import { useState, useRef, useEffect, useCallback } from 'react';
import {
  X,
  Split,
  MoreHorizontal,
  FileCode,
  File,
  FileText,
  ChevronRight,
  Search,
  Settings,
  Cpu,
  Database,
  Code,
  Eye,
  ExternalLink,
  Check,
  Globe,
  Paperclip,
  Trash2,
  Sparkles,
  Square,
  Table,
  Upload,
  Download,
  Save,
  Columns3,
  RotateCcw,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import { SCIENTIFIC_TEMPLATES } from '../grid/DataGridLaunchpad';
import { SchemaKeyConfigModal } from '../grid/SchemaKeyConfigModal';
import {
  launchHelper,
  stopHelper,
  checkHelperStatus,
} from '../../services/pdfHelperClient';
import type { EditorTab } from '../../types/layout';
import { WelcomePage } from './WelcomePage';
import { PaperSearchCanvas } from '../ingestion/PaperSearchCanvas';
import { SettingsPage } from '../settings/SettingsPage';
import { DataGridWorkspace } from '../grid/DataGridWorkspace';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import { PaperReaderContainer } from '../reader/PaperReaderContainer';
import {
  WorkspaceDocumentEditor,
  type DocumentViewMode,
} from '../editor/WorkspaceDocumentEditor';
import {
  type ReaderViewFormat,
  type AvailableFormats,
  type PaperMetadata,
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import {
  loadPreferredReaderFormat,
  savePreferredReaderFormat,
} from '../../utils/sessionManager';
import { saveLocalPdfToWorkspace } from '../../services/openAccessService';
import {
  deletePaperWithCascade,
  readOrCreateWorkspaceManifest,
  verifyHandlePermission,
  WORKSPACE_FILE_CHANGED_EVENT,
  type ManifestPaperEntry,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import {
  hydrateManifestEntryWithOnlineCache,
  normalizeDoi,
  resolvePaperMetadataWithCache,
} from '../../services/doiMetadataService';
import { loadPaperFrontMatterSnippet } from '../../agent/adapters/documentIngestionAdapter';
import { setStatusBarMessage } from './StatusBar';
import { revealInSystemExplorer } from '../../services/systemExplorerService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import {
  loadActiveGridState,
  saveActiveGridState,
  subscribeToGridState,
  type GridColumn,
} from '../../services/gridStateService';
import { GridHistoryControls } from '../grid/GridHistoryControls';
import { ColumnVisibilityPopover } from '../grid/ColumnVisibilityPopover';
import { agentLogger } from '../../agent/telemetry/logger';

import type { ActivePaperContext } from './BottomPanelDataGrid';

interface EditorAreaProps {
  openTabs: EditorTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e: React.MouseEvent) => void;
  onOpenFolder: () => void;
  onNewFolder: () => void;
  onNewFile: () => void;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onRefreshFolder?: () => void;
  onOpenSettings?: () => void;
  onActivePaperChange?: (context: ActivePaperContext | null) => void;
  onCloseTabsForPaper?: (fileBase: string) => void;
  onTabDirtyChange?: (tabId: string, isDirty: boolean) => void;
  onTabContentSave?: (tabId: string, newContent: string) => void;
}

export const EditorArea: React.FC<EditorAreaProps> = ({
  openTabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onOpenFolder,
  onNewFolder,
  onNewFile,
  workspaceDirHandle,
  onRefreshFolder,
  onOpenSettings,
  onActivePaperChange,
  onCloseTabsForPaper,
  onTabDirtyChange,
  onTabContentSave,
}) => {
  const activeTab = openTabs.find((t) => t.id === activeTabId);
  const isWelcomeActive = activeTabId === 'welcome' || openTabs.length === 0;
  const isSearchActive = activeTabId === 'search-import';
  const isSettingsActive = activeTabId === 'settings';
  const isDataGridActive = activeTabId === 'data-grid';
  const [paperFormatMap, setPaperFormatMap] = useState<
    Record<string, ReaderViewFormat>
  >({});
  const [paperInfoMap, setPaperInfoMap] = useState<
    Record<
      string,
      { availableFormats: AvailableFormats; metadata: PaperMetadata }
    >
  >({});
  const [docViewModeMap, setDocViewModeMap] = useState<
    Record<string, DocumentViewMode>
  >({});
  const currentDocViewMode: DocumentViewMode =
    (activeTab && docViewModeMap[activeTab.id]) || 'edit';

  const isPaperDoc = Boolean(
    activeTab &&
      (activeTab.title.toLowerCase().endsWith('.pdf') ||
        activeTab.path?.startsWith('markdown/') ||
        activeTab.path?.startsWith('papers/') ||
        Boolean(paperInfoMap[activeTab.id]?.availableFormats.hasPdf)),
  );

  const isDocumentEditorTab = Boolean(
    activeTab &&
      !isPaperDoc &&
      !isWelcomeActive &&
      !isSearchActive &&
      !isSettingsActive &&
      !isDataGridActive,
  );

  const [gridTitle, setGridTitle] = useState(() => loadActiveGridState().title);
  const [gridColumns, setGridColumns] = useState<GridColumn[]>(
    () => loadActiveGridState().columns,
  );
  const [gridColumnVisibility, setGridColumnVisibility] = useState<
    Record<string, boolean>
  >(() => loadActiveGridState().columnVisibility || {});
  const [isColumnsMenuOpen, setIsColumnsMenuOpen] = useState(false);
  const [isSchemaKeyModalOpen, setIsSchemaKeyModalOpen] = useState(false);
  const [activePaperManifest, setActivePaperManifest] =
    useState<ManifestPaperEntry | null>(null);
  const [isRefetchingPmc, setIsRefetchingPmc] = useState(false);
  const [pmcErrorMap, setPmcErrorMap] = useState<Record<string, string>>({});

  const activeFileBase = activeTab
    ? getPaperFileBase(activeTab.path || activeTab.title)
    : '';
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
      // Request write permission on user gesture so restored read-only handles can persist litsift.json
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
          {
            doi: result.metadata?.doi,
          },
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
        const next = { ...prev };
        delete next[activeFileBase];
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

  useEffect(() => {
    const initialState = loadActiveGridState();
    setGridTitle(initialState.title);
    setGridColumns(initialState.columns);
    setGridColumnVisibility(initialState.columnVisibility || {});

    return subscribeToGridState((state) => {
      setGridTitle(state.title);
      setGridColumns(state.columns);
      setGridColumnVisibility(state.columnVisibility || {});
    });
  }, []);

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isHelperRunning, setIsHelperRunning] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const pdfFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isMoreMenuOpen) {
      checkHelperStatus(600)
        .then(setIsHelperRunning)
        .catch(() => setIsHelperRunning(false));
    }
  }, [isMoreMenuOpen]);

  const handlePdfFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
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
        handleSetFormat('pdf');
        onRefreshFolder?.();
      }
    }
    e.target.value = '';
  };

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const handleConfirmDeletePaper = async (options: {
    removeFromGrid: boolean;
  }) => {
    if (!workspaceDirHandle || !activeTab) return;
    const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
    const targetPath = activeTab.path || activeTab.title;

    // 1. Cascade delete files from disk and manifest
    const res = await deletePaperWithCascade(workspaceDirHandle, targetPath);
    if (!res.success) {
      throw new Error(
        res.error ||
          `Failed to delete files for "${activeTab.title}" from disk.`,
      );
    }

    // 2. Optionally prune matching rows from Data Grid
    if (options.removeFromGrid) {
      try {
        const currentGrid = loadActiveGridState();
        if (currentGrid.rows.length > 0) {
          const paperInfo = paperInfoMap[fileBase];
          const targetDoi = (paperInfo?.metadata?.doi || '')
            .toLowerCase()
            .trim();
          const targetTitle = (
            paperInfo?.metadata?.title ||
            activeTab.title ||
            fileBase
          )
            .toLowerCase()
            .trim();

          const remainingRows = currentGrid.rows.filter((r) => {
            const rowDoi = String(r.doi || r.DOI || r['Article DOI'] || '')
              .toLowerCase()
              .trim();
            if (targetDoi && rowDoi === targetDoi) return false;

            const rowTitle = String(
              r.title || r.Title || r['Paper Title'] || '',
            )
              .toLowerCase()
              .trim();
            if (
              rowTitle &&
              (rowTitle === targetTitle ||
                rowTitle.includes(fileBase.toLowerCase()))
            )
              return false;

            return true;
          });

          if (remainingRows.length !== currentGrid.rows.length) {
            saveActiveGridState(
              { ...currentGrid, rows: remainingRows },
              {
                description: `Delete paper rows (${activeTab.title})`,
                source: 'user',
              },
            );
          }
        }
      } catch (gridErr) {
        console.warn('Could not remove paper rows from grid:', gridErr);
      }
    }

    // 3. Atomically close all open tabs matching this paper identity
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

    // 4. Refresh folder in sidebar
    if (onRefreshFolder) {
      await onRefreshFolder();
    }

    window.dispatchEvent(
      new CustomEvent('litsift-paper-deleted', {
        detail: { fileBase },
      }),
    );

    agentLogger.info(
      'Workspace',
      `Deleted paper "${fileBase}" from workspace folder.`,
    );
  };

  // Close dropdown menu on click outside
  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        moreMenuRef.current &&
        !moreMenuRef.current.contains(e.target as Node)
      ) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMoreMenuOpen]);

  // Synchronize paper format changes triggered externally (e.g. Explorer file clicks)
  useEffect(() => {
    const handleSetFormatEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{
        tabId?: string;
        fileBase?: string;
        format: ReaderViewFormat;
      }>;
      if (!customEvent.detail) return;
      const { tabId, fileBase, format } = customEvent.detail;
      setPaperFormatMap((prev) => {
        let next = prev;
        if (tabId) {
          if (prev[tabId] !== format) {
            next = { ...next, [tabId]: format };
          }
        }
        if (fileBase) {
          for (const tab of openTabs) {
            if (getPaperFileBase(tab.path || tab.title) === fileBase) {
              if (next[tab.id] !== format) {
                next = { ...next, [tab.id]: format };
              }
            }
          }
        }
        return next;
      });
      if (format !== 'pdf' && loadPreferredReaderFormat() !== format) {
        savePreferredReaderFormat(format);
      }
    };

    window.addEventListener('litsift-set-paper-format', handleSetFormatEvent);
    return () =>
      window.removeEventListener(
        'litsift-set-paper-format',
        handleSetFormatEvent,
      );
  }, [openTabs]);

  const currentFormat: ReaderViewFormat = activeTab
    ? paperFormatMap[activeTab.id] ||
      (activeTab.title.toLowerCase().endsWith('.pdf')
        ? 'pdf'
        : loadPreferredReaderFormat() || 'reading')
    : 'reading';

  const currentInfo = activeTab ? paperInfoMap[activeTab.id] : undefined;
  const availableFormats = currentInfo?.availableFormats;
  const metadata = currentInfo?.metadata;

  // Broadcast active paper context to bottom panel
  useEffect(() => {
    if (isPaperDoc && activeTab) {
      const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
      onActivePaperChange?.({
        doi: metadata?.doi,
        title: metadata?.title || fileBase,
        fileBase,
      });
    } else {
      onActivePaperChange?.(null);
    }
  }, [
    isPaperDoc,
    activeTab,
    metadata?.doi,
    metadata?.title,
    onActivePaperChange,
  ]);

  const handleSetFormat = (fmt: ReaderViewFormat) => {
    if (!activeTab) return;
    setPaperFormatMap((prev) => ({ ...prev, [activeTab.id]: fmt }));
    if (!activeTab.title.toLowerCase().endsWith('.pdf')) {
      savePreferredReaderFormat(fmt);
    }
    const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
    window.dispatchEvent(
      new CustomEvent('litsift-set-paper-format', {
        detail: {
          tabId: activeTab.id,
          fileBase,
          format: fmt,
        },
      }),
    );
    setIsMoreMenuOpen(false);
  };

  // Sync format to sidebar when active tab changes
  useEffect(() => {
    if (activeTab) {
      const isPaper =
        activeTab.title.toLowerCase().endsWith('.md') ||
        activeTab.title.toLowerCase().endsWith('.pdf') ||
        (activeTab.path &&
          (activeTab.path.toLowerCase().endsWith('.md') ||
            activeTab.path.toLowerCase().endsWith('.pdf')));
      if (isPaper) {
        const fileBase = getPaperFileBase(activeTab.path || activeTab.title);
        const fmt =
          paperFormatMap[activeTab.id] ||
          (activeTab.title.toLowerCase().endsWith('.pdf')
            ? 'pdf'
            : loadPreferredReaderFormat() || 'reading');
        window.dispatchEvent(
          new CustomEvent('litsift-set-paper-format', {
            detail: {
              tabId: activeTab.id,
              fileBase,
              format: fmt,
            },
          }),
        );
      }
    }
  }, [activeTab, paperFormatMap]);

  const handlePaperInfoLoaded = useCallback(
    (
      tabId: string,
      info: { availableFormats: AvailableFormats; metadata: PaperMetadata },
    ) => {
      setPaperInfoMap((prev) => {
        const current = prev[tabId];
        if (
          current &&
          current.availableFormats.hasPdf === info.availableFormats.hasPdf &&
          current.availableFormats.hasMarkdown ===
            info.availableFormats.hasMarkdown &&
          current.metadata === info.metadata
        )
          return prev;
        return {
          ...prev,
          [tabId]: info,
        };
      });
    },
    [],
  );

  const handleActivePaperInfoLoaded = useCallback(
    (info: {
      availableFormats: AvailableFormats;
      metadata: PaperMetadata;
      title: string;
    }) => {
      if (activeTab) handlePaperInfoLoaded(activeTab.id, info);
    },
    [activeTab, handlePaperInfoLoaded],
  );

  return (
    <div className="flex-1 flex flex-col h-full bg-[#1f1f1f] overflow-hidden font-sans">
      {/* Editor Tab Bar */}
      <div className="h-[35px] bg-[#2b2b2b] flex items-center justify-between select-none flex-shrink-0">
        <div
          className={`tab-strip-scrollbar flex items-center h-full overflow-x-auto overflow-y-hidden ${openTabs[0]?.id === activeTabId ? 'pl-0 pr-1' : 'px-1'}`}
        >
          {openTabs.map((tab, index) => {
            const isActive = tab.id === activeTabId;
            const isWelcome = tab.id === 'welcome';
            const isSearch = tab.id === 'search-import';
            const isSettings = tab.id === 'settings';
            const isFirst = index === 0;

            const isTabPaper = Boolean(
              tab.title.toLowerCase().endsWith('.md') ||
                tab.title.toLowerCase().endsWith('.pdf') ||
                (tab.path &&
                  (tab.path.toLowerCase().endsWith('.md') ||
                    tab.path.toLowerCase().endsWith('.pdf'))),
            );

            const tabFormat: ReaderViewFormat = isTabPaper
              ? paperFormatMap[tab.id] ||
                (tab.title.toLowerCase().endsWith('.pdf')
                  ? 'pdf'
                  : loadPreferredReaderFormat() || 'reading')
              : 'reading';

            const tabFileBase = isTabPaper
              ? getPaperFileBase(tab.path || tab.title)
              : '';
            const isTabGrid = tab.id === 'data-grid';
            const tabDisplayTitle = isTabPaper
              ? tabFormat === 'pdf'
                ? `${tabFileBase}.pdf`
                : `${tabFileBase}.md`
              : isTabGrid
                ? gridTitle || 'Untitled Grid.csv'
                : tab.title;

            return (
              <div
                key={tab.id}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    onSelectTab(tab.id);
                  }
                }}
                role="tab"
                tabIndex={0}
                style={{
                  marginRight: isActive ? 8 : 2,
                  marginLeft: isActive ? (isFirst ? 0 : 8) : isFirst ? 4 : 2,
                }}
                className={`flex items-center px-3 cursor-pointer group text-xs transition-all relative flex-shrink-0 ${
                  isActive
                    ? `h-full bg-[#1f1f1f] text-white z-10 rounded-tr-[10px] ${isFirst ? 'rounded-tl-none' : 'rounded-tl-[10px]'}`
                    : 'h-[28px] my-auto rounded-[6px] bg-transparent text-[#969696] hover:text-[#e0e0e0] hover:bg-white/[0.08]'
                }`}
              >
                {isWelcome ? (
                  <LitSiftLogo size={15} className="mr-2 flex-shrink-0" />
                ) : isSearch ? (
                  <Search className="w-3.5 h-3.5 mr-2 text-[#38bdf8] flex-shrink-0" />
                ) : isSettings ? (
                  <Settings className="w-3.5 h-3.5 mr-2 text-[#58a6ff] flex-shrink-0" />
                ) : isTabGrid ? (
                  <Table className="w-3.5 h-3.5 mr-2 text-[#98c379] flex-shrink-0" />
                ) : isTabPaper ? (
                  tabFormat === 'pdf' ? (
                    <FileText className="w-3.5 h-3.5 mr-2 text-[#f87171] flex-shrink-0" />
                  ) : (
                    <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
                  )
                ) : tab.title.endsWith('.md') ? (
                  <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
                ) : (
                  <FileCode className="w-3.5 h-3.5 mr-2 text-[#61afef] flex-shrink-0" />
                )}

                <span
                  className={`truncate max-w-[160px] mr-2.5 font-normal ${isWelcome ? 'italic' : ''}`}
                >
                  {tabDisplayTitle}
                </span>

                {tab.isDirty && (
                  <span
                    className="w-2 h-2 rounded-full bg-white/75 mr-1 flex-shrink-0 group-hover:hidden"
                    title="Unsaved changes"
                  />
                )}

                <button
                  type="button"
                  onClick={(e) => onCloseTab(tab.id, e)}
                  className={`opacity-70 group-hover:opacity-100 hover:bg-white/15 hover:text-white rounded p-0.5 transition-all ml-0.5 ${
                    tab.isDirty ? 'hidden group-hover:block' : ''
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>

                {/* Bottom-right concave fillet curve */}
                {isActive && (
                  <svg
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      right: -8,
                      bottom: 0,
                      width: 8,
                      height: 8,
                      fill: '#1f1f1f',
                      pointerEvents: 'none',
                      zIndex: 10,
                    }}
                    viewBox="0 0 8 8"
                  >
                    <path d="M 0 0 A 8 8 0 0 0 8 8 L 0 8 Z" />
                  </svg>
                )}

                {/* Bottom-left concave fillet curve */}
                {isActive && !isFirst && (
                  <svg
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: -8,
                      bottom: 0,
                      width: 8,
                      height: 8,
                      fill: '#1f1f1f',
                      pointerEvents: 'none',
                      zIndex: 10,
                    }}
                    viewBox="0 0 8 8"
                  >
                    <path d="M 8 0 A 8 8 0 0 1 0 8 L 8 8 Z" />
                  </svg>
                )}
              </div>
            );
          })}
        </div>

        {/* Tab actions on right */}
        <div
          className="flex items-center space-x-1.5 px-2 text-[#858585] relative"
          ref={moreMenuRef}
        >
          {isPaperDoc &&
            activeTab &&
            workspaceDirHandle &&
            (() => {
              const checkStatus = activePaperManifest?.onlineCheckStatus;
              const isOa = activePaperManifest?.isOpenAccess;
              const lastCheckError = pmcErrorMap[activeFileBase];
              const checkedAt = activePaperManifest?.onlineCheckedAt
                ? new Date(activePaperManifest.onlineCheckedAt).toLocaleString()
                : null;

              let badgeLabel = 'PMC: Unchecked';
              let dotColor = 'bg-[#666666]';

              if (lastCheckError) {
                badgeLabel = 'PMC: Failed';
                dotColor = 'bg-rose-400';
              } else if (isOa === true) {
                badgeLabel = 'PMC: OA';
                dotColor = 'bg-emerald-400';
              } else if (
                checkStatus === 'resolved' ||
                checkStatus === 'partial'
              ) {
                badgeLabel = 'PMC: Closed';
                dotColor = 'bg-amber-400/80';
              } else if (checkStatus === 'not_found') {
                badgeLabel = 'PMC: Not Found';
              } else if (checkStatus === 'no_identifier') {
                badgeLabel = 'PMC: No ID';
              }

              const tooltip = isRefetchingPmc
                ? 'Checking Europe PMC...'
                : lastCheckError
                  ? `Europe PMC check failed: ${lastCheckError} — Click to retry`
                  : `${badgeLabel}${checkedAt ? ` · Checked ${checkedAt}` : ''} — Click to refetch from Europe PMC`;

              return (
                <button
                  type="button"
                  onClick={() => void handleRefetchPmcStatus()}
                  disabled={isRefetchingPmc}
                  title={tooltip}
                  className="inline-flex items-center space-x-1.5 px-1.5 py-0.5 rounded text-xs font-mono transition-colors cursor-pointer text-[#858585] hover:text-white hover:bg-[#333333] disabled:opacity-60"
                >
                  {isRefetchingPmc ? (
                    <RefreshCw className="w-3 h-3 animate-spin" />
                  ) : (
                    <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                  )}
                  <span>{isRefetchingPmc ? 'Checking...' : badgeLabel}</span>
                </button>
              );
            })()}

          {isPaperDoc && activeTab && (
            <button
              type="button"
              onClick={() => {
                if (
                  currentFormat !== 'pdf' &&
                  availableFormats?.hasPdf === false
                ) {
                  // User clicked +PDF: open minimal acquisition modal directly over reading canvas
                  window.dispatchEvent(
                    new CustomEvent('litsift-open-pdf-modal'),
                  );
                } else if (
                  currentFormat === 'pdf' &&
                  availableFormats?.hasMarkdown === false
                ) {
                  // User clicked +MD: open Markdown acquisition modal
                  window.dispatchEvent(
                    new CustomEvent('litsift-open-md-modal'),
                  );
                } else {
                  handleSetFormat(currentFormat === 'pdf' ? 'reading' : 'pdf');
                }
              }}
              title={
                currentFormat === 'pdf'
                  ? availableFormats?.hasMarkdown === false
                    ? 'Acquire or convert Markdown view'
                    : 'Switch to Markdown reading view'
                  : availableFormats?.hasPdf === false
                    ? 'Attach or auto-download PDF'
                    : 'Switch to PDF view'
              }
              className="px-1.5 py-0.5 rounded text-xs font-mono transition-colors cursor-pointer hover:text-white hover:bg-[#333333]"
            >
              {currentFormat === 'pdf'
                ? availableFormats?.hasMarkdown === false
                  ? '+MD'
                  : 'MD'
                : availableFormats?.hasPdf === false
                  ? '+PDF'
                  : 'PDF'}
            </button>
          )}

          {/* Single button to switch between Live Edit and Rendered Preview (document editor tabs only) */}
          {isDocumentEditorTab && activeTab && (
            <button
              type="button"
              onClick={() => {
                setDocViewModeMap((prev) => ({
                  ...prev,
                  [activeTab.id]:
                    currentDocViewMode === 'preview' ? 'edit' : 'preview',
                }));
              }}
              title={
                currentDocViewMode === 'preview'
                  ? 'Switch to Live Edit'
                  : 'Switch to Rendered Preview'
              }
              className="px-2 py-0.5 rounded text-xs flex items-center space-x-1.5 transition-colors cursor-pointer hover:text-white hover:bg-[#333333] text-[#cccccc]"
            >
              {currentDocViewMode === 'preview' ? (
                <>
                  <Code className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span className="text-[11px] font-medium">Edit</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 text-[#38bdf8]" />
                  <span className="text-[11px] font-medium">Preview</span>
                </>
              )}
            </button>
          )}

          {/* Undo / Redo controls when viewing Data Grid */}
          {isDataGridActive && <GridHistoryControls className="mr-1" />}

          {/* Columns & Visibility Popover when viewing Data Grid (P4 & P3) */}
          {isDataGridActive && gridColumns.length > 0 && (
            <div className="relative mr-1">
              <button
                type="button"
                onClick={() => setIsColumnsMenuOpen((prev) => !prev)}
                title="Hidden Columns & Metadata"
                className={`p-1 rounded transition-colors cursor-pointer ${
                  isColumnsMenuOpen
                    ? 'text-white bg-[#383838]'
                    : 'text-[#858585] hover:text-white hover:bg-[#333333]'
                }`}
              >
                <Columns3 className="w-3.5 h-3.5" />
              </button>

              {isColumnsMenuOpen && (
                <ColumnVisibilityPopover
                  columns={gridColumns}
                  columnVisibility={gridColumnVisibility}
                  onToggleColumnVisibility={(colId) => {
                    window.dispatchEvent(
                      new CustomEvent('litsift-grid-column-action', {
                        detail: { type: 'toggle_visibility', colId },
                      }),
                    );
                  }}
                  onShowAllColumns={() => {
                    window.dispatchEvent(
                      new CustomEvent('litsift-grid-column-action', {
                        detail: { type: 'show_all' },
                      }),
                    );
                  }}
                  onAddBibliographicColumn={(fieldKey) => {
                    window.dispatchEvent(
                      new CustomEvent('litsift-grid-column-action', {
                        detail: { type: 'add_metadata_column', fieldKey },
                      }),
                    );
                  }}
                  onClose={() => setIsColumnsMenuOpen(false)}
                />
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsMoreMenuOpen((prev) => !prev)}
            title="More Actions & Formats"
            className={`p-1 rounded transition-colors cursor-pointer ${
              isMoreMenuOpen
                ? 'text-white bg-[#383838]'
                : 'hover:text-white hover:bg-[#333333]'
            }`}
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>

          {/* Dropdown Menu for More Actions */}
          {isMoreMenuOpen && (
            <div className="absolute right-2 top-8 w-60 max-h-[calc(100vh-120px)] overflow-y-auto thin-scrollbar overscroll-contain bg-[#252526] border border-[#3c3c3c] rounded-md shadow-2xl py-1.5 z-50 text-xs text-[#cccccc] font-sans">
              {/* Data Grid Contextual Menu Actions */}
              {isDataGridActive && (
                <>
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Table Actions
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'save_workspace' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <Save className="w-3.5 h-3.5 mr-2 text-[#58a6ff]" />
                    <span>Save to Workspace (.csv)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'backfill_metadata' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-2 text-[#4ec9b0]" />
                    <span>Backfill Missing Metadata</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setIsSchemaKeyModalOpen(true);
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <KeyRound className="w-3.5 h-3.5 mr-2 text-[#4ec9b0]" />
                    <span>Configure Schema Row Key...</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'reset_dimensions' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                    <span>Restore Default Dimensions</span>
                  </button>

                  <div className="border-b border-[#3c3c3c] my-1" />

                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Apply Template
                  </div>
                  {SCIENTIFIC_TEMPLATES.map((tmpl) => (
                    <button
                      type="button"
                      key={tmpl.id}
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        window.dispatchEvent(
                          new CustomEvent('litsift-grid-action', {
                            detail: {
                              action: 'apply_template',
                              templateId: tmpl.id,
                            },
                          }),
                        );
                      }}
                      className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                    >
                      <span className="truncate">{tmpl.name}</span>
                    </button>
                  ))}

                  <div className="border-b border-[#3c3c3c] my-1" />

                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Import
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'import_csv' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <Upload className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                    <span>Import CSV File...</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'import_schema' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <FileCode className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                    <span>Import Schema JSON...</span>
                  </button>

                  <div className="border-b border-[#3c3c3c] my-1" />

                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Export
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'export_csv' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <Download className="w-3.5 h-3.5 mr-2 text-[#98c379]" />
                    <span>Export CSV (.csv)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'export_bibtex' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <Download className="w-3.5 h-3.5 mr-2 text-[#58a6ff]" />
                    <span>Export BibTeX (.bib)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'export_ris' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <Download className="w-3.5 h-3.5 mr-2 text-[#d29922]" />
                    <span>Export RIS (.ris)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'export_schema' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                  >
                    <FileCode className="w-3.5 h-3.5 mr-2 text-[#a371f7]" />
                    <span>Export Schema (.json)</span>
                  </button>

                  <div className="border-b border-[#3c3c3c] my-1" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-grid-action', {
                          detail: { action: 'clear_table' },
                        }),
                      );
                    }}
                    className="w-full flex items-center px-3 py-1.5 hover:bg-[#094771] text-[#f48771] hover:text-[#ff7b72] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-2 text-[#f48771]" />
                    <span>Clear Table</span>
                  </button>
                </>
              )}

              {/* Split View option inside (...) menu (document editor tabs only) */}
              {isDocumentEditorTab && activeTab && (
                <>
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Editor View
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setDocViewModeMap((prev) => ({
                        ...prev,
                        [activeTab.id]:
                          currentDocViewMode === 'split' ? 'edit' : 'split',
                      }));
                    }}
                    className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer"
                  >
                    <div className="flex items-center space-x-2">
                      <Split className="w-3.5 h-3.5 text-[#858585]" />
                      <span>Split View (Side-by-Side)</span>
                    </div>
                    {currentDocViewMode === 'split' && (
                      <Check className="w-3.5 h-3.5 text-[#38bdf8]" />
                    )}
                  </button>
                  <div className="border-b border-[#3c3c3c] my-1" />
                </>
              )}
              {isPaperDoc && activeTab && (
                <>
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Companion Formats
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSetFormat('llm')}
                    className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer ${
                      currentFormat === 'llm'
                        ? 'text-[#58a6ff] font-medium'
                        : ''
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <Cpu className="w-3.5 h-3.5 text-[#58a6ff]" />
                      <span>LLM Context (.llm.txt)</span>
                    </div>
                    {currentFormat === 'llm' && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSetFormat('json')}
                    className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer ${
                      currentFormat === 'json'
                        ? 'text-[#58a6ff] font-medium'
                        : ''
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <Database className="w-3.5 h-3.5 text-[#3fb950]" />
                      <span>BioC JSON (.json)</span>
                    </div>
                    {currentFormat === 'json' && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSetFormat('source')}
                    className={`w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer ${
                      currentFormat === 'source'
                        ? 'text-[#58a6ff] font-medium'
                        : ''
                    }`}
                  >
                    <div className="flex items-center space-x-2">
                      <Code className="w-3.5 h-3.5 text-[#d29922]" />
                      <span>Raw Markdown (.md)</span>
                    </div>
                    {currentFormat === 'source' && (
                      <Check className="w-3.5 h-3.5" />
                    )}
                  </button>

                  {(() => {
                    const publisherUrl =
                      metadata?.publisherUrl ||
                      (metadata?.doi
                        ? `https://doi.org/${metadata.doi}`
                        : metadata?.oaUrl);
                    if (
                      !publisherUrl &&
                      !metadata?.doi &&
                      !metadata?.pmcid &&
                      !metadata?.pmid
                    )
                      return null;

                    return (
                      <>
                        <div className="h-[1px] bg-[#333333] my-1.5" />
                        <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                          Publication Links
                        </div>

                        {publisherUrl && (
                          <a
                            href={publisherUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMoreMenuOpen(false)}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors text-[#58a6ff]"
                            title="Open original publisher webpage"
                          >
                            <div className="flex items-center space-x-2 truncate mr-2">
                              <Globe className="w-3.5 h-3.5 text-[#58a6ff] flex-shrink-0" />
                              <span className="truncate font-medium">
                                Publisher Webpage
                              </span>
                            </div>
                            <ExternalLink className="w-3 h-3 flex-shrink-0 opacity-70" />
                          </a>
                        )}

                        {metadata?.doi && (
                          <a
                            href={`https://doi.org/${metadata.doi}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMoreMenuOpen(false)}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors text-[#cccccc]"
                            title={`Open DOI: ${metadata.doi}`}
                          >
                            <div className="flex items-center space-x-2 truncate mr-2">
                              <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#1e1e1e] border border-[#333333] text-[#8b949e]">
                                DOI
                              </span>
                              <span className="truncate font-mono text-[11px]">
                                {metadata.doi}
                              </span>
                            </div>
                            <ExternalLink className="w-3 h-3 flex-shrink-0 opacity-70" />
                          </a>
                        )}

                        {metadata?.pmid && (
                          <a
                            href={`https://pubmed.ncbi.nlm.nih.gov/${metadata.pmid}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMoreMenuOpen(false)}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors text-[#d29922]"
                            title={`View on PubMed: ${metadata.pmid}`}
                          >
                            <div className="flex items-center space-x-2 truncate mr-2">
                              <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#1e1e1e] border border-[#333333] text-[#8b949e]">
                                PMID
                              </span>
                              <span className="truncate font-mono text-[11px]">
                                {metadata.pmid}
                              </span>
                            </div>
                            <ExternalLink className="w-3 h-3 flex-shrink-0 opacity-70" />
                          </a>
                        )}

                        {metadata?.pmcid && (
                          <a
                            href={`https://europepmc.org/article/PMC/${metadata.pmcid.replace(/^PMC/i, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setIsMoreMenuOpen(false)}
                            className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors text-[#3fb950]"
                            title={`View on Europe PMC: ${metadata.pmcid}`}
                          >
                            <div className="flex items-center space-x-2 truncate mr-2">
                              <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-[#1e1e1e] border border-[#333333] text-[#8b949e]">
                                PMC
                              </span>
                              <span className="truncate font-mono text-[11px]">
                                {metadata.pmcid}
                              </span>
                            </div>
                            <ExternalLink className="w-3 h-3 flex-shrink-0 opacity-70" />
                          </a>
                        )}
                      </>
                    );
                  })()}

                  <div className="h-[1px] bg-[#333333] my-1.5" />
                  <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-[#7d8590] font-mono">
                    Actions
                  </div>

                  {currentFormat === 'pdf' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          window.dispatchEvent(
                            new CustomEvent('litsift-toggle-native-pdf'),
                          );
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                        title="Toggle between Canvas view and Native browser PDF viewer"
                      >
                        <FileCode className="w-3.5 h-3.5 text-[#58a6ff] flex-shrink-0" />
                        <span>Toggle Native PDF Viewer</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          window.dispatchEvent(
                            new CustomEvent('litsift-open-pdf-window'),
                          );
                        }}
                        className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#58a6ff]"
                        title="Open PDF in external browser tab"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#58a6ff] flex-shrink-0" />
                        <span>Open PDF in New Window</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-open-pdf-modal'),
                      );
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                    title="Attach or download PDF"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-[#58a6ff] flex-shrink-0" />
                    <span>Attach or Download PDF...</span>
                  </button>

                  {isHelperRunning ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setIsMoreMenuOpen(false);
                        await stopHelper();
                        setIsHelperRunning(false);
                      }}
                      className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#ff7b72]"
                      title="Stop local PyMuPDF4LLM extraction helper"
                    >
                      <Square className="w-3.5 h-3.5 text-[#ff7b72] flex-shrink-0" />
                      <span>Stop Parser Helper</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        launchHelper();
                      }}
                      className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
                      title="Launch local PyMuPDF4LLM extraction helper (litsift://start-helper)"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#3fb950] flex-shrink-0" />
                      <span>Launch Parser Helper (1-Click)</span>
                    </button>
                  )}

                  <div className="h-[1px] bg-[#333333] my-1.5" />
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen(false);
                  onOpenSettings?.();
                }}
                className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-[#094771] hover:text-white transition-colors cursor-pointer text-[#cccccc]"
              >
                <Settings className="w-3.5 h-3.5 text-[#858585]" />
                <span>Reader Settings...</span>
              </button>

              {isPaperDoc && (
                <>
                  <div className="h-[1px] bg-[#333333] my-1.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setIsDeleteModalOpen(true);
                    }}
                    className="w-full flex items-center space-x-2 px-3 py-1.5 hover:bg-rose-950/40 hover:text-rose-300 text-rose-400 transition-colors cursor-pointer text-xs"
                    title="Permanently remove paper and companion files from workspace"
                  >
                    <Trash2 className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>Delete Paper from Workspace...</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Hidden file input for attaching local PDF */}
          <input
            ref={pdfFileInputRef}
            type="file"
            accept="application/pdf"
            className="hidden"
            onChange={handlePdfFileSelected}
          />
        </div>
      </div>

      {/* Breadcrumbs bar (only shown when viewing a non-paper file, not welcome or search or settings or data-grid) */}
      {!isWelcomeActive &&
        !isSearchActive &&
        !isSettingsActive &&
        !isDataGridActive &&
        activeTab &&
        !isPaperDoc && (
          <div className="h-[22px] px-3 bg-[#1f1f1f] border-b border-[#2b2b2b] flex items-center text-[11px] text-[#858585] flex-shrink-0">
            <span
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('litsift-workbench-navigate', {
                    detail: { target: 'papers_sidebar' },
                  }),
                );
                if (workspaceDirHandle?.name) {
                  revealInSystemExplorer({
                    folderName: workspaceDirHandle.name,
                    relativePath: activeTab.path || activeTab.title,
                  });
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  event.currentTarget.click();
                }
              }}
              // biome-ignore lint/a11y/useSemanticElements: breadcrumb text is a compact inline navigation control
              role="button"
              tabIndex={0}
              className="hover:text-white hover:underline cursor-pointer transition-colors"
              title="Reveal workspace folder in Explorer"
            >
              workspace
            </span>
            <ChevronRight className="w-3 h-3 mx-1 text-[#555555]" />
            <span className="text-[#cccccc] font-medium">
              {activeTab.title}
            </span>
          </div>
        )}

      {/* Editor Content Area */}
      <div className="flex-1 overflow-y-auto bg-[#1f1f1f] relative">
        {isWelcomeActive ? (
          <WelcomePage
            onOpenFolder={onOpenFolder}
            onNewFolder={onNewFolder}
            onNewFile={onNewFile}
          />
        ) : isSearchActive ? (
          <PaperSearchCanvas
            workspaceDirHandle={workspaceDirHandle}
            onRefreshFolder={onRefreshFolder}
          />
        ) : isSettingsActive ? (
          <SettingsPage />
        ) : isDataGridActive ? (
          <DataGridWorkspace
            workspaceDirHandle={workspaceDirHandle}
            onRefreshWorkspace={onRefreshFolder}
          />
        ) : isPaperDoc && activeTab ? (
          <PaperReaderContainer
            key={activeTab.id}
            filePath={activeTab.path || activeTab.title}
            initialContent={activeTab.content || ''}
            workspaceDirHandle={workspaceDirHandle}
            fileHandle={activeTab.handle}
            activeFormat={currentFormat}
            onFormatChange={handleSetFormat}
            onPaperInfoLoaded={handleActivePaperInfoLoaded}
            onRefreshWorkspace={onRefreshFolder}
          />
        ) : activeTab ? (
          <WorkspaceDocumentEditor
            key={activeTab.id}
            tabId={activeTab.id}
            filePath={activeTab.path || activeTab.title}
            fileName={activeTab.title}
            initialContent={activeTab.content || ''}
            fileHandle={activeTab.handle}
            workspaceDirHandle={workspaceDirHandle}
            viewMode={currentDocViewMode}
            onDirtyChange={onTabDirtyChange}
            onContentSave={onTabContentSave}
          />
        ) : null}

        {/* Delete Paper Confirmation Modal */}
        {isPaperDoc && activeTab && (
          <DeletePaperModal
            isOpen={isDeleteModalOpen}
            paperTitle={activeTab.title}
            paperFileBase={getPaperFileBase(activeTab.path || activeTab.title)}
            onClose={() => setIsDeleteModalOpen(false)}
            onConfirmDelete={handleConfirmDeletePaper}
          />
        )}

        <SchemaKeyConfigModal
          isOpen={isSchemaKeyModalOpen}
          onClose={() => setIsSchemaKeyModalOpen(false)}
        />
      </div>
    </div>
  );
};

export default EditorArea;
