import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TitleBar } from './components/layout/TitleBar';
import { BottomPanel } from './components/layout/BottomPanel';
import { StatusBar } from './components/layout/StatusBar';
import { FolderModal } from './components/layout/FolderModal';
import { WorkbenchTiles } from './components/layout/WorkbenchTiles';
import { useWorkbenchLayout } from './hooks/useWorkbenchLayout';
import { useWorkspaceManager } from './hooks/useWorkspaceManager';
import { useEditorTabs } from './hooks/useEditorTabs';
import { RotateCcw, TriangleAlert } from 'lucide-react';
import {
  PROVENANCE_PREVIEW_EVENT,
  type ProvenanceAnchor,
  type ProvenancePreviewEventDetail,
} from './services/provenanceService';

export const App: React.FC = () => {
  const [evidencePreview, setEvidencePreview] =
    useState<ProvenanceAnchor | null>(null);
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

  const layout = useWorkbenchLayout({
    onOpenTab: (tabId, title) => tabsRef.current?.handleOpenTab(tabId, title),
  });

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

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1f1f1f] overflow-hidden select-none font-sans">
      {/* 1. TITLE BAR */}
      <TitleBar
        folderName={workspace.workspaceFolder?.name}
        isPrimarySidebarOpen={
          layout.isPrimarySidebarOpen || layout.isActivityBarVisible
        }
        isBottomPanelOpen={layout.isBottomPanelOpen}
        isSecondarySidebarOpen={layout.isSecondarySidebarOpen}
        onTogglePrimarySidebar={layout.handleTogglePrimarySidebar}
        onToggleBottomPanel={() =>
          layout.setIsBottomPanelOpen(!layout.isBottomPanelOpen)
        }
        onToggleSecondarySidebar={() =>
          layout.setIsSecondarySidebarOpen(!layout.isSecondarySidebarOpen)
        }
      />

      {/* 2. 3-TILE FLOATING WORKBENCH BODY */}
      <WorkbenchTiles
        layout={layout}
        workspace={workspace}
        tabs={tabs}
        evidencePreview={evidencePreview}
        onCloseEvidence={() => setEvidencePreview(null)}
      />

      {/* 3. HORIZONTAL RESIZER SASH */}
      {layout.isBottomPanelOpen && !layout.isBottomPanelMaximized && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            layout.isDraggingPanel.current = true;
            document.body.classList.add('cursor-row-resize');
          }}
          className="h-[4px] w-full cursor-row-resize hover:bg-[#0078d4]/40 active:bg-[#0078d4] transition-colors z-30 flex-shrink-0 flex items-center justify-center group select-none"
          title="Resize Panel"
        >
          <div className="flex flex-row items-center space-x-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
          </div>
        </div>
      )}

      {/* 4. FULL-WIDTH DOCKED BOTTOM PANEL */}
      {layout.isBottomPanelOpen && (
        <BottomPanel
          height={layout.panelHeight}
          isMaximized={layout.isBottomPanelMaximized}
          onToggleMaximize={() =>
            layout.setIsBottomPanelMaximized(!layout.isBottomPanelMaximized)
          }
          onClose={() => layout.setIsBottomPanelOpen(false)}
          activePaperContext={tabs.activePaperContext}
          workspaceDirHandle={workspace.workspaceFolder?.handle}
          activeTab={layout.bottomPanelTab}
          onTabChange={layout.setBottomPanelTab}
          onResizeStart={(e) => {
            e.preventDefault();
            layout.isDraggingPanel.current = true;
            document.body.classList.add('cursor-row-resize');
          }}
        />
      )}

      {/* 5. STATUS BAR */}
      <StatusBar
        folderName={workspace.workspaceFolder?.name}
        workspaceDirHandle={workspace.workspaceFolder?.handle}
      />

      {/* 6. OPEN / CREATE FOLDER MODAL DIALOG */}
      <FolderModal
        isOpen={workspace.folderModalState.isOpen}
        mode={workspace.folderModalState.mode}
        onClose={() =>
          workspace.setFolderModalState((prev) => ({ ...prev, isOpen: false }))
        }
        onSubmit={workspace.handleFolderSubmit}
      />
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
                LitSift workspace data needs recovery
              </h2>
            </header>
            <p className="p-4 text-xs leading-5 text-[#cccccc]">
              {workspace.recoveryRequest.error} Choose a valid backup to
              restore, or reinitialize LitSift data from this browser.
              Reinitializing replaces the current managed state.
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
                {workspace.isRecovering ? 'Working…' : 'Restore backup'}
              </button>
              <button
                type="button"
                disabled={workspace.isRecovering}
                onClick={() => void workspace.finishRecovery('reinitialize')}
                className="rounded bg-[#9e3a3a] px-3 py-2 text-xs text-white hover:bg-[#b54444]"
              >
                {workspace.isRecovering ? 'Working…' : 'Reinitialize'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default App;
