import React, { useState, useEffect, useRef } from 'react';
import { TitleBar } from './components/layout/TitleBar';
import { ActivityBar } from './components/layout/ActivityBar';
import { PrimarySideBar } from './components/layout/PrimarySideBar';
import { SecondarySideBar } from './components/layout/SecondarySideBar';
import { BottomPanel } from './components/layout/BottomPanel';
import { EditorArea } from './components/layout/EditorArea';
import { StatusBar } from './components/layout/StatusBar';
import { FolderModal } from './components/layout/FolderModal';
import { ActivityBarItem, EditorTab, WorkspaceFolder, WorkspaceFile } from './types/layout';
import { 
  pickWorkspaceDirectory, 
  scanWorkspaceFiles, 
  readOrCreateWorkspaceManifest, 
  saveWorkspaceManifest, 
  readTextFileHandle, 
  isFileSystemAccessSupported, 
  verifyHandlePermission,
  renamePaperWithCascade,
  syncWorkspacePdfRegistry 
} from './services/fileSystemService';
import { db } from './services/db';
import { 
  saveWorkspaceSession, 
  loadWorkspaceSession, 
  loadWorkbenchLayout, 
  saveWorkbenchLayout, 
  type WorkbenchLayoutState 
} from './utils/sessionManager';
import { getPaperFileBase, ReaderViewFormat } from './utils/paperReaderUtils';
import { type ActivePaperContext } from './components/layout/BottomPanelDataGrid';

export const App: React.FC = () => {
  // Synchronously load saved workbench layout for instant, zero-flicker reload restoration
  const initialLayout = useRef<WorkbenchLayoutState>(loadWorkbenchLayout()).current;

  // Panel Visibilities
  const [isActivityBarVisible, setIsActivityBarVisible] = useState(initialLayout.isActivityBarVisible);
  const [isPrimarySidebarOpen, setIsPrimarySidebarOpen] = useState(initialLayout.isPrimarySidebarOpen);
  const [isSecondarySidebarOpen, setIsSecondarySidebarOpen] = useState(initialLayout.isSecondarySidebarOpen);
  const [isBottomPanelOpen, setIsBottomPanelOpen] = useState(initialLayout.isBottomPanelOpen);
  const [isBottomPanelMaximized, setIsBottomPanelMaximized] = useState(initialLayout.isBottomPanelMaximized);
  const [bottomPanelTab, setBottomPanelTab] = useState<'output' | 'grid'>('output');

  // Active Navigation & Paper Context
  const [activeActivityItem, setActiveActivityItem] = useState<ActivityBarItem>(initialLayout.activeActivityItem);
  const [activePaperContext, setActivePaperContext] = useState<ActivePaperContext | null>(null);

  // Resizable Dimensions
  const [primaryWidth, setPrimaryWidth] = useState(initialLayout.primaryWidth);
  const [secondaryWidth, setSecondaryWidth] = useState(initialLayout.secondaryWidth);
  const [panelHeight, setPanelHeight] = useState(initialLayout.panelHeight);
  const [isSecondaryMaximized, setIsSecondaryMaximized] = useState(initialLayout.isSecondaryMaximized);

  // Dragging states
  const isDraggingPrimary = useRef(false);
  const isDraggingSecondary = useRef(false);
  const isDraggingPanel = useRef(false);

  // Workspace Folder State (Null by default: No folder opened)
  const [workspaceFolder, setWorkspaceFolder] = useState<WorkspaceFolder | null>(null);

  // Modal dialog state for Open / Create Folder
  const [folderModalState, setFolderModalState] = useState<{ isOpen: boolean; mode: 'open' | 'create' }>({
    isOpen: false,
    mode: 'open',
  });

  // Editor Tabs (defaults to Welcome Landing Page)
  const [openTabs, setOpenTabs] = useState<EditorTab[]>([
    { id: 'welcome', title: 'Welcome' },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('welcome');

  // Activity Bar Navigation Click
  const handleSelectActivityItem = (item: ActivityBarItem) => {
    if (item === 'paper-search') {
      if (!openTabs.find((t) => t.id === 'search-import')) {
        setOpenTabs((prev) => [...prev, { id: 'search-import', title: 'Search & Import' }]);
      }
      setActiveTabId('search-import');
      setActiveActivityItem('paper-search');
      setIsPrimarySidebarOpen(true);
      setIsActivityBarVisible(true);
      return;
    }

    if (item === 'data-grid') {
      if (!openTabs.find((t) => t.id === 'data-grid')) {
        setOpenTabs((prev) => [...prev, { id: 'data-grid', title: 'Data Grid' }]);
      }
      setActiveTabId('data-grid');
      setActiveActivityItem('data-grid');
      setIsPrimarySidebarOpen(true);
      setIsActivityBarVisible(true);
      return;
    }

    if (activeActivityItem === item && isPrimarySidebarOpen) {
      setIsPrimarySidebarOpen(false);
    } else {
      setActiveActivityItem(item);
      setIsPrimarySidebarOpen(true);
      setIsActivityBarVisible(true);
    }
  };

  // Toggle Primary Sidebar (Full -> Slim -> Hidden -> Full)
  const handleTogglePrimarySidebar = () => {
    if (isPrimarySidebarOpen) {
      setIsPrimarySidebarOpen(false);
    } else if (isActivityBarVisible) {
      setIsActivityBarVisible(false);
    } else {
      setIsActivityBarVisible(true);
      setIsPrimarySidebarOpen(true);
    }
  };

  // Open Tab Handler
  const handleOpenTab = (tabId: string, title: string) => {
    const isPdf = title.toLowerCase().endsWith('.pdf') || tabId.toLowerCase().endsWith('.pdf');
    const isMd = title.toLowerCase().endsWith('.md') || tabId.toLowerCase().endsWith('.md');
    const isPaper = isPdf || isMd;

    if (isPaper) {
      const targetBase = getPaperFileBase(tabId || title);
      const existingTab = openTabs.find((t) => {
        if (t.id === 'welcome' || t.id === 'search-import' || t.id === 'settings') return false;
        const tIsPaper =
          t.title.toLowerCase().endsWith('.md') ||
          t.title.toLowerCase().endsWith('.pdf') ||
          (t.path && (t.path.toLowerCase().endsWith('.md') || t.path.toLowerCase().endsWith('.pdf')));
        if (!tIsPaper) return false;
        return getPaperFileBase(t.path || t.title) === targetBase;
      });

      if (existingTab) {
        setActiveTabId(existingTab.id);
        const targetFormat: ReaderViewFormat = isPdf ? 'pdf' : 'reading';
        window.dispatchEvent(
          new CustomEvent('litsift-set-paper-format', {
            detail: { tabId: existingTab.id, fileBase: targetBase, format: targetFormat },
          })
        );
        return;
      }
    }

    if (!openTabs.find((t) => t.id === tabId)) {
      setOpenTabs((prev) => [...prev, { id: tabId, title }]);
    }
    setActiveTabId(tabId);
  };

  // Open Settings Tab Handler
  const handleOpenSettings = () => {
    if (!openTabs.find((t) => t.id === 'settings')) {
      setOpenTabs((prev) => [...prev, { id: 'settings', title: 'Settings' }]);
    }
    setActiveTabId('settings');
    setIsSecondaryMaximized(false);
  };

  // Close Tab Handler
  const handleCloseTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const remaining = openTabs.filter((t) => t.id !== id);
    setOpenTabs(remaining);
    if (activeTabId === id) {
      if (remaining.length > 0) {
        setActiveTabId(remaining[remaining.length - 1].id);
      } else {
        // When all tabs are closed: show Search & Import if workspace is open, otherwise Welcome
        if (workspaceFolder) {
          setOpenTabs([{ id: 'search-import', title: 'Search & Import' }]);
          setActiveTabId('search-import');
        } else {
          setOpenTabs([{ id: 'welcome', title: 'Welcome' }]);
          setActiveTabId('welcome');
        }
      }
    }
  };

  // Tracks whether session rehydration on initial mount has completed
  const isRestoredRef = useRef(false);

  // Unconditional debounced auto-save of workbench layout (persists even with no folder opened)
  useEffect(() => {
    const timer = setTimeout(() => {
      saveWorkbenchLayout({
        isActivityBarVisible,
        isPrimarySidebarOpen,
        isSecondarySidebarOpen,
        isBottomPanelOpen,
        isBottomPanelMaximized,
        isSecondaryMaximized,
        activeActivityItem,
        primaryWidth,
        secondaryWidth,
        panelHeight,
      });
    }, 200);

    return () => clearTimeout(timer);
  }, [
    isActivityBarVisible,
    isPrimarySidebarOpen,
    isSecondarySidebarOpen,
    isBottomPanelOpen,
    isBottomPanelMaximized,
    isSecondaryMaximized,
    activeActivityItem,
    primaryWidth,
    secondaryWidth,
    panelHeight,
  ]);

  // Debounced auto-save workspace session whenever tabs, activeTab, or panels change
  useEffect(() => {
    if (!workspaceFolder?.id || !isRestoredRef.current) return;

    const timer = setTimeout(() => {
      const tabsToSave = openTabs
        .filter((t) => t.id !== 'welcome')
        .map((t) => ({
          id: t.id,
          title: t.title,
          path: t.path,
        }));

      saveWorkspaceSession({
        workspaceId: workspaceFolder.id!,
        openTabs: tabsToSave,
        activeTabId,
        activeActivityItem,
        isPrimarySidebarOpen,
        primaryWidth,
        isSecondarySidebarOpen,
        secondaryWidth,
        isBottomPanelOpen,
        panelHeight,
        isBottomPanelMaximized,
        isSecondaryMaximized,
        isActivityBarVisible,
        updatedAt: Date.now(),
      });
    }, 300);

    return () => clearTimeout(timer);
  }, [
    workspaceFolder?.id,
    openTabs,
    activeTabId,
    activeActivityItem,
    isPrimarySidebarOpen,
    primaryWidth,
    isSecondarySidebarOpen,
    secondaryWidth,
    isBottomPanelOpen,
    panelHeight,
    isBottomPanelMaximized,
    isSecondaryMaximized,
    isActivityBarVisible,
  ]);

// Helper to locate the first available PDF in a workspace (prioritizing papers/ subfolder)
const findFirstWorkspacePdf = (fileList: WorkspaceFile[]): WorkspaceFile | undefined => {
  const inPapers = fileList.find(
    (f) =>
      !f.isDir &&
      (f.path?.startsWith('papers/') || f.path?.startsWith('papers\\')) &&
      (f.extension === 'pdf' || f.name.toLowerCase().endsWith('.pdf')) &&
      f.handle &&
      f.handle.kind === 'file'
  );
  if (inPapers) return inPapers;

  return fileList.find(
    (f) =>
      !f.isDir &&
      (f.extension === 'pdf' || f.name.toLowerCase().endsWith('.pdf')) &&
      f.handle &&
      f.handle.kind === 'file'
  );
};

  // Helper to open default content when no prior user tabs are open:
  // If workspace contains a PDF, open it in central reader; otherwise open Search & Import.
  const openDefaultWorkspaceContent = (files: WorkspaceFile[]) => {
    const firstPdf = findFirstWorkspacePdf(files);
    if (firstPdf && firstPdf.handle && firstPdf.handle.kind === 'file') {
      const tabId = firstPdf.path || firstPdf.name;
      const targetBase = getPaperFileBase(firstPdf.path || firstPdf.name);
      setOpenTabs([
        {
          id: tabId,
          title: firstPdf.name,
          path: firstPdf.path || firstPdf.name,
          handle: firstPdf.handle as FileSystemFileHandle,
          content: '',
        },
      ]);
      setActiveTabId(tabId);
      setIsPrimarySidebarOpen(true);
      setActiveActivityItem('explorer');

      // Dispatch event to activate PDF viewer mode for this paper tab
      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('litsift-set-paper-format', {
            detail: { tabId, fileBase: targetBase, format: 'pdf' as ReaderViewFormat },
          })
        );
      }, 50);
    } else {
      setIsPrimarySidebarOpen(true);
      setActiveActivityItem('explorer');
      setOpenTabs([{ id: 'search-import', title: 'Search & Import' }]);
      setActiveTabId('search-import');
    }
  };

  // Restores saved tabs and layout for a workspace from localStorage
  const applyWorkspaceSession = async (
    workspaceId: string,
    files: WorkspaceFile[],
    isFreshOpen = false
  ) => {
    const savedSession = loadWorkspaceSession(workspaceId);
    if (savedSession) {
      // 1. Restore layout dimensions and visibility states
      if (savedSession.activeActivityItem) {
        setActiveActivityItem(savedSession.activeActivityItem);
      }
      if (typeof savedSession.isPrimarySidebarOpen === 'boolean') {
        setIsPrimarySidebarOpen(savedSession.isPrimarySidebarOpen);
      }
      if (savedSession.primaryWidth) {
        setPrimaryWidth(savedSession.primaryWidth);
      }
      if (typeof savedSession.isSecondarySidebarOpen === 'boolean') {
        setIsSecondarySidebarOpen(savedSession.isSecondarySidebarOpen);
      }
      if (savedSession.secondaryWidth) {
        setSecondaryWidth(savedSession.secondaryWidth);
      }
      if (typeof savedSession.isBottomPanelOpen === 'boolean') {
        setIsBottomPanelOpen(savedSession.isBottomPanelOpen);
      }
      if (savedSession.panelHeight) {
        setPanelHeight(savedSession.panelHeight);
      }
      if (typeof savedSession.isBottomPanelMaximized === 'boolean') {
        setIsBottomPanelMaximized(savedSession.isBottomPanelMaximized);
      }
      if (typeof savedSession.isSecondaryMaximized === 'boolean') {
        setIsSecondaryMaximized(savedSession.isSecondaryMaximized);
      }
      if (typeof savedSession.isActivityBarVisible === 'boolean') {
        setIsActivityBarVisible(savedSession.isActivityBarVisible);
      }

      // 2. Restore open tabs independently of panel dimensions
      const restoredTabs: EditorTab[] = [];
      if (Array.isArray(savedSession.openTabs) && savedSession.openTabs.length > 0) {
        for (const savedTab of savedSession.openTabs) {
          if (savedTab.id === 'search-import') {
            restoredTabs.push({ id: 'search-import', title: 'Search & Import' });
            continue;
          }

          if (savedTab.id === 'data-grid') {
            restoredTabs.push({ id: 'data-grid', title: savedTab.title || 'Data Grid' });
            continue;
          }

          if (savedTab.id === 'settings') {
            restoredTabs.push({ id: 'settings', title: 'Settings' });
            continue;
          }

          const matchingFile = files.find(
            (f) => f.path === savedTab.path || f.name === savedTab.title || f.path === savedTab.id
          );

          if (matchingFile && matchingFile.handle && matchingFile.handle.kind === 'file') {
            const fileHandle = matchingFile.handle as FileSystemFileHandle;
            let content = '';
            if (!matchingFile.name.toLowerCase().endsWith('.pdf')) {
              try {
                content = await readTextFileHandle(fileHandle);
              } catch (readErr) {
                console.warn('Could not read restored file content:', readErr);
              }
            }
            restoredTabs.push({
              id: savedTab.id,
              title: savedTab.title,
              path: matchingFile.path || matchingFile.name,
              handle: fileHandle,
              content,
            });
          }
        }
      }

      const onlySearchImport = restoredTabs.length === 1 && restoredTabs[0].id === 'search-import';
      const firstPdf = findFirstWorkspacePdf(files);

      if ((restoredTabs.length === 0 || (onlySearchImport && isFreshOpen)) && firstPdf) {
        openDefaultWorkspaceContent(files);
      } else if (restoredTabs.length > 0) {
        setOpenTabs(restoredTabs);
        const hasActive = restoredTabs.some((t) => t.id === savedSession.activeTabId);
        setActiveTabId(hasActive ? savedSession.activeTabId : restoredTabs[0].id);
      } else {
        openDefaultWorkspaceContent(files);
      }
    } else {
      openDefaultWorkspaceContent(files);
    }

    isRestoredRef.current = true;
  };

  // Auto-restore previous workspace from Dexie on mount if permission exists
  useEffect(() => {
    const restoreLastWorkspace = async () => {
      try {
        const lastId = localStorage.getItem('litsift2_active_workspace_id');
        if (!lastId) return;

        const record = await db.workspaces.get(lastId);
        if (record && record.handle) {
          const hasPerm = await verifyHandlePermission(record.handle, false, false);
          if (hasPerm) {
            const scannedItems = await scanWorkspaceFiles(record.handle);
            const files: WorkspaceFile[] = scannedItems.map((item) => ({
              name: item.name,
              isDir: item.kind === 'directory',
              path: item.relativePath,
              size: item.size,
              extension: item.extension,
              handle: item.handle,
            }));

            setWorkspaceFolder({
              id: record.id,
              name: record.name,
              path: record.folderName,
              handle: record.handle,
              files,
            });

            await syncWorkspacePdfRegistry(record.handle, files);
            await applyWorkspaceSession(record.id, files);
          }
        }
      } catch (e) {
        console.warn('Could not auto-restore last workspace:', e);
      }
    };

    restoreLastWorkspace();
  }, []);

  // Global Event Listener for Opening Settings Tab
  useEffect(() => {
    const handleOpenSettingsEvent = () => handleOpenSettings();
    window.addEventListener('litsift_open_settings', handleOpenSettingsEvent);
    return () => {
      window.removeEventListener('litsift_open_settings', handleOpenSettingsEvent);
    };
  }, []);

  // Global Event Listener for Workbench Navigation (via Agent ui_navigate or internal shortcuts)
  useEffect(() => {
    const handleWorkbenchNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<{ target: string }>;
      const target = customEvent.detail?.target;
      if (!target) return;

      switch (target) {
        case 'bottom_data_grid':
          setIsBottomPanelOpen(true);
          setBottomPanelTab('grid');
          window.dispatchEvent(
            new CustomEvent('litsift-bottom-panel-tab', { detail: { tab: 'grid' } })
          );
          break;
        case 'bottom_output':
          setIsBottomPanelOpen(true);
          setBottomPanelTab('output');
          window.dispatchEvent(
            new CustomEvent('litsift-bottom-panel-tab', { detail: { tab: 'output' } })
          );
          break;
        case 'full_data_grid':
          handleSelectActivityItem('data-grid');
          break;
        case 'search_sidebar':
          handleSelectActivityItem('paper-search');
          break;
        case 'papers_sidebar':
          handleSelectActivityItem('explorer');
          break;
        case 'close_bottom_panel':
          setIsBottomPanelOpen(false);
          break;
      }
    };

    window.addEventListener('litsift-workbench-navigate', handleWorkbenchNavigate);
    return () => {
      window.removeEventListener('litsift-workbench-navigate', handleWorkbenchNavigate);
    };
  }, [openTabs, activeActivityItem, isPrimarySidebarOpen]);

  // Folder Actions: Native File System Access API
  const handleOpenFolderClick = async () => {
    try {
      if (isFileSystemAccessSupported()) {
        const dirHandle = await pickWorkspaceDirectory();
        if (!dirHandle) return; // User cancelled

        const manifest = await readOrCreateWorkspaceManifest(dirHandle);
        const scannedItems = await scanWorkspaceFiles(dirHandle);

        const files: WorkspaceFile[] = scannedItems.map((item) => ({
          name: item.name,
          isDir: item.kind === 'directory',
          path: item.relativePath,
          size: item.size,
          extension: item.extension,
          handle: item.handle,
        }));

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

        localStorage.setItem('litsift2_active_workspace_id', manifest.id);

        setWorkspaceFolder(newFolder);
        await syncWorkspacePdfRegistry(dirHandle, files);
        await applyWorkspaceSession(manifest.id, files, true);
      } else {
        // Fallback for non-supporting browsers
        setFolderModalState({ isOpen: true, mode: 'open' });
      }
    } catch (err: unknown) {
      console.error('Error opening workspace:', err);
      setFolderModalState({ isOpen: true, mode: 'open' });
    }
  };

  const handleRefreshFolder = async () => {
    if (!workspaceFolder?.handle) return;
    try {
      const scannedItems = await scanWorkspaceFiles(workspaceFolder.handle);
      const files: WorkspaceFile[] = scannedItems.map((item) => ({
        name: item.name,
        isDir: item.kind === 'directory',
        path: item.relativePath,
        size: item.size,
        extension: item.extension,
        handle: item.handle,
      }));

      setWorkspaceFolder((prev) => (prev ? { ...prev, files } : null));
      await syncWorkspacePdfRegistry(workspaceFolder.handle, files);
    } catch (err) {
      console.warn('Failed to refresh folder:', err);
    }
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

    // Update on disk if handle exists
    if (workspaceFolder.handle) {
      try {
        await saveWorkspaceManifest(workspaceFolder.handle, {
          version: 1,
          id: workspaceFolder.id || `ws-${Date.now()}`,
          name: trimmed,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
      } catch (err) {
        console.warn('Could not update manifest on disk:', err);
      }
    }
  };

  const handleRenameFile = async (file: WorkspaceFile, newName: string) => {
    if (!workspaceFolder?.handle) return;
    const res = await renamePaperWithCascade(workspaceFolder.handle, file.name, newName);
    if (res.success) {
      const oldBase = getPaperFileBase(file.path || file.name);
      const newBase = getPaperFileBase(res.newPdfName);

      // Update tabs matching oldBase
      setOpenTabs((prev) =>
        prev.map((tab) => {
          if (getPaperFileBase(tab.path || tab.title) === oldBase) {
            const isPdf = tab.title.toLowerCase().endsWith('.pdf');
            const updatedTitle = isPdf ? `${newBase}.pdf` : `${newBase}.md`;
            const updatedPath = isPdf ? `${newBase}.pdf` : `markdown/${newBase}.md`;
            return {
              ...tab,
              id: updatedPath,
              title: updatedTitle,
              path: updatedPath,
            };
          }
          return tab;
        })
      );

      // Update activeTabId if needed
      setActiveTabId((prev) => {
        if (getPaperFileBase(prev) === oldBase) {
          const isPdf = prev.toLowerCase().endsWith('.pdf');
          return isPdf ? `${newBase}.pdf` : `markdown/${newBase}.md`;
        }
        return prev;
      });

      await handleRefreshFolder();
    }
  };

  const handleOpenFile = async (file: WorkspaceFile) => {
    if (file.isDir || !file.handle) return;

    if (file.handle.kind === 'file') {
      const fileHandle = file.handle as FileSystemFileHandle;
      try {
        const isPdf = file.name.toLowerCase().endsWith('.pdf');
        const isMd = file.name.toLowerCase().endsWith('.md');
        const isPaperDoc = isPdf || isMd;

        if (isPaperDoc) {
          const targetBase = getPaperFileBase(file.path || file.name);
          const targetFormat: ReaderViewFormat = isPdf ? 'pdf' : 'reading';

          const existingTabIndex = openTabs.findIndex((t) => {
            if (t.id === 'welcome' || t.id === 'search-import' || t.id === 'settings') return false;
            const tIsPaper =
              t.title.toLowerCase().endsWith('.md') ||
              t.title.toLowerCase().endsWith('.pdf') ||
              (t.path && (t.path.toLowerCase().endsWith('.md') || t.path.toLowerCase().endsWith('.pdf')));
            if (!tIsPaper) return false;
            return getPaperFileBase(t.path || t.title) === targetBase;
          });

          if (existingTabIndex !== -1) {
            const existingTab = openTabs[existingTabIndex];
            let contentToUse = existingTab.content;
            if (isMd && !contentToUse) {
              try {
                contentToUse = await readTextFileHandle(fileHandle);
              } catch (readErr) {
                console.warn('Could not read markdown content for existing tab:', readErr);
              }
            }

            setOpenTabs((prev) => {
              const updated = [...prev];
              updated[existingTabIndex] = {
                ...existingTab,
                handle: fileHandle || existingTab.handle,
                content: contentToUse || existingTab.content,
              };
              return updated;
            });

            setActiveTabId(existingTab.id);

            window.dispatchEvent(
              new CustomEvent('litsift-set-paper-format', {
                detail: { tabId: existingTab.id, fileBase: targetBase, format: targetFormat },
              })
            );
            return;
          }
        }

        let content = '';
        if (!file.name.toLowerCase().endsWith('.pdf')) {
          content = await readTextFileHandle(fileHandle);
        }
        const tabId = file.path || file.name;
        if (!openTabs.find((t) => t.id === tabId)) {
          setOpenTabs((prev) => [
            ...prev.filter((t) => t.id !== 'welcome'),
            {
              id: tabId,
              title: file.name,
              content,
              path: file.path || file.name,
              handle: fileHandle,
            },
          ]);
        }
        setActiveTabId(tabId);

        if (isPaperDoc) {
          const targetBase = getPaperFileBase(file.path || file.name);
          const targetFormat: ReaderViewFormat = isPdf ? 'pdf' : 'reading';
          window.dispatchEvent(
            new CustomEvent('litsift-set-paper-format', {
              detail: { tabId, fileBase: targetBase, format: targetFormat },
            })
          );
        }
      } catch (e) {
        console.error('Error opening file:', e);
      }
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
    openDefaultWorkspaceContent([]);
  };

  const handleCloseFolder = () => {
    setWorkspaceFolder(null);
    localStorage.removeItem('litsift2_active_workspace_id');
    setOpenTabs([{ id: 'welcome', title: 'Welcome' }]);
    setActiveTabId('welcome');
  };

  const handleNewFile = () => {
    const newId = `untitled-${Date.now()}`;
    const newTab: EditorTab = { id: newId, title: 'Untitled-1' };
    setOpenTabs((prev) => [...prev.filter((t) => t.id !== 'welcome'), newTab]);
    setActiveTabId(newId);
  };

  // Mouse drag resize event listeners
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingPrimary.current) {
        const newWidth = Math.max(160, Math.min(600, e.clientX - 48));
        setPrimaryWidth(newWidth);
      }
      if (isDraggingSecondary.current) {
        const leftTileWidth = isActivityBarVisible ? (isPrimarySidebarOpen ? 48 + primaryWidth : 48) : 0;
        const maxAllowed = Math.max(260, window.innerWidth - leftTileWidth - 30);
        const newWidth = Math.max(220, Math.min(maxAllowed, window.innerWidth - e.clientX));
        setSecondaryWidth(newWidth);
      }
      if (isDraggingPanel.current) {
        const newHeight = Math.max(80, Math.min(window.innerHeight - 150, window.innerHeight - e.clientY - 22));
        setPanelHeight(newHeight);
      }
    };

    const handleMouseUp = () => {
      isDraggingPrimary.current = false;
      isDraggingSecondary.current = false;
      isDraggingPanel.current = false;
      document.body.classList.remove('cursor-col-resize', 'cursor-row-resize');
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  // Keyboard Shortcuts (standard VS Code keybindings)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+B / Cmd+B -> Toggle Primary Sidebar
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !e.altKey) {
        e.preventDefault();
        handleTogglePrimarySidebar();
      }
      // Ctrl+J / Cmd+J -> Toggle Bottom Panel
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setIsBottomPanelOpen((prev) => !prev);
      }
      // Ctrl+Alt+B -> Toggle Secondary Sidebar
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsSecondarySidebarOpen((prev) => !prev);
      }
      // Ctrl+Alt+M -> Toggle Maximize Secondary Sidebar
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setIsSecondaryMaximized((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPrimarySidebarOpen, isActivityBarVisible]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1f1f1f] overflow-hidden select-none font-sans">
      {/* 1. TITLE BAR */}
      <TitleBar
        folderName={workspaceFolder?.name}
        isPrimarySidebarOpen={isPrimarySidebarOpen || isActivityBarVisible}
        isBottomPanelOpen={isBottomPanelOpen}
        isSecondarySidebarOpen={isSecondarySidebarOpen}
        onTogglePrimarySidebar={handleTogglePrimarySidebar}
        onToggleBottomPanel={() => setIsBottomPanelOpen(!isBottomPanelOpen)}
        onToggleSecondarySidebar={() => setIsSecondarySidebarOpen(!isSecondarySidebarOpen)}
      />

      {/* WORKBENCH BODY: Recessed backdrop with Modern UI 3-Tile Floating Layout */}
      {!isBottomPanelMaximized && (
        <div className={`flex-1 flex overflow-hidden p-1 ${isBottomPanelOpen ? 'pb-0' : ''} relative bg-[#1f1f1f] min-h-0`}>
        {/* TILE 1: UNIFIED LEFT TILE (ACTIVITY BAR + PRIMARY SIDE BAR) */}
        {isActivityBarVisible && (
          <div 
            style={{ width: isPrimarySidebarOpen ? `${48 + primaryWidth}px` : '48px' }}
            className="h-full flex-shrink-0 rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-row relative transition-[width] duration-150 ease-out"
          >
            <ActivityBar
              activeItem={activeActivityItem}
              onSelectItem={handleSelectActivityItem}
              onOpenSettings={handleOpenSettings}
            />
            {isPrimarySidebarOpen && (
              <div className="flex-1 h-full min-w-0 flex flex-col relative overflow-hidden">
                <PrimarySideBar
                  activeView={activeActivityItem}
                  width={primaryWidth}
                  workspaceFolder={workspaceFolder}
                  onOpenFolderClick={handleOpenFolderClick}
                  onNewFolderClick={handleNewFolderClick}
                  onCloseFolder={handleCloseFolder}
                  onOpenTab={handleOpenTab}
                  onRenameWorkspace={handleRenameWorkspace}
                  onRefreshFolder={handleRefreshFolder}
                  onOpenFile={handleOpenFile}
                  onRenameFile={handleRenameFile}
                  onResizeStart={(e) => {
                    e.preventDefault();
                    isDraggingPrimary.current = true;
                    document.body.classList.add('cursor-col-resize');
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* LEFT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
        {isActivityBarVisible && isPrimarySidebarOpen && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              isDraggingPrimary.current = true;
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
        {!isSecondaryMaximized && (
          <div className="flex-1 flex flex-col h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden relative min-w-0">
            {/* EDITOR AREA (WITH WELCOME LANDING PAGE) */}
            <div className="flex-1 overflow-hidden min-h-0">
              <EditorArea
                openTabs={openTabs}
                activeTabId={activeTabId}
                onSelectTab={(id) => setActiveTabId(id)}
                onCloseTab={handleCloseTab}
                onOpenFolder={handleOpenFolderClick}
                onNewFolder={handleNewFolderClick}
                onNewFile={handleNewFile}
                workspaceDirHandle={workspaceFolder?.handle}
                onRefreshFolder={handleRefreshFolder}
                onOpenSettings={handleOpenSettings}
                onActivePaperChange={setActivePaperContext}
              />
            </div>
          </div>
        )}

        {/* RIGHT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
        {!isSecondaryMaximized && isSecondarySidebarOpen && (
          <div
            onMouseDown={(e) => {
              e.preventDefault();
              isDraggingSecondary.current = true;
              document.body.classList.add('cursor-col-resize');
            }}
            onDoubleClick={() => {
              const leftTileWidth = isActivityBarVisible ? (isPrimarySidebarOpen ? 48 + primaryWidth : 48) : 0;
              const halfWidth = Math.round((window.innerWidth - leftTileWidth) * 0.5);
              setSecondaryWidth((prev) => (prev > 380 ? 320 : Math.max(480, halfWidth)));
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
        {isSecondarySidebarOpen && (
          <div 
            style={isSecondaryMaximized ? undefined : { width: `${secondaryWidth}px` }}
            className={`h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-col relative transition-all duration-150 ease-out ${
              isSecondaryMaximized ? 'flex-1 min-w-0' : 'flex-shrink-0'
            }`}
          >
            <SecondarySideBar
              width={secondaryWidth}
              isMaximized={isSecondaryMaximized}
              onToggleMaximize={() => setIsSecondaryMaximized(!isSecondaryMaximized)}
              onClose={() => setIsSecondarySidebarOpen(false)}
              workspaceDirHandle={workspaceFolder?.handle}
              activePaperContext={activePaperContext}
              onRefreshFolder={handleRefreshFolder}
              onResizeStart={(e) => {
                e.preventDefault();
                isDraggingSecondary.current = true;
                document.body.classList.add('cursor-col-resize');
              }}
            />
          </div>
        )}
      </div>
      )}

      {/* HORIZONTAL RESIZER SASH (WITH 3 HORIZONTAL DOTS CENTERED) */}
      {isBottomPanelOpen && !isBottomPanelMaximized && (
        <div
          onMouseDown={(e) => {
            e.preventDefault();
            isDraggingPanel.current = true;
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

      {/* FULL-WIDTH DOCKED BOTTOM PANEL */}
      {isBottomPanelOpen && (
        <BottomPanel
          height={panelHeight}
          isMaximized={isBottomPanelMaximized}
          onToggleMaximize={() => setIsBottomPanelMaximized(!isBottomPanelMaximized)}
          onClose={() => setIsBottomPanelOpen(false)}
          activePaperContext={activePaperContext}
          workspaceDirHandle={workspaceFolder?.handle}
          onOpenFullGrid={() => handleSelectActivityItem('data-grid')}
          activeTab={bottomPanelTab}
          onTabChange={setBottomPanelTab}
          onResizeStart={(e) => {
            e.preventDefault();
            isDraggingPanel.current = true;
            document.body.classList.add('cursor-row-resize');
          }}
        />
      )}

      {/* 7. STATUS BAR */}
      <StatusBar />

      {/* OPEN / CREATE FOLDER MODAL DIALOG */}
      <FolderModal
        isOpen={folderModalState.isOpen}
        mode={folderModalState.mode}
        onClose={() => setFolderModalState((prev) => ({ ...prev, isOpen: false }))}
        onSubmit={handleFolderSubmit}
      />
    </div>
  );
};

export default App;
