import type React from 'react';
import { ActivityBar } from './ActivityBar';
import { PrimarySideBar } from './PrimarySideBar';
import { EditorArea } from './EditorArea';
import { SecondarySideBar } from './SecondarySideBar';
import type { useWorkbenchLayout } from '../../hooks/useWorkbenchLayout';
import type { useWorkspaceManager } from '../../hooks/useWorkspaceManager';
import type { useEditorTabs } from '../../hooks/useEditorTabs';
import type { ProvenanceAnchor } from '../../services/provenanceService';
import { CellEvidenceViewer } from '../reader/CellEvidenceViewer';

export interface WorkbenchTilesProps {
  layout: ReturnType<typeof useWorkbenchLayout>;
  workspace: ReturnType<typeof useWorkspaceManager>;
  tabs: ReturnType<typeof useEditorTabs>;
  evidencePreview?: ProvenanceAnchor | null;
  onCloseEvidence?: () => void;
  onOpenFolderRequested: () => void;
  onOpenRecentRequested: (workspaceId: string) => void;
  onReconnectRequested: () => void;
  onCloseWorkspaceRequested: () => void;
  onDeleteWorkspaceRequested: () => void;
  onOpenWorkspacePicker: () => void;
  onAgentBusyChange?: (isBusy: boolean) => void;
}

export const WorkbenchTiles: React.FC<WorkbenchTilesProps> = ({
  layout,
  workspace,
  tabs,
  evidencePreview,
  onCloseEvidence,
  onOpenFolderRequested,
  onOpenRecentRequested,
  onReconnectRequested,
  onCloseWorkspaceRequested,
  onDeleteWorkspaceRequested,
  onOpenWorkspacePicker,
  onAgentBusyChange,
}) => {
  if (layout.isBottomPanelMaximized) {
    return null;
  }

  const activeTab = tabs.openTabs.find((t) => t.id === tabs.activeTabId);
  const isPdfActive = Boolean(
    activeTab?.title?.toLowerCase().endsWith('.pdf') ||
      activeTab?.path?.toLowerCase().endsWith('.pdf'),
  );

  return (
    <div
      className={`flex-1 flex overflow-hidden p-1 ${layout.isBottomPanelOpen ? 'pb-0' : ''} relative bg-[#1f1f1f] min-h-0`}
    >
      {/* TILE 1: UNIFIED LEFT TILE (ACTIVITY BAR + PRIMARY SIDE BAR) */}
      {layout.isActivityBarVisible && (
        <div
          style={{
            width: layout.isPrimarySidebarOpen
              ? `${48 + layout.primaryWidth}px`
              : '48px',
          }}
          className="h-full flex-shrink-0 rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-row relative transition-[width] duration-150 ease-out"
        >
          <ActivityBar
            activeItem={layout.activeActivityItem}
            onSelectItem={layout.handleSelectActivityItem}
            onOpenSettings={tabs.handleOpenSettings}
            hasWorkspace={Boolean(workspace.workspaceFolder)}
            onOpenFolder={onOpenFolderRequested}
            onOpenWorkspacePicker={onOpenWorkspacePicker}
            onCloseWorkspace={onCloseWorkspaceRequested}
            onDeleteWorkspace={onDeleteWorkspaceRequested}
          />
          {layout.isPrimarySidebarOpen && (
            <div className="flex-1 h-full min-w-0 flex flex-col relative overflow-hidden">
              <PrimarySideBar
                activeView={layout.activeActivityItem}
                width={layout.primaryWidth}
                workspaceFolder={workspace.workspaceFolder}
                reconciliationWarning={workspace.reconciliationWarning}
                onConfirmEmptyPrune={() => void workspace.confirmEmptyPrune()}
                onDismissReconciliationWarning={
                  workspace.dismissReconciliationWarning
                }
                onOpenFolderClick={onOpenFolderRequested}
                onNewFolderClick={onOpenFolderRequested}
                onCloseFolder={onCloseWorkspaceRequested}
                onDeleteWorkspace={onDeleteWorkspaceRequested}
                onOpenWorkspacePicker={onOpenWorkspacePicker}
                pendingReconnect={workspace.pendingReconnect}
                onReconnectWorkspace={onReconnectRequested}
                onOpenTab={tabs.handleOpenTab}
                onRenameWorkspace={workspace.handleRenameWorkspace}
                onRefreshFolder={workspace.handleRefreshFolder}
                onOpenFile={tabs.handleOpenFile}
                onRenameFile={workspace.handleRenameFile}
                onResizeStart={(e) => {
                  e.preventDefault();
                  layout.isDraggingPrimary.current = true;
                  document.body.classList.add('cursor-col-resize');
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* LEFT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
      {layout.isActivityBarVisible && layout.isPrimarySidebarOpen && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            layout.isDraggingPrimary.current = true;
            document.body.classList.add('cursor-col-resize');
          }}
          className="w-[4px] h-full cursor-col-resize hover:bg-[#0078d4] active:bg-[#0078d4] transition-colors z-20 flex-shrink-0 flex items-center justify-center group"
          title="Resize Side Bar"
        >
          <div className="flex flex-col items-center space-y-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
          </div>
        </div>
      )}

      {/* TILE 2: CENTER TILE (EDITOR AREA ONLY) */}
      {!layout.isSecondaryMaximized && (
        <div className="flex-1 flex flex-col h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden relative min-w-0">
          <div className="flex-1 overflow-hidden min-h-0">
            <EditorArea
              openTabs={tabs.openTabs}
              activeTabId={tabs.activeTabId}
              workspaceId={workspace.workspaceFolder?.id}
              onSelectTab={(id) => tabs.setActiveTabId(id)}
              onCloseTab={tabs.handleCloseTab}
              onOpenFolder={onOpenFolderRequested}
              onNewFolder={onOpenFolderRequested}
              onNewFile={tabs.handleNewFile}
              recentWorkspaces={workspace.recentWorkspaces}
              pendingReconnect={workspace.pendingReconnect}
              workspaceSwitchError={workspace.workspaceSwitchError}
              onOpenRecentWorkspace={onOpenRecentRequested}
              onReconnectWorkspace={onReconnectRequested}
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

          {/* Floated dismissible cell evidence viewer centered along bottom of reader area */}
          {evidencePreview && (
            <CellEvidenceViewer
              evidence={evidencePreview}
              onClose={() => onCloseEvidence?.()}
              isPdfActive={isPdfActive}
            />
          )}
        </div>
      )}

      {/* RIGHT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
      {!layout.isSecondaryMaximized && layout.isSecondarySidebarOpen && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            layout.isDraggingSecondary.current = true;
            document.body.classList.add('cursor-col-resize');
          }}
          onDoubleClick={() => {
            const leftTileWidth = layout.isActivityBarVisible
              ? layout.isPrimarySidebarOpen
                ? 48 + layout.primaryWidth
                : 48
              : 0;
            const halfWidth = Math.round(
              (window.innerWidth - leftTileWidth) * 0.5,
            );
            layout.setSecondaryWidth((prev) =>
              prev > 380 ? 320 : Math.max(480, halfWidth),
            );
          }}
          className="w-[4px] h-full cursor-col-resize hover:bg-[#0078d4] active:bg-[#0078d4] transition-colors z-20 flex-shrink-0 flex items-center justify-center group"
          title="Resize Secondary Side Bar (Double-click to toggle 50% width)"
        >
          <div className="flex flex-col items-center space-y-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
          </div>
        </div>
      )}

      {/* TILE 3: RIGHT TILE (AUXILIARY BAR / CHAT) */}
      {layout.isSecondarySidebarOpen && (
        <div
          style={
            layout.isSecondaryMaximized
              ? undefined
              : { width: `${layout.secondaryWidth}px` }
          }
          className={`h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-col relative transition-all duration-150 ease-out ${
            layout.isSecondaryMaximized ? 'flex-1 min-w-0' : 'flex-shrink-0'
          }`}
        >
          <SecondarySideBar
            width={layout.secondaryWidth}
            isMaximized={layout.isSecondaryMaximized}
            onToggleMaximize={() =>
              layout.setIsSecondaryMaximized(!layout.isSecondaryMaximized)
            }
            onClose={() => layout.setIsSecondarySidebarOpen(false)}
            workspaceDirHandle={workspace.workspaceFolder?.handle}
            workspaceId={workspace.workspaceFolder?.id}
            activePaperContext={tabs.activePaperContext}
            onRefreshFolder={workspace.handleRefreshFolder}
            onAgentBusyChange={onAgentBusyChange}
            onResizeStart={(e) => {
              e.preventDefault();
              layout.isDraggingSecondary.current = true;
              document.body.classList.add('cursor-col-resize');
            }}
          />
        </div>
      )}
    </div>
  );
};
