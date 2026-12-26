import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TitleBar } from './components/layout/TitleBar';
import { ActivityBar } from './components/layout/ActivityBar';
import { PrimarySideBar } from './components/layout/PrimarySideBar';
import { EditorArea } from './components/layout/EditorArea';
import { SecondarySideBar } from './components/layout/SecondarySideBar';
import { BottomPanel } from './components/layout/BottomPanel';
import { StatusBar } from './components/layout/StatusBar';
import { FolderModal } from './components/layout/FolderModal';
import { DeleteWorkspaceModal } from './components/layout/DeleteWorkspaceModal';
import { WorkbenchTiles } from './components/layout/WorkbenchTiles';
import { WorkspaceQuickPick } from './components/layout/WorkspaceQuickPick';
import { CellEvidenceViewer } from './components/reader/CellEvidenceViewer';
import { useWorkbenchLayout } from './hooks/useWorkbenchLayout';
import { useWorkspaceManager } from './hooks/useWorkspaceManager';
import { useEditorTabs } from './hooks/useEditorTabs';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import { isOpenRecentShortcutEvent } from './utils/workspaceShortcuts';
import {
  PROVENANCE_PREVIEW_EVENT,
  type ProvenanceAnchor,
  type ProvenancePreviewEventDetail,
} from './services/provenanceService';

type PendingWorkspaceAction =
  | { kind: 'open-folder' }
  | { kind: 'open-recent'; workspaceId: string }
  | { kind: 'reconnect' }
  | { kind: 'close' };

export const App: React.FC = () => {
  const [evidencePreview, setEvidencePreview] =
    useState<ProvenanceAnchor | null>(null);
  const [isWorkspacePickerOpen, setIsWorkspacePickerOpen] = useState(false);
  const [isDeleteWorkspaceOpen, setIsDeleteWorkspaceOpen] = useState(false);
  const [isAgentBusy, setIsAgentBusy] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] =
    useState<PendingWorkspaceAction | null>(null);
  const tabsRef = useRef<ReturnType<typeof useEditorTabs> | null>(null);

  useEffect(() => {
    const handlePreview = (event: Event) => {
      setEvidencePreview(
        (event as CustomEvent<ProvenancePreviewEventDetail>).detail.anchor,
      );
    };
    window.addEventListener(PROVENANCE_PREVIEW_EVENT, handlePreview);
    return () =>
      window.removeEventListener(PROVENANCE_PREVIEW_EVENT, handlePreview);
  }, []);

  // VS Code-style Open Recent shortcut:
  // Ctrl+R on Windows/Linux, Control+R on macOS (avoids Cmd+R browser reload).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isEditable) return;

      if (isOpenRecentShortcutEvent(e)) {
        e.preventDefault();
        setIsWorkspacePickerOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const layout = useWorkbenchLayout({
    onOpenTab: (tabId, title) => tabsRef.current?.handleOpenTab(tabId, title),
  });

  const handleBeforeWorkspaceSwitch = useCallback(() => {
    tabsRef.current?.prepareForWorkspaceSwitch();
    setEvidencePreview(null);
  }, []);

  const handleWorkspaceLoaded = useCallback(
    async (
      id: string,
      files: import('./types/layout').WorkspaceFile[],
      isFresh: boolean,
    ) => {
      await tabsRef.current?.applyWorkspaceSession(id, files, isFresh);
    },
    [],
  );

  const workspace = useWorkspaceManager({
    onBeforeWorkspaceSwitch: handleBeforeWorkspaceSwitch,
    onWorkspaceLoaded: handleWorkspaceLoaded,
    onWorkspaceClosed: () => {
      tabsRef.current?.setOpenTabs([{ id: 'welcome', title: 'Welcome' }]);
      tabsRef.current?.setActiveTabId('welcome');
    },
    onRenameFileCascade: (oldId, newPdfName) => {
      tabsRef.current?.handleRenameFileCascade(oldId, newPdfName);
    },
    onDefaultContentRequested: (files) => {
      tabsRef.current?.openDefaultWorkspaceContent(files);
    },
  });

  const tabs = useEditorTabs({
    workspaceFolder: workspace.workspaceFolder,
    layout,
  });
  tabsRef.current = tabs;

  const hasDirtyTabs = tabs.openTabs.some((tab) => tab.isDirty);

  const executeWorkspaceAction = useCallback(
    async (action: PendingWorkspaceAction) => {
      if (action.kind === 'open-folder') {
        const opened = await workspace.handleOpenFolderClick();
        if (opened) setIsWorkspacePickerOpen(false);
        return;
      }
      if (action.kind === 'open-recent') {
        const opened = await workspace.handleOpenRecentWorkspace(
          action.workspaceId,
        );
        if (opened) {
          setIsWorkspacePickerOpen(false);
        } else if (workspace.workspaceFolder) {
          setIsWorkspacePickerOpen(true);
        }
        return;
      }
      if (action.kind === 'reconnect') {
        const opened = await workspace.handleReconnectWorkspace();
        if (opened) setIsWorkspacePickerOpen(false);
        return;
      }
      await workspace.handleCloseFolder();
      setIsWorkspacePickerOpen(false);
    },
    [workspace],
  );

  const requestWorkspaceAction = useCallback(
    (action: PendingWorkspaceAction) => {
      if (
        action.kind === 'open-recent' &&
        action.workspaceId === workspace.workspaceFolder?.id
      ) {
        setIsWorkspacePickerOpen(false);
        return;
      }
      if (workspace.workspaceFolder && (hasDirtyTabs || isAgentBusy)) {
        setIsWorkspacePickerOpen(false);
        setPendingConfirmAction(action);
        return;
      }
      void executeWorkspaceAction(action);
    },
    [
      executeWorkspaceAction,
      hasDirtyTabs,
      isAgentBusy,
      workspace.workspaceFolder,
    ],
  );

  const handleOpenWorkspacePicker = useCallback(() => {
    workspace.dismissWorkspaceSwitchError();
    setIsWorkspacePickerOpen(true);
  }, [workspace]);

  const confirmVerb =
    pendingConfirmAction?.kind === 'close' ? 'Close' : 'Switch';

  const activeTab = tabs.openTabs.find((t) => t.id === tabs.activeTabId);
  const isPdfActive = Boolean(
    activeTab?.title?.toLowerCase().endsWith('.pdf') ||
      activeTab?.path?.toLowerCase().endsWith('.pdf'),
  );

  const startPrimaryResize = (e: React.MouseEvent) => {
    e.preventDefault();
    layout.isDraggingPrimary.current = true;
    document.body.classList.add('cursor-col-resize');
  };

  const startSecondaryResize = (e: React.MouseEvent) => {
    e.preventDefault();
    layout.isDraggingSecondary.current = true;
    document.body.classList.add('cursor-col-resize');
  };

  const startPanelResize = (e: React.MouseEvent) => {
    e.preventDefault();
    layout.isDraggingPanel.current = true;
    document.body.classList.add('cursor-row-resize');
  };

  const toggleSecondaryHalfWidth = () => {
    const leftTileWidth = layout.isActivityBarVisible
      ? layout.isPrimarySidebarOpen
        ? 48 + layout.primaryWidth
        : 48
      : 0;
    const halfWidth = Math.round((window.innerWidth - leftTileWidth) * 0.5);
    layout.setSecondaryWidth((prev) =>
      prev > 380 ? 320 : Math.max(480, halfWidth),
    );
  };

  return (
    <>
      <WorkbenchTiles
        showActivityBar={layout.isActivityBarVisible}
        showPrimarySideBar={layout.isPrimarySidebarOpen}
        showBottomPanel={layout.isBottomPanelOpen}
        showSecondarySideBar={layout.isSecondarySidebarOpen}
        maximizedPane={layout.maximizedPane}
        primaryWidth={layout.primaryWidth}
        secondaryWidth={layout.secondaryWidth}
        onStartPrimaryResize={startPrimaryResize}
        onStartSecondaryResize={startSecondaryResize}
        onToggleSecondaryHalfWidth={toggleSecondaryHalfWidth}
        onStartPanelResize={startPanelResize}
        titleBar={
          <TitleBar
            folderName={workspace.workspaceFolder?.name}
            showPrimarySideBar={
              layout.isPrimarySidebarOpen || layout.isActivityBarVisible
            }
            showBottomPanel={layout.isBottomPanelOpen}
            showSecondarySideBar={layout.isSecondarySidebarOpen}
            onTogglePrimarySideBar={layout.handleTogglePrimarySidebar}
            onToggleBottomPanel={() =>
              layout.setIsBottomPanelOpen(!layout.isBottomPanelOpen)
            }
            onToggleSecondarySideBar={() =>
              layout.setIsSecondarySidebarOpen(!layout.isSecondarySidebarOpen)
            }
            onOpenWorkspacePicker={handleOpenWorkspacePicker}
          />
        }
        activityBar={
          <ActivityBar
            activeItem={layout.activeActivityItem}
            onSelectItem={layout.handleSelectActivityItem}
            onOpenSettings={tabs.handleOpenSettings}
            hasWorkspace={Boolean(workspace.workspaceFolder)}
            onOpenFolder={() => requestWorkspaceAction({ kind: 'open-folder' })}
            onOpenWorkspacePicker={handleOpenWorkspacePicker}
            onCloseWorkspace={() => requestWorkspaceAction({ kind: 'close' })}
            onDeleteWorkspace={() => setIsDeleteWorkspaceOpen(true)}
          />
        }
        primarySideBar={
          <PrimarySideBar
            activeView={layout.activeActivityItem}
            width={layout.primaryWidth}
            workspaceFolder={workspace.workspaceFolder}
            reconciliationWarning={workspace.reconciliationWarning}
            onConfirmEmptyPrune={() => void workspace.confirmEmptyPrune()}
            onDismissReconciliationWarning={
              workspace.dismissReconciliationWarning
            }
            onOpenFolderClick={() =>
              requestWorkspaceAction({ kind: 'open-folder' })
            }
            onNewFolderClick={() =>
              requestWorkspaceAction({ kind: 'open-folder' })
            }
            onCloseFolder={() => requestWorkspaceAction({ kind: 'close' })}
            onDeleteWorkspace={() => setIsDeleteWorkspaceOpen(true)}
            onOpenWorkspacePicker={handleOpenWorkspacePicker}
            pendingReconnect={workspace.pendingReconnect}
            onReconnectWorkspace={() =>
              requestWorkspaceAction({ kind: 'reconnect' })
            }
            onOpenTab={tabs.handleOpenTab}
            onRenameWorkspace={workspace.handleRenameWorkspace}
            onRefreshFolder={workspace.handleRefreshFolder}
            onOpenFile={tabs.handleOpenFile}
            onRenameFile={workspace.handleRenameFile}
            onResizeStart={startPrimaryResize}
          />
        }
        editorArea={
          <>
            <div className="flex-1 overflow-hidden min-h-0">
              <EditorArea
                openTabs={tabs.openTabs}
                activeTabId={tabs.activeTabId}
                workspaceId={workspace.workspaceFolder?.id}
                onSelectTab={(id) => tabs.setActiveTabId(id)}
                onCloseTab={tabs.handleCloseTab}
                onOpenFolder={() =>
                  requestWorkspaceAction({ kind: 'open-folder' })
                }
                onNewFolder={() =>
                  requestWorkspaceAction({ kind: 'open-folder' })
                }
                onNewFile={tabs.handleNewFile}
                recentWorkspaces={workspace.recentWorkspaces}
                pendingReconnect={workspace.pendingReconnect}
                workspaceSwitchError={workspace.workspaceSwitchError}
                onOpenRecentWorkspace={(workspaceId) =>
                  requestWorkspaceAction({ kind: 'open-recent', workspaceId })
                }
                onReconnectWorkspace={() =>
                  requestWorkspaceAction({ kind: 'reconnect' })
                }
                onRemoveRecentWorkspace={(id) =>
                  void workspace.handleRemoveRecentWorkspace(id)
                }
                onDismissSwitchError={workspace.dismissWorkspaceSwitchError}
                workspaceDirHandle={workspace.workspaceFolder?.handle}
                onRefreshFolder={workspace.handleRefreshFolder}
                onOpenSettings={tabs.handleOpenSettings}
                onActivePaperChange={tabs.setActivePaperContext}
                onCloseTabsForPaper={tabs.closeTabsForPaper}
                onTabDeletedStateChange={tabs.setTabDeletedOnDisk}
                onTabDirtyChange={(tabId, isDirty) => {
                  tabs.setOpenTabs((prev) =>
                    prev.map((t) => (t.id === tabId ? { ...t, isDirty } : t)),
                  );
                }}
                onTabContentSave={(tabId, newContent) => {
                  tabs.setOpenTabs((prev) =>
                    prev.map((t) =>
                      t.id === tabId
                        ? { ...t, content: newContent, isDirty: false }
                        : t,
                    ),
                  );
                }}
              />
            </div>

            {evidencePreview && (
              <CellEvidenceViewer
                evidence={evidencePreview}
                onClose={() => setEvidencePreview(null)}
                isPdfActive={isPdfActive}
              />
            )}
          </>
        }
        bottomPanel={
          <BottomPanel
            height={layout.panelHeight}
            isMaximized={layout.maximizedPane === 'bottomPanel'}
            onToggleMaximize={() => layout.toggleMaximizePane('bottomPanel')}
            onClose={() => layout.setIsBottomPanelOpen(false)}
            activePaperContext={tabs.activePaperContext}
            workspaceDirHandle={workspace.workspaceFolder?.handle}
            activeTab={layout.bottomPanelTab}
            onTabChange={layout.setBottomPanelTab}
            onResizeStart={startPanelResize}
          />
        }
        secondarySideBar={
          <SecondarySideBar
            width={layout.secondaryWidth}
            isMaximized={layout.maximizedPane === 'secondarySideBar'}
            onToggleMaximize={() =>
              layout.toggleMaximizePane('secondarySideBar')
            }
            onClose={() => layout.setIsSecondarySidebarOpen(false)}
            workspaceDirHandle={workspace.workspaceFolder?.handle}
            workspaceId={workspace.workspaceFolder?.id}
            activePaperContext={tabs.activePaperContext}
            onRefreshFolder={workspace.handleRefreshFolder}
            onAgentBusyChange={setIsAgentBusy}
            onResizeStart={startSecondaryResize}
          />
        }
        statusBar={
          <StatusBar
            folderName={workspace.workspaceFolder?.name}
            workspaceDirHandle={workspace.workspaceFolder?.handle}
          />
        }
      />

      {/* 6. WORKSPACE QUICK PICK (VS Code Open Recent) */}
      <WorkspaceQuickPick
        isOpen={isWorkspacePickerOpen}
        activeWorkspaceId={workspace.workspaceFolder?.id}
        recentWorkspaces={workspace.recentWorkspaces}
        switchError={workspace.workspaceSwitchError}
        onClose={() => setIsWorkspacePickerOpen(false)}
        onOpenFolder={() => requestWorkspaceAction({ kind: 'open-folder' })}
        onSelectWorkspace={(workspaceId) =>
          requestWorkspaceAction({ kind: 'open-recent', workspaceId })
        }
        onRemoveRecent={(workspaceId) =>
          void workspace.handleRemoveRecentWorkspace(workspaceId)
        }
        onDismissError={workspace.dismissWorkspaceSwitchError}
      />

      {/* 7. CONFIRM WORKSPACE SWITCH / CLOSE WHEN DIRTY OR AGENT RUNNING */}
      {pendingConfirmAction && (
        <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="workspace-switch-confirm-title"
            className="w-full max-w-md rounded-lg border border-[#4a4a4a] bg-[#252526] shadow-2xl"
          >
            <header className="flex items-center gap-2 border-b border-[#3c3c3c] px-4 py-3 text-sm font-semibold text-white">
              <TriangleAlert className="h-4 w-4 text-[#e0af68]" />
              <h2 id="workspace-switch-confirm-title">
                {confirmVerb} workspace?
              </h2>
            </header>
            <p className="p-4 text-xs leading-5 text-[#cccccc]">
              {hasDirtyTabs && isAgentBusy
                ? 'You have unsaved editor changes and an active agent run. Continuing will discard unsaved changes and leave the current run.'
                : hasDirtyTabs
                  ? 'You have unsaved changes in open editor tabs. Continuing will discard those unsaved changes.'
                  : 'An agent task is currently running in this workspace. Continuing will leave the current run.'}
            </p>
            <div className="flex justify-end gap-2 border-t border-[#3c3c3c] p-3">
              <button
                type="button"
                onClick={() => setPendingConfirmAction(null)}
                className="rounded px-3 py-2 text-xs text-[#cccccc] hover:bg-[#333] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingConfirmAction;
                  setPendingConfirmAction(null);
                  void executeWorkspaceAction(action);
                }}
                className="rounded bg-[#9e3a3a] px-3 py-2 text-xs text-white hover:bg-[#b54444] cursor-pointer"
              >
                {confirmVerb} & Discard
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 8. OPEN / CREATE FOLDER MODAL DIALOG */}
      <FolderModal
        isOpen={workspace.folderModalState.isOpen}
        mode={workspace.folderModalState.mode}
        onClose={() =>
          workspace.setFolderModalState((prev) => ({ ...prev, isOpen: false }))
        }
        onSubmit={workspace.handleFolderSubmit}
      />
      {workspace.workspaceFolder && (
        <DeleteWorkspaceModal
          isOpen={isDeleteWorkspaceOpen}
          workspaceName={workspace.workspaceFolder.name}
          folderName={workspace.workspaceFolder.path}
          onClose={() => setIsDeleteWorkspaceOpen(false)}
          onConfirmDelete={workspace.handleDeleteWorkspace}
        />
      )}
      {workspace.recoveryRequest && (
        <div className="fixed inset-0 z-[100] bg-black/70 flex items-center justify-center p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="workspace-recovery-title"
            className="w-full max-w-lg rounded-lg border border-[#4a4a4a] bg-[#252526] shadow-2xl"
          >
            <header className="flex items-center gap-2 border-b border-[#3c3c3c] px-4 py-3 text-sm font-semibold text-white">
              <TriangleAlert className="h-4 w-4 text-[#e0af68]" />
              <h2 id="workspace-recovery-title">
                {workspace.recoveryRequest.reason === 'missing_manifest'
                  ? 'Existing hidden workspace data found'
                  : 'LitSift workspace data needs recovery'}
              </h2>
            </header>
            <p className="p-4 text-xs leading-5 text-[#cccccc]">
              {workspace.recoveryRequest.reason === 'missing_manifest'
                ? `${workspace.recoveryRequest.error} Choose whether to restore that previous state under a new litsift.json, or start fresh (your previous .litsift/state.json is backed up first).`
                : `${workspace.recoveryRequest.error} Choose a valid backup to restore, or reinitialize LitSift data from this browser. Reinitializing replaces the current managed state.`}
            </p>
            {workspace.recoveryError && (
              <p
                role="alert"
                className="mx-4 mb-3 rounded border border-[#8b3a3a] bg-[#3a2020] p-3 text-xs leading-5 text-[#ffb4a9]"
              >
                Recovery failed: {workspace.recoveryError}
              </p>
            )}
            <div className="flex justify-end gap-2 border-t border-[#3c3c3c] p-3">
              <button
                type="button"
                onClick={workspace.dismissRecovery}
                className="rounded px-3 py-2 text-xs text-[#cccccc] hover:bg-[#333]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={workspace.isRecovering}
                onClick={() => void workspace.finishRecovery('restore')}
                className="flex items-center gap-1 rounded bg-[#3c3c3c] px-3 py-2 text-xs text-white hover:bg-[#4a4a4a]"
              >
                <RotateCcw className="h-3 w-3" />
                {workspace.isRecovering
                  ? 'Working…'
                  : workspace.recoveryRequest.reason === 'missing_manifest'
                    ? 'Restore previous state'
                    : 'Restore backup'}
              </button>
              <button
                type="button"
                disabled={workspace.isRecovering}
                onClick={() => void workspace.finishRecovery('reinitialize')}
                className="rounded bg-[#9e3a3a] px-3 py-2 text-xs text-white hover:bg-[#b54444]"
              >
                {workspace.isRecovering
                  ? 'Working…'
                  : workspace.recoveryRequest.reason === 'missing_manifest'
                    ? 'Start fresh'
                    : 'Reinitialize'}
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
};

export default App;
