import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { TitleBar } from './components/layout/TitleBar';
import { BottomPanel } from './components/layout/BottomPanel';
import { StatusBar } from './components/layout/StatusBar';
import { FolderModal } from './components/layout/FolderModal';
import { WorkbenchTiles } from './components/layout/WorkbenchTiles';
import { useWorkbenchLayout } from './hooks/useWorkbenchLayout';
import { useWorkspaceManager } from './hooks/useWorkspaceManager';
import { useEditorTabs } from './hooks/useEditorTabs';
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

  const workspace = useWorkspaceManager({
    onWorkspaceLoaded: async (id, files, isFresh) => {
      await tabsRef.current?.applyWorkspaceSession(id, files, isFresh);
    },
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
    </div>
  );
};

export default App;
