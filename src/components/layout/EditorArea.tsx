import type React from 'react';
import { useState, useRef, useEffect, useCallback } from 'react';
import { ActionButton, EditorWatermark } from '@discoveraniket/workbench-ui';
import { ChevronRight, Columns3 } from 'lucide-react';
import { SCIENTIFIC_TEMPLATES } from '../grid/scientificTemplates';
import { SchemaKeyConfigModal } from '../grid/SchemaKeyConfigModal';
import type { EditorTab } from '../../types/layout';
import { WelcomePage } from './WelcomePage';
import { EditorTabBar } from './EditorTabBar';
import { PaperSearchCanvas } from '../ingestion/PaperSearchCanvas';
import { SettingsPage } from '../settings/SettingsPage';
import { DataGridWorkspace } from '../grid/DataGridWorkspace';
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
} from '../../utils/paperReaderUtils';
import {
  loadPreferredReaderFormat,
  savePreferredReaderFormat,
} from '../../utils/sessionManager';
import { navigateWorkbench } from '../../services/workbenchCommandService';
import { revealInSystemExplorer } from '../../services/systemExplorerService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import {
  loadActiveGridState,
  subscribeToGridState,
  type GridColumn,
} from '../../services/gridStateService';
import { GridHistoryControls } from '../grid/GridHistoryControls';
import { ColumnVisibilityPopover } from '../grid/ColumnVisibilityPopover';
import { toWorkbenchMenuEntries } from './workbenchUiAdapters';
import { SHELL_TONE_DOT_CLASS, ShellIcon } from './ShellIcon';
import {
  buildDocumentViewModeAction,
  buildForkPaperAction,
  buildPaperFormatAction,
  buildPaperSplitAction,
  buildPmcStatusBadge,
} from '../../shell/badges';
import { buildEditorMenuEntries } from '../../shell/menus';
import { useEditorPaperActions } from '../../hooks/useEditorPaperActions';

import type { ActivePaperContext } from '../../types/layout';
import type { WorkspaceRecord } from '../../services/db';
import type { WorkspaceSwitchError } from '../../hooks/useWorkspaceManager';

interface EditorAreaProps {
  openTabs: EditorTab[];
  activeTabId: string;
  workspaceId?: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, e: React.MouseEvent) => void;
  onOpenFolder: () => void;
  onNewFolder: () => void;
  onNewFile: () => void;
  recentWorkspaces?: WorkspaceRecord[];
  pendingReconnect?: WorkspaceRecord | null;
  workspaceSwitchError?: WorkspaceSwitchError | null;
  onOpenRecentWorkspace?: (workspaceId: string) => void;
  onReconnectWorkspace?: () => void;
  onRemoveRecentWorkspace?: (workspaceId: string) => void;
  onDismissSwitchError?: () => void;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onRefreshFolder?: () => void;
  onOpenSettings?: () => void;
  onActivePaperChange?: (context: ActivePaperContext | null) => void;
  onCloseTabsForPaper?: (fileBase: string) => void;
  onTabDirtyChange?: (tabId: string, isDirty: boolean) => void;
  onTabContentSave?: (tabId: string, newContent: string) => void;
  onTabDeletedStateChange?: (tabId: string, isDeletedOnDisk: boolean) => void;
  onOpenForkedFile?: (result: {
    path: string;
    name: string;
    content: string;
    handle: FileSystemFileHandle;
  }) => void;
}

export const EditorArea: React.FC<EditorAreaProps> = ({
  openTabs,
  activeTabId,
  workspaceId = 'default_ws',
  onSelectTab,
  onCloseTab,
  onOpenFolder,
  onNewFolder,
  onNewFile,
  recentWorkspaces,
  pendingReconnect,
  workspaceSwitchError,
  onOpenRecentWorkspace,
  onReconnectWorkspace,
  onRemoveRecentWorkspace,
  onDismissSwitchError,
  workspaceDirHandle,
  onRefreshFolder,
  onOpenSettings,
  onActivePaperChange,
  onCloseTabsForPaper,
  onTabDirtyChange,
  onTabContentSave,
  onTabDeletedStateChange,
  onOpenForkedFile,
}) => {
  const activeTab = openTabs.find((t) => t.id === activeTabId);
  const isEmptyTabs = openTabs.length === 0;
  const isWelcomeActive = activeTabId === 'welcome';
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
  const [paperSplitMap, setPaperSplitMap] = useState<Record<string, boolean>>(
    {},
  );
  const currentDocViewMode: DocumentViewMode =
    (activeTab && docViewModeMap[activeTab.id]) || 'edit';

  const isForkedMarkdown = Boolean(
    activeTab?.title?.toLowerCase().endsWith('.md') &&
      /_edit_\d+\.md$/i.test(activeTab.title),
  );
  const isPaperDoc = Boolean(
    activeTab &&
      !isForkedMarkdown &&
      (activeTab.title.toLowerCase().endsWith('.pdf') ||
        activeTab.path?.startsWith('markdown/') ||
        (activeTab.path?.startsWith('papers/') &&
          activeTab.title.toLowerCase().endsWith('.pdf')) ||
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
  const columnsButtonRef = useRef<HTMLButtonElement>(null);
  const [isSchemaKeyModalOpen, setIsSchemaKeyModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const pdfFileInputRef = useRef<HTMLInputElement>(null);

  const activeFileBase = activeTab
    ? getPaperFileBase(activeTab.path || activeTab.title)
    : '';

  const handleSetFormat = useCallback(
    (fmt: ReaderViewFormat) => {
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
    },
    [activeTab],
  );

  const {
    activePaperManifest,
    isRefetchingPmc,
    pmcErrorMap,
    handleRefetchPmcStatus,
    handlePdfFileSelected,
    handleConfirmDeletePaper,
  } = useEditorPaperActions({
    openTabs,
    activeTab,
    workspaceId,
    workspaceDirHandle,
    isPaperDoc,
    activeFileBase,
    paperInfoMap,
    onSetFormat: handleSetFormat,
    onCloseTabsForPaper,
    onCloseTab,
    onRefreshFolder,
  });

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
  // Per design: PDF view never shows Edit Copy; only Markdown reading/source views do.
  const canForkMarkdown = Boolean(
    isPaperDoc &&
      availableFormats?.hasMarkdown &&
      (currentFormat === 'reading' || currentFormat === 'source'),
  );
  const handleTriggerForkPaper = useCallback(() => {
    window.dispatchEvent(new CustomEvent('litsift-fork-paper-md'));
  }, []);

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
          current.availableFormats.hasLlm === info.availableFormats.hasLlm &&
          current.availableFormats.hasJson === info.availableFormats.hasJson &&
          current.metadata.doi === info.metadata.doi &&
          current.metadata.title === info.metadata.title &&
          current.metadata.journal === info.metadata.journal &&
          current.metadata.year === info.metadata.year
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

  const currentActiveTabId = activeTab?.id;
  const handleActivePaperInfoLoaded = useCallback(
    (info: {
      availableFormats: AvailableFormats;
      metadata: PaperMetadata;
      title: string;
    }) => {
      if (currentActiveTabId) handlePaperInfoLoaded(currentActiveTabId, info);
    },
    [currentActiveTabId, handlePaperInfoLoaded],
  );

  const editorMenuItems = toWorkbenchMenuEntries(
    buildEditorMenuEntries({
      isDataGridActive,
      isDocumentEditorTab: Boolean(isDocumentEditorTab && activeTab),
      isPaperDoc: Boolean(isPaperDoc && activeTab),
      currentDocViewMode,
      currentFormat,
      metadata,
      templates: SCIENTIFIC_TEMPLATES,
      onGridAction: (action, templateId) => {
        window.dispatchEvent(
          new CustomEvent('litsift-grid-action', {
            detail: templateId ? { action, templateId } : { action },
          }),
        );
      },
      onConfigureSchemaKey: () => setIsSchemaKeyModalOpen(true),
      onToggleSplitView: () => {
        if (!activeTab) return;
        setDocViewModeMap((prev) => ({
          ...prev,
          [activeTab.id]: currentDocViewMode === 'split' ? 'edit' : 'split',
        }));
      },
      onSetFormat: handleSetFormat,
      onToggleNativePdf: () => {
        window.dispatchEvent(new CustomEvent('litsift-toggle-native-pdf'));
      },
      onOpenPdfWindow: () => {
        window.dispatchEvent(new CustomEvent('litsift-open-pdf-window'));
      },
      onOpenPdfModal: () => {
        window.dispatchEvent(new CustomEvent('litsift-open-pdf-modal'));
      },
      onOpenSettings: () => onOpenSettings?.(),
      onDeletePaper: () => setIsDeleteModalOpen(true),
      onForkPaper: canForkMarkdown ? handleTriggerForkPaper : undefined,
    }),
  );

  const editorTabActions = (
    <div className="flex items-center space-x-1.5 text-[var(--vs-fg-muted)] relative">
      {isPaperDoc &&
        activeTab &&
        workspaceDirHandle &&
        (() => {
          const badge = buildPmcStatusBadge({
            onlineCheckStatus: activePaperManifest?.onlineCheckStatus,
            isOpenAccess: activePaperManifest?.isOpenAccess,
            onlineCheckedAt: activePaperManifest?.onlineCheckedAt,
            lastError: pmcErrorMap[activeFileBase],
            isRefetching: isRefetchingPmc,
            onRefetch: () => void handleRefetchPmcStatus(),
          });
          const dotClass = SHELL_TONE_DOT_CLASS[badge.dotTone || 'muted'];

          return (
            <button
              type="button"
              onClick={badge.onClick}
              disabled={badge.disabled}
              title={badge.tooltip}
              className="inline-flex items-center space-x-1.5 px-1.5 py-0.5 rounded text-xs font-mono transition-colors cursor-pointer text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)] disabled:opacity-60"
            >
              {badge.icon ? (
                <ShellIcon
                  name={badge.icon}
                  spinning={badge.spinning}
                  className="w-3 h-3"
                />
              ) : (
                <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
              )}
              <span>{badge.label}</span>
            </button>
          );
        })()}

      {canForkMarkdown &&
        activeTab &&
        (() => {
          const forkAction = buildForkPaperAction({
            onFork: handleTriggerForkPaper,
          });
          return (
            <ActionButton
              size="sm"
              label={forkAction.label}
              title={forkAction.tooltip}
              icon={
                <ShellIcon name={forkAction.icon} className="w-3.5 h-3.5" />
              }
              onClick={forkAction.onClick}
            />
          );
        })()}

      {isPaperDoc &&
        activeTab &&
        (() => {
          const isSplit = Boolean(paperSplitMap[activeTab.id]);
          const splitAction = buildPaperSplitAction({
            isSplit,
            onToggle: () => {
              setPaperSplitMap((prev) => ({
                ...prev,
                [activeTab.id]: !prev[activeTab.id],
              }));
            },
          });

          return (
            <ActionButton
              size="sm"
              label={splitAction.label}
              title={splitAction.tooltip}
              active={splitAction.active}
              icon={
                <ShellIcon name={splitAction.icon} className="w-3.5 h-3.5" />
              }
              onClick={splitAction.onClick}
            />
          );
        })()}

      {isPaperDoc &&
        activeTab &&
        (() => {
          const formatAction = buildPaperFormatAction({
            currentFormat,
            availableFormats,
            onAcquirePdf: () => {
              window.dispatchEvent(new CustomEvent('litsift-open-pdf-modal'));
            },
            onAcquireMd: () => {
              window.dispatchEvent(new CustomEvent('litsift-open-md-modal'));
            },
            onSwitchFormat: handleSetFormat,
          });

          return (
            <button
              type="button"
              onClick={formatAction.onClick}
              title={formatAction.tooltip}
              className="px-1.5 py-0.5 rounded text-xs font-mono transition-colors cursor-pointer hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)]"
            >
              {formatAction.label}
            </button>
          );
        })()}

      {/* Single button to switch between Live Edit and Rendered Preview (document editor tabs only) */}
      {isDocumentEditorTab &&
        activeTab &&
        (() => {
          const viewAction = buildDocumentViewModeAction({
            viewMode: currentDocViewMode,
            onToggle: () => {
              setDocViewModeMap((prev) => ({
                ...prev,
                [activeTab.id]:
                  currentDocViewMode === 'preview' ? 'edit' : 'preview',
              }));
            },
          });

          return (
            <button
              type="button"
              onClick={viewAction.onClick}
              title={viewAction.tooltip}
              className="px-2 py-0.5 rounded text-xs flex items-center space-x-1.5 transition-colors cursor-pointer hover:text-[var(--vs-fg-primary)] hover:bg-[var(--vs-bg-surface)]"
            >
              <ShellIcon
                name={viewAction.icon}
                tone={viewAction.tone}
                className="w-3.5 h-3.5"
              />
              <span className="text-[11px] font-medium">
                {viewAction.label}
              </span>
            </button>
          );
        })()}

      {/* Undo / Redo controls when viewing Data Grid */}
      {isDataGridActive && <GridHistoryControls className="mr-1" />}

      {/* Columns & Visibility Popover when viewing Data Grid (P4 & P3) */}
      {isDataGridActive && gridColumns.length > 0 && (
        <div className="relative mr-1">
          <button
            ref={columnsButtonRef}
            type="button"
            onClick={() => setIsColumnsMenuOpen((prev) => !prev)}
            title="Hidden Columns & Metadata"
            className={`p-1 rounded transition-colors cursor-pointer ${
              isColumnsMenuOpen
                ? 'text-[var(--vs-fg-active)] bg-[var(--vs-bg-surface)]'
                : 'text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-surface)]'
            }`}
          >
            <Columns3 className="w-3.5 h-3.5" />
          </button>

          <ColumnVisibilityPopover
            isOpen={isColumnsMenuOpen}
            anchorRef={columnsButtonRef}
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
  );

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--vs-bg-editor)] overflow-hidden font-sans">
      {!isEmptyTabs && (
        <EditorTabBar
          openTabs={openTabs}
          activeTabId={activeTabId}
          paperFormatMap={paperFormatMap}
          gridTitle={gridTitle}
          onSelectTab={onSelectTab}
          onCloseTab={(id) =>
            onCloseTab(id, { stopPropagation: () => {} } as React.MouseEvent)
          }
          actions={editorTabActions}
          menuItems={editorMenuItems}
          menuLabel="More Actions & Formats"
        />
      )}

      {/* Breadcrumbs bar (only shown when viewing a non-paper file, not welcome or search or settings or data-grid) */}
      {!isWelcomeActive &&
        !isSearchActive &&
        !isSettingsActive &&
        !isDataGridActive &&
        activeTab &&
        !isPaperDoc && (
          <div className="h-[22px] px-3 bg-[var(--vs-bg-editor)] border-b border-[var(--vs-border-subtle)] flex items-center text-[11px] text-[var(--vs-fg-muted)] flex-shrink-0">
            <span
              onClick={() => {
                navigateWorkbench('papers_sidebar');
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
              className="hover:text-[var(--vs-fg-active)] hover:underline cursor-pointer transition-colors"
              title="Reveal workspace folder in Explorer"
            >
              workspace
            </span>
            <ChevronRight className="w-3 h-3 mx-1 text-[var(--vs-fg-muted)]" />
            <span className="text-[var(--vs-fg-primary)] font-medium">
              {activeTab.title}
            </span>
          </div>
        )}

      {/* Editor Content Area */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--vs-bg-editor)] relative">
        {isEmptyTabs ? (
          <EditorWatermark
            items={[
              {
                id: 'open-welcome',
                label: 'Open Welcome',
                icon: <ShellIcon name="sparkles" className="w-3.5 h-3.5" />,
                shortcut: ['Ctrl', 'Alt', 'I'],
                onClick: onNewFile,
              },
              {
                id: 'search-import',
                label: 'Search & Import',
                icon: <ShellIcon name="file-search" className="w-3.5 h-3.5" />,
                onClick: () => navigateWorkbench('search_sidebar'),
              },
              {
                id: 'open-grid',
                label: 'Open Data Grid',
                icon: <ShellIcon name="table-2" className="w-3.5 h-3.5" />,
                onClick: () => navigateWorkbench('full_data_grid'),
              },
              {
                id: 'open-settings',
                label: 'Open Settings',
                icon: <ShellIcon name="settings" className="w-3.5 h-3.5" />,
                shortcut: ['Ctrl', ','],
                onClick: onOpenSettings,
              },
            ]}
          />
        ) : isWelcomeActive ? (
          <WelcomePage
            onOpenFolder={onOpenFolder}
            onOpenSearch={() => navigateWorkbench('search_sidebar')}
            onOpenDataGrid={() => navigateWorkbench('full_data_grid')}
            onNewFolder={onNewFolder}
            onNewFile={onNewFile}
            recentWorkspaces={recentWorkspaces}
            pendingReconnect={pendingReconnect}
            switchError={workspaceSwitchError}
            onOpenRecentWorkspace={onOpenRecentWorkspace}
            onReconnectWorkspace={onReconnectWorkspace}
            onRemoveRecentWorkspace={onRemoveRecentWorkspace}
            onDismissSwitchError={onDismissSwitchError}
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
            onOpenFolder={onOpenFolder}
            onDirtyChange={(isDirty) =>
              onTabDirtyChange?.('data-grid', isDirty)
            }
          />
        ) : isPaperDoc && activeTab ? (
          <PaperReaderContainer
            key={activeTab.id}
            filePath={activeTab.path || activeTab.title}
            initialContent={activeTab.content || ''}
            workspaceDirHandle={workspaceDirHandle}
            fileHandle={activeTab.handle}
            activeFormat={currentFormat}
            isSplitView={Boolean(paperSplitMap[activeTab.id])}
            isDeletedOnDisk={activeTab.isDeletedOnDisk}
            onCloseTab={() =>
              onCloseTab(activeTab.id, {
                stopPropagation: () => {},
              } as React.MouseEvent)
            }
            onFormatChange={handleSetFormat}
            onPaperInfoLoaded={handleActivePaperInfoLoaded}
            onRefreshWorkspace={onRefreshFolder}
            onOpenForkedFile={(result) => {
              setDocViewModeMap((prev) => ({
                ...prev,
                [result.path]: 'edit',
              }));
              onOpenForkedFile?.(result);
            }}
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
            isDeletedOnDisk={activeTab.isDeletedOnDisk}
            onDeletedStateChange={onTabDeletedStateChange}
            onCloseTab={(tabId) =>
              onCloseTab(tabId, {
                stopPropagation: () => {},
              } as React.MouseEvent)
            }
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
