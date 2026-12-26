import type React from 'react';
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronRight,
  ChevronDown,
  MoreHorizontal,
  FileCode,
  File,
  X,
  Pencil,
  RefreshCw,
  FileText,
  Table,
  Check,
  FileSearch,
  Folder,
  FolderOpen,
  Plus,
  History,
  RotateCw,
  Trash2,
} from 'lucide-react';
import type { WorkspaceRecord } from '../../services/db';
import type {
  ActivityBarItem,
  WorkspaceFolder,
  WorkspaceFile,
} from '../../types/layout';
import {
  groupWorkspaceFilesIntoPapers,
  type UnifiedPaperItem,
  type ReaderViewFormat,
} from '../../utils/paperReaderUtils';
import { ExplorerContextMenu } from './ExplorerContextMenu';
import {
  normalizeWorkspacePath,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import { getItemTriageKey, usePaperTriage } from '../../hooks/usePaperTriage';
import { usePaperToc } from '../../hooks/usePaperToc';
import { useExplorerFileActions } from '../../hooks/useExplorerFileActions';
import { TriageAccordionSection } from './triage/TriageAccordionSection';
import { TriageBatchBar } from './triage/TriageBatchBar';
import { TriageUndoToast } from './triage/TriageUndoToast';
import { DataGridSideBarPanel } from './DataGridSideBarPanel';
import { PdfConversionSideBarPanel } from './PdfConversionSideBarPanel';
import { FloatingMenu, MENU_ITEM_CLASS } from './FloatingMenu';

interface PrimarySideBarProps {
  activeView: ActivityBarItem;
  width: number;
  workspaceFolder: WorkspaceFolder | null;
  reconciliationWarning?: {
    missingCount: number;
    missingPaperIds: string[];
  } | null;
  onConfirmEmptyPrune?: () => void;
  onDismissReconciliationWarning?: () => void;
  onResizeStart?: (e: React.MouseEvent) => void;
  onOpenFolderClick?: () => void;
  onNewFolderClick: () => void;
  onCloseFolder: () => void;
  onDeleteWorkspace?: () => void;
  onOpenWorkspacePicker?: () => void;
  pendingReconnect?: WorkspaceRecord | null;
  onReconnectWorkspace?: () => void;
  onOpenTab: (tabId: string, title: string) => void;
  onRenameWorkspace?: (newName: string) => void;
  onRefreshFolder?: () => void;
  onOpenFile?: (file: WorkspaceFile, options?: { asText?: boolean }) => void;
  onRenameFile?: (file: WorkspaceFile, newName: string) => Promise<void>;
}

export const PrimarySideBar: React.FC<PrimarySideBarProps> = ({
  activeView,
  width: _width,
  workspaceFolder,
  reconciliationWarning,
  onConfirmEmptyPrune,
  onDismissReconciliationWarning,
  onResizeStart: _onResizeStart,
  onOpenFolderClick,
  onNewFolderClick: _onNewFolderClick,
  onCloseFolder,
  onDeleteWorkspace,
  onOpenWorkspacePicker,
  pendingReconnect,
  onReconnectWorkspace,
  onOpenTab,
  onRenameWorkspace,
  onRefreshFolder,
  onOpenFile,
  onRenameFile,
}) => {
  const [isNoFolderOpen, setIsNoFolderOpen] = useState(true);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const headerMenuButtonRef = useRef<HTMLButtonElement>(null);

  // Workspace header inline rename state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  // Re-sync file tree on file system mutations (ignore internal manifest & .litsift writes)
  useEffect(() => {
    const handleWsFileChange = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      const normPath = detail?.path
        ? normalizeWorkspacePath(detail.path).toLowerCase()
        : '';
      if (
        detail?.source === 'manifest' ||
        detail?.source === 'internal' ||
        normPath === 'litsift.json' ||
        normPath.startsWith('.litsift/')
      ) {
        return;
      }
      onRefreshFolder?.();
    };
    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleWsFileChange);
    return () =>
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleWsFileChange,
      );
  }, [onRefreshFolder]);

  // Memoize unified paper items to eliminate duplicate file rows
  const unifiedItems = useMemo(() => {
    if (!workspaceFolder?.files) return [];
    return groupWorkspaceFilesIntoPapers(workspaceFolder.files);
  }, [workspaceFolder?.files]);

  const triage = usePaperTriage({
    workspaceId: workspaceFolder?.id,
    dirHandle: workspaceFolder?.handle,
    items: unifiedItems,
    onOpenFile,
  });

  const {
    expandedFile,
    setExpandedFile,
    tocMap,
    activeSectionId,
    setPaperActiveFormats,
    loadTocForPaper,
    handleToggleExpandChevron,
    navigateToTocItem,
  } = usePaperToc({
    unifiedItems,
    onRefreshFolder,
  });

  const {
    contextMenu,
    setContextMenu,
    clipboard,
    creatingItem,
    setCreatingItem,
    newItemDraft,
    setNewItemDraft,
    editingFileKey,
    setEditingFileKey,
    fileRenameDraft,
    setFileRenameDraft,
    paperToDelete,
    setPaperToDelete,
    handleSaveItemRename,
    handleContextMenu,
    handleStartCreate,
    handleSaveCreate,
    handleCut,
    handleCopy,
    handlePaste,
    handleStartRenameItem,
    handleDuplicate,
    handleDeleteItem,
    handlePermanentDeleteSelection,
    handleConfirmDeletePaper,
    handleCopyPath,
    handleAskAgent,
    handleRevealInExplorer,
  } = useExplorerFileActions({
    workspaceFolder,
    unifiedItems,
    triage,
    onOpenFile,
    onRenameFile,
    onRefreshFolder,
  });

  // Single-key triage hotkeys while reading/navigating
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      )
        return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;

      const selected = Array.from(triage.selectedIds);
      if (selected.length === 0) return;

      const key = e.key.toLowerCase();
      if (key === 'd') {
        e.preventDefault();
        triage.handleMoveToStatus(selected, 'done');
        if (selected.length === 1) {
          triage.advanceToNextPending(selected[0]);
        }
      } else if (key === 'r') {
        e.preventDefault();
        triage.handleMoveToStatus(selected, 'review');
      } else if (key === 'p') {
        e.preventDefault();
        triage.handleMoveToStatus(selected, 'pending');
      } else if (key === 'delete') {
        e.preventDefault();
        const deletedSet = new Set(
          triage.categorized.deleted.map((p) => getItemTriageKey(p)),
        );
        const allInDeleted = selected.every((id) => deletedSet.has(id));
        if (allInDeleted) {
          void handlePermanentDeleteSelection(selected);
        } else {
          triage.handleMoveToStatus(selected, 'deleted');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triage, handlePermanentDeleteSelection]);

  const handleItemClick = async (item: UnifiedPaperItem) => {
    if (item.isOther) {
      if (item.rawFile) {
        if (onOpenFile) {
          onOpenFile(item.rawFile);
        } else {
          onOpenTab(item.rawFile.path || item.rawFile.name, item.rawFile.name);
        }
      }
      setExpandedFile(null);
      return;
    }

    const targetFile = item.hasMd && item.mdFile ? item.mdFile : item.pdfFile;
    if (targetFile) {
      if (onOpenFile) {
        onOpenFile(targetFile);
      } else {
        onOpenTab(targetFile.path || targetFile.name, targetFile.name);
      }
    }

    const defaultFmt: ReaderViewFormat =
      item.hasMd && item.mdFile ? 'reading' : 'pdf';
    setPaperActiveFormats((prev) => ({
      ...prev,
      [item.fileBase]: defaultFmt,
    }));

    if (expandedFile === item.fileBase) {
      setExpandedFile(null);
      return;
    }

    setExpandedFile(item.fileBase);
    await loadTocForPaper(item, defaultFmt);
  };

  const handleStartRename = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (workspaceFolder) {
      setNameDraft(workspaceFolder.name);
      setIsEditingName(true);
    }
  };

  const handleSaveRename = () => {
    const trimmed = nameDraft.trim();
    if (trimmed && onRenameWorkspace && trimmed !== workspaceFolder?.name) {
      onRenameWorkspace(trimmed);
    }
    setIsEditingName(false);
  };

  const getHeaderTitle = () => {
    switch (activeView) {
      case 'explorer':
        return workspaceFolder ? workspaceFolder.name : 'Explorer';
      case 'paper-search':
        return 'Paper Search';
      case 'data-grid':
        return workspaceFolder ? workspaceFolder.name : 'Tables';
      case 'pdf-sync':
        return 'PDF Sync';
      default:
        return 'Side Bar';
    }
  };

  const handleOpenAction = () => {
    if (onOpenFolderClick) {
      onOpenFolderClick();
    }
  };

  const renderFileIcon = (fileName: string) => {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.pdf')) {
      return (
        <FileText className="w-3.5 h-3.5 mr-2 text-[#e06c75] flex-shrink-0" />
      );
    }
    if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
      return (
        <Table className="w-3.5 h-3.5 mr-2 text-[#98c379] flex-shrink-0" />
      );
    }
    if (lower.endsWith('.md') || lower.endsWith('.txt')) {
      return <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />;
    }
    return (
      <FileCode className="w-3.5 h-3.5 mr-2 text-[#61afef] flex-shrink-0" />
    );
  };

  const renderItemIcon = (item: UnifiedPaperItem) => {
    if (item.isOther && item.rawFile) {
      return renderFileIcon(item.rawFile.name);
    }
    if (item.hasPdf) {
      return (
        <FileText className="w-3.5 h-3.5 mr-2 text-[#e06c75] flex-shrink-0" />
      );
    }
    return <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />;
  };

  return (
    <div className="w-full h-full bg-[#181818] flex flex-col select-none relative z-10 font-sans">
      {/* Side Bar Header (Borderless) */}
      <div className="h-[35px] px-3 flex items-center justify-between text-[11px] font-semibold text-[#cccccc] relative">
        {activeView === 'explorer' && workspaceFolder && isEditingName ? (
          <div className="flex items-center space-x-1 flex-1 py-0.5 mr-2">
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSaveRename();
                if (e.key === 'Escape') setIsEditingName(false);
              }}
              onBlur={handleSaveRename}
              className="bg-[#1e1e1e] border border-[#007acc] rounded px-1.5 py-0.5 text-xs text-white focus:outline-none flex-1 min-w-0"
            />
            <button
              type="button"
              onClick={handleSaveRename}
              className="text-[#38bdf8] hover:text-white p-0.5 cursor-pointer"
              title="Save name"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <span
            className="truncate select-none tracking-wide text-[#cccccc] hover:text-white transition-colors cursor-pointer font-semibold"
            onDoubleClick={
              activeView === 'explorer' && workspaceFolder
                ? () => handleStartRename()
                : undefined
            }
            title={
              activeView === 'explorer' && workspaceFolder
                ? 'Double-click to rename workspace'
                : undefined
            }
          >
            {activeView === 'explorer' && workspaceFolder
              ? workspaceFolder.name
              : getHeaderTitle()}
          </span>
        )}

        <div className="flex items-center space-x-0.5 relative">
          {activeView === 'data-grid' && (
            <button
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent('litsift-create-new-matrix'),
                );
              }}
              title="Create new matrix"
              className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}

          {activeView === 'pdf-sync' && workspaceFolder && (
            <>
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent('litsift-pdf-sync-pick'),
                  );
                }}
                title="Import MinerU .zip or .md"
                className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(
                    new CustomEvent('litsift-pdf-sync-scan'),
                  );
                }}
                title="Rescan workspace .zip bundles"
                className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {activeView === 'explorer' && workspaceFolder && onRefreshFolder && (
            <button
              type="button"
              onClick={() => onRefreshFolder()}
              title="Refresh Explorer"
              className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}

          {activeView === 'explorer' && workspaceFolder ? (
            <>
              <button
                ref={headerMenuButtonRef}
                type="button"
                onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                title="More Actions"
                aria-expanded={isHeaderMenuOpen}
                aria-haspopup="menu"
                className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              <FloatingMenu
                isOpen={isHeaderMenuOpen}
                anchorRef={headerMenuButtonRef}
                onClose={() => setIsHeaderMenuOpen(false)}
                align="start"
                ariaLabel="Workspace Actions"
              >
                {onOpenFolderClick && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      onOpenFolderClick();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <FolderOpen className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
                    <span>Open Folder…</span>
                  </button>
                )}
                {onOpenWorkspacePicker && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      onOpenWorkspacePicker();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <History className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
                    <span>Switch Workspace…</span>
                  </button>
                )}
                {(onOpenFolderClick || onOpenWorkspacePicker) && (
                  <div className="my-1 border-t border-[#333333]" />
                )}
                {onRenameWorkspace && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={(e) => {
                      setIsHeaderMenuOpen(false);
                      handleStartRename(e);
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Pencil className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
                    <span>Rename</span>
                  </button>
                )}
                {workspaceFolder && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      handleRevealInExplorer();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <FolderOpen className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#e5c07b]" />
                    <span>Reveal in File Explorer</span>
                  </button>
                )}
                {onCloseFolder && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      onCloseFolder();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <X className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#858585]" />
                    <span>Close Workspace</span>
                  </button>
                )}
                {onDeleteWorkspace && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      onDeleteWorkspace();
                    }}
                    className={`${MENU_ITEM_CLASS} text-[#f87171]`}
                  >
                    <Trash2 className="w-3.5 h-3.5 mr-2 flex-shrink-0 text-[#f87171]" />
                    <span>Delete Workspace…</span>
                  </button>
                )}
              </FloatingMenu>
            </>
          ) : (
            <button
              type="button"
              className="text-[#858585] hover:text-white p-1 rounded"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Side Bar Body */}
      <div
        className="flex-1 min-h-0 flex flex-col text-xs overflow-hidden relative"
        onContextMenu={(e) => {
          if (activeView === 'explorer' && workspaceFolder) {
            handleContextMenu(e, null);
          }
        }}
      >
        {activeView === 'explorer' && (
          <>
            {/* Case A: No Folder Opened */}
            {!workspaceFolder ? (
              <div className="space-y-0.5 p-2 overflow-y-auto flex-1">
                {/* Accordion: No Folder Opened */}
                <button
                  type="button"
                  onClick={() => setIsNoFolderOpen(!isNoFolderOpen)}
                  aria-expanded={isNoFolderOpen}
                  className="flex w-full items-center border-0 bg-transparent px-3 py-1 text-left text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
                >
                  {isNoFolderOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                  )}
                  <span>No Folder Opened</span>
                </button>

                {isNoFolderOpen && (
                  <div className="px-4 py-2 space-y-3">
                    <p className="text-xs text-[#858585] leading-relaxed">
                      You have not yet opened a workspace folder.
                    </p>

                    <div className="space-y-2">
                      {pendingReconnect && onReconnectWorkspace && (
                        <button
                          type="button"
                          onClick={onReconnectWorkspace}
                          className="w-full py-1.5 px-3 flex items-center justify-center gap-1.5 bg-[#007acc]/20 hover:bg-[#007acc]/30 border border-[#007acc]/50 text-[#7dd3fc] rounded text-xs font-medium cursor-pointer transition-colors"
                        >
                          <RotateCw className="w-3 h-3 flex-shrink-0" />
                          <span className="truncate">
                            Reconnect {pendingReconnect.name}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleOpenAction}
                        className="w-full py-1.5 px-3 bg-[#007acc] hover:bg-[#0062a3] text-white rounded text-xs font-semibold cursor-pointer transition-colors shadow-sm"
                      >
                        Open Workspace
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Case B: Folder Is Opened with 4-Stage Triage */
              <div
                onContextMenu={(e) => handleContextMenu(e, null)}
                className="flex-1 min-h-0 flex flex-col overflow-hidden relative"
              >
                {/* Inline Creation Input */}
                {creatingItem && (
                  <div className="flex items-center px-2 py-1 mx-2 bg-[#2a2d2e] rounded mb-1 border border-[#007acc] animate-in fade-in duration-100">
                    {creatingItem.type === 'file' ? (
                      <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
                    ) : (
                      <Folder className="w-3.5 h-3.5 mr-2 text-[#e5c07b] flex-shrink-0" />
                    )}
                    <input
                      type="text"
                      value={newItemDraft}
                      placeholder={
                        creatingItem.type === 'file'
                          ? 'filename.txt'
                          : 'folder_name'
                      }
                      onChange={(e) => setNewItemDraft(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                          await handleSaveCreate();
                        } else if (e.key === 'Escape') {
                          setCreatingItem(null);
                          setNewItemDraft('');
                        }
                      }}
                      onBlur={async () => {
                        if (newItemDraft.trim()) {
                          await handleSaveCreate();
                        } else {
                          setCreatingItem(null);
                          setNewItemDraft('');
                        }
                      }}
                      className="bg-transparent border-0 text-xs text-white focus:outline-none flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCreate}
                      className="text-[#38bdf8] hover:text-white p-0.5"
                      title="Create"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Mass-disappearance circuit breaker warning banner */}
                {reconciliationWarning && (
                  <div className="mx-2 my-1.5 p-2 rounded border border-amber-500/40 bg-amber-950/40 text-[11px] text-amber-100 space-y-1.5 shrink-0">
                    <div className="leading-snug">
                      All {reconciliationWarning.missingCount} indexed paper(s)
                      appear missing from disk. Internal data was kept safe.
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <button
                        type="button"
                        onClick={onConfirmEmptyPrune}
                        className="px-2 py-0.5 rounded bg-amber-600/80 hover:bg-amber-500 text-white text-[10px] font-medium cursor-pointer"
                      >
                        Prune Data
                      </button>
                      <button
                        type="button"
                        onClick={onDismissReconciliationWarning}
                        className="px-2 py-0.5 rounded bg-[#2d2d2d] hover:bg-[#3c3c3c] text-[#d4d4d4] text-[10px] cursor-pointer"
                      >
                        Keep for Now
                      </button>
                    </div>
                  </div>
                )}

                {/* 1. PENDING */}
                <TriageAccordionSection
                  status="pending"
                  label="PENDING"
                  items={triage.categorized.pending}
                  filteredItems={triage.filteredItems.pending}
                  isOpen={triage.activeSection === 'pending'}
                  onToggle={() => triage.toggleSection('pending')}
                  onDrop={(e) => triage.handleDropOnSection(e, 'pending')}
                  selectedIds={triage.selectedIds}
                  onItemSelect={triage.handleItemSelect}
                  onItemClick={handleItemClick}
                  onItemDoubleClick={handleItemClick}
                  onContextMenu={handleContextMenu}
                  onDragStart={triage.handleDragStart}
                  onMoveToStatus={(item, status) =>
                    triage.handleMoveToStatus([getItemTriageKey(item)], status)
                  }
                  onPermanentDelete={handleDeleteItem}
                  expandedFile={expandedFile}
                  onToggleExpandChevron={handleToggleExpandChevron}
                  tocMap={tocMap}
                  activeSectionId={activeSectionId}
                  onTocItemClick={navigateToTocItem}
                  editingFileKey={editingFileKey}
                  fileRenameDraft={fileRenameDraft}
                  onRenameDraftChange={setFileRenameDraft}
                  onSaveRename={handleSaveItemRename}
                  onCancelRename={() => setEditingFileKey(null)}
                  renderItemIcon={renderItemIcon}
                  searchQuery={triage.searchQuery}
                  onSearchChange={triage.setSearchQuery}
                />

                {/* 2. DONE */}
                <TriageAccordionSection
                  status="done"
                  label="DONE"
                  items={triage.categorized.done}
                  filteredItems={triage.filteredItems.done}
                  isOpen={triage.activeSection === 'done'}
                  onToggle={() => triage.toggleSection('done')}
                  onDrop={(e) => triage.handleDropOnSection(e, 'done')}
                  selectedIds={triage.selectedIds}
                  onItemSelect={triage.handleItemSelect}
                  onItemClick={handleItemClick}
                  onItemDoubleClick={handleItemClick}
                  onContextMenu={handleContextMenu}
                  onDragStart={triage.handleDragStart}
                  onMoveToStatus={(item, status) =>
                    triage.handleMoveToStatus([getItemTriageKey(item)], status)
                  }
                  onPermanentDelete={handleDeleteItem}
                  expandedFile={expandedFile}
                  onToggleExpandChevron={handleToggleExpandChevron}
                  tocMap={tocMap}
                  activeSectionId={activeSectionId}
                  onTocItemClick={navigateToTocItem}
                  editingFileKey={editingFileKey}
                  fileRenameDraft={fileRenameDraft}
                  onRenameDraftChange={setFileRenameDraft}
                  onSaveRename={handleSaveItemRename}
                  onCancelRename={() => setEditingFileKey(null)}
                  renderItemIcon={renderItemIcon}
                  searchQuery={triage.searchQuery}
                  onSearchChange={triage.setSearchQuery}
                />

                {/* 3. REVIEW */}
                <TriageAccordionSection
                  status="review"
                  label="REVIEW"
                  items={triage.categorized.review}
                  filteredItems={triage.filteredItems.review}
                  isOpen={triage.activeSection === 'review'}
                  onToggle={() => triage.toggleSection('review')}
                  onDrop={(e) => triage.handleDropOnSection(e, 'review')}
                  selectedIds={triage.selectedIds}
                  onItemSelect={triage.handleItemSelect}
                  onItemClick={handleItemClick}
                  onItemDoubleClick={handleItemClick}
                  onContextMenu={handleContextMenu}
                  onDragStart={triage.handleDragStart}
                  onMoveToStatus={(item, status) =>
                    triage.handleMoveToStatus([getItemTriageKey(item)], status)
                  }
                  onPermanentDelete={handleDeleteItem}
                  expandedFile={expandedFile}
                  onToggleExpandChevron={handleToggleExpandChevron}
                  tocMap={tocMap}
                  activeSectionId={activeSectionId}
                  onTocItemClick={navigateToTocItem}
                  editingFileKey={editingFileKey}
                  fileRenameDraft={fileRenameDraft}
                  onRenameDraftChange={setFileRenameDraft}
                  onSaveRename={handleSaveItemRename}
                  onCancelRename={() => setEditingFileKey(null)}
                  renderItemIcon={renderItemIcon}
                  searchQuery={triage.searchQuery}
                  onSearchChange={triage.setSearchQuery}
                />

                {/* 4. DELETED */}
                <TriageAccordionSection
                  status="deleted"
                  label="DELETED"
                  items={triage.categorized.deleted}
                  filteredItems={triage.filteredItems.deleted}
                  isOpen={triage.activeSection === 'deleted'}
                  onToggle={() => triage.toggleSection('deleted')}
                  onDrop={(e) => triage.handleDropOnSection(e, 'deleted')}
                  selectedIds={triage.selectedIds}
                  onItemSelect={triage.handleItemSelect}
                  onItemClick={handleItemClick}
                  onItemDoubleClick={handleItemClick}
                  onContextMenu={handleContextMenu}
                  onDragStart={triage.handleDragStart}
                  onMoveToStatus={(item, status) =>
                    triage.handleMoveToStatus([getItemTriageKey(item)], status)
                  }
                  onPermanentDelete={handleDeleteItem}
                  expandedFile={expandedFile}
                  onToggleExpandChevron={handleToggleExpandChevron}
                  tocMap={tocMap}
                  activeSectionId={activeSectionId}
                  onTocItemClick={navigateToTocItem}
                  editingFileKey={editingFileKey}
                  fileRenameDraft={fileRenameDraft}
                  onRenameDraftChange={setFileRenameDraft}
                  onSaveRename={handleSaveItemRename}
                  onCancelRename={() => setEditingFileKey(null)}
                  renderItemIcon={renderItemIcon}
                  searchQuery={triage.searchQuery}
                  onSearchChange={triage.setSearchQuery}
                />
              </div>
            )}
          </>
        )}

        {/* Paper Search View */}
        {activeView === 'paper-search' && (
          <div className="p-3 space-y-3 overflow-y-auto flex-1">
            <div className="text-[11px] text-[#858585] leading-relaxed">
              Query millions of open access biomedical and scientific papers via
              Europe PMC & OpenAlex.
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('search-import', 'Search & Import')}
              className="w-full py-1.5 px-3 bg-[#007acc] hover:bg-[#0062a3] text-white rounded text-xs font-medium cursor-pointer transition-colors flex items-center justify-center space-x-1.5 shadow-sm"
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>Open Search Canvas</span>
            </button>
            <div className="pt-2 border-t border-[#2b2b2b] space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6e7681]">
                Supported Inputs
              </div>
              <ul className="text-[11px] text-[#858585] space-y-1">
                <li>• Free-text keywords & queries</li>
                <li>
                  • DOIs (
                  <span className="font-mono text-[#a5d6ff]">10.1016/...</span>)
                </li>
                <li>
                  • PubMed IDs (
                  <span className="font-mono text-[#a5d6ff]">38189543</span>)
                </li>
                <li>
                  • PMC IDs (
                  <span className="font-mono text-[#a5d6ff]">PMC10772984</span>)
                </li>
                <li>• Batch multi-line identifiers</li>
                <li>• Direct PDF / CSV drag & drop</li>
              </ul>
            </div>
          </div>
        )}

        {/* Data Grid View */}
        {activeView === 'data-grid' && (
          <DataGridSideBarPanel
            workspaceFolder={workspaceFolder}
            onOpenTab={onOpenTab}
            onOpenFile={onOpenFile}
            onRefreshFolder={onRefreshFolder}
          />
        )}

        {/* PDF Sync View */}
        {activeView === 'pdf-sync' && (
          <PdfConversionSideBarPanel
            workspaceFolder={workspaceFolder}
            onOpenFile={onOpenFile}
            onRefreshFolder={onRefreshFolder}
          />
        )}
      </div>

      {/* Multi-Selection Floating Action Bar */}
      <TriageBatchBar
        selectedCount={triage.selectedIds.size}
        isDeletedView={
          triage.selectedIds.size > 0 &&
          Array.from(triage.selectedIds).every((id) =>
            triage.categorized.deleted.some((p) => getItemTriageKey(p) === id),
          )
        }
        onMoveToStatus={(status) => {
          const selected = Array.from(triage.selectedIds);
          const allInDeleted =
            selected.length > 0 &&
            selected.every((id) =>
              triage.categorized.deleted.some(
                (p) => getItemTriageKey(p) === id,
              ),
            );
          if (status === 'deleted' && allInDeleted) {
            void handlePermanentDeleteSelection(selected);
          } else {
            triage.handleMoveToStatus(selected, status);
          }
        }}
        onClear={triage.clearSelection}
      />

      {/* Undo / Redo Toast */}
      {triage.undoToast && (
        <TriageUndoToast
          message={triage.undoToast.message}
          onUndo={triage.handleUndo}
          onDismiss={triage.dismissUndoToast}
        />
      )}

      {/* Explorer Right-Click Context Menu */}
      {contextMenu && (
        <ExplorerContextMenu
          position={contextMenu}
          clipboard={clipboard}
          onClose={() => setContextMenu(null)}
          onRevealInExplorer={handleRevealInExplorer}
          onOpenInDataGrid={(item) => {
            const targetFile = item.rawFile || item.mdFile || item.pdfFile;
            if (targetFile && onOpenFile) {
              onOpenFile(targetFile, { asText: false });
            }
          }}
          onOpenAsText={(item) => {
            const targetFile = item.rawFile || item.mdFile || item.pdfFile;
            if (targetFile && onOpenFile) {
              onOpenFile(targetFile, { asText: true });
            }
          }}
          onNewFile={(parentDir) => handleStartCreate('file', parentDir)}
          onNewFolder={(parentDir) => handleStartCreate('folder', parentDir)}
          onCut={handleCut}
          onCopy={handleCopy}
          onPaste={handlePaste}
          onRename={handleStartRenameItem}
          onDuplicate={handleDuplicate}
          onDelete={handleDeleteItem}
          onCopyPath={handleCopyPath}
          onAskAgent={handleAskAgent}
          currentStatus={
            contextMenu.targetItem
              ? (() => {
                  const key = getItemTriageKey(contextMenu.targetItem);
                  if (
                    triage.categorized.done.some(
                      (p) => getItemTriageKey(p) === key,
                    )
                  )
                    return 'done';
                  if (
                    triage.categorized.review.some(
                      (p) => getItemTriageKey(p) === key,
                    )
                  )
                    return 'review';
                  if (
                    triage.categorized.deleted.some(
                      (p) => getItemTriageKey(p) === key,
                    )
                  )
                    return 'deleted';
                  return 'pending';
                })()
              : undefined
          }
          onMoveToStatus={(item, status) =>
            triage.handleMoveToStatus([getItemTriageKey(item)], status)
          }
        />
      )}

      {/* Delete Paper Cascade Confirmation Modal */}
      {paperToDelete && (
        <DeletePaperModal
          isOpen={true}
          paperTitle={paperToDelete.title}
          paperFileBase={paperToDelete.fileBase}
          onClose={() => setPaperToDelete(null)}
          onConfirmDelete={handleConfirmDeletePaper}
        />
      )}
    </div>
  );
};

export default PrimarySideBar;
