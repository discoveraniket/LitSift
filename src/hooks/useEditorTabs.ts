import type React from 'react';
import { useState, useEffect, useRef, useCallback } from 'react';
import type {
  EditorTab,
  WorkspaceFolder,
  WorkspaceFile,
} from '../types/layout';
import {
  normalizeWorkspacePath,
  readTextFileHandle,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../services/fileSystemService';
import {
  saveWorkspaceSession,
  loadWorkspaceSession,
  loadShowWelcomeOnStartup,
} from '../utils/sessionManager';
import { savePortableSection } from '../services/workspaceStateService';
import {
  getPaperFileBase,
  type ReaderViewFormat,
} from '../utils/paperReaderUtils';
import { reconcileGridWithCsv } from '../services/workspaceStateService';
import {
  loadActiveGridState,
  saveActiveGridState,
} from '../services/gridStateService';
import { subscribeWorkbenchCommands } from '../services/workbenchCommandService';
import type { ActivePaperContext } from '../types/layout';
import type { useWorkbenchLayout } from './useWorkbenchLayout';
import { setActiveTabSnapshot } from '../agent/tools/uiTools';
import {
  findFirstWorkspacePdf,
  findExistingPaperTab,
  restoreTabsFromSession,
} from '../utils/editorTabUtils';
import {
  PROVENANCE_NAVIGATE_EVENT,
  type ProvenanceNavigateEventDetail,
  provenanceService,
} from '../services/provenanceService';

export interface UseEditorTabsOptions {
  workspaceFolder: WorkspaceFolder | null;
  layout: ReturnType<typeof useWorkbenchLayout>;
}

export function useEditorTabs({
  workspaceFolder,
  layout,
}: UseEditorTabsOptions) {
  const [openTabs, setOpenTabs] = useState<EditorTab[]>(() =>
    loadShowWelcomeOnStartup() ? [{ id: 'welcome', title: 'Welcome' }] : [],
  );
  const [activeTabId, setActiveTabId] = useState<string>(() =>
    loadShowWelcomeOnStartup() ? 'welcome' : '',
  );
  const [activePaperContext, setActivePaperContext] =
    useState<ActivePaperContext | null>(null);
  const isRestoredRef = useRef(false);

  // Helper to open default content when no prior user tabs are open
  const openDefaultWorkspaceContent = (files: WorkspaceFile[]) => {
    setOpenTabs((prev) => prev.filter((t) => t.id !== 'welcome'));

    if (activeTabId && activeTabId !== 'welcome') {
      return;
    }

    const firstPdf = findFirstWorkspacePdf(files);
    if (firstPdf?.handle && firstPdf.handle.kind === 'file') {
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
      layout.setIsPrimarySidebarOpen(true);
      layout.setActiveActivityItem('explorer');

      setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('litsift-set-paper-format', {
            detail: {
              tabId,
              fileBase: targetBase,
              format: 'pdf' as ReaderViewFormat,
            },
          }),
        );
      }, 50);
    } else {
      setActiveTabId((current) => {
        if (!current || current === 'welcome') {
          layout.setIsPrimarySidebarOpen(true);
          layout.setActiveActivityItem('explorer');
          setOpenTabs([]);
          return '';
        }
        return current;
      });
    }
  };

  // Open Tab Handler
  const handleOpenTab = (tabId: string, title: string) => {
    const isPdf =
      title.toLowerCase().endsWith('.pdf') ||
      tabId.toLowerCase().endsWith('.pdf');
    const isMd =
      title.toLowerCase().endsWith('.md') ||
      tabId.toLowerCase().endsWith('.md');

    if (isPdf || isMd) {
      const targetBase = getPaperFileBase(tabId || title);
      const existingTab = findExistingPaperTab(openTabs, tabId || title);

      if (existingTab) {
        setActiveTabId(existingTab.id);
        const targetFormat: ReaderViewFormat = isPdf ? 'pdf' : 'reading';
        window.dispatchEvent(
          new CustomEvent('litsift-set-paper-format', {
            detail: {
              tabId: existingTab.id,
              fileBase: targetBase,
              format: targetFormat,
            },
          }),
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
  const handleOpenSettings = useCallback(() => {
    if (!openTabs.find((t) => t.id === 'settings')) {
      setOpenTabs((prev) => [...prev, { id: 'settings', title: 'Settings' }]);
    }
    setActiveTabId('settings');
    layout.setMaximizedPane((prev) =>
      prev === 'secondarySideBar' ? null : prev,
    );
  }, [layout.setMaximizedPane, openTabs]);

  // Close Tab Handler
  const handleCloseTab = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setOpenTabs((prev) => {
      const remaining = prev.filter((t) => t.id !== id);
      if (remaining.length === 0) {
        setActiveTabId('');
        return [];
      }
      setActiveTabId((currentActive) => {
        return currentActive === id
          ? remaining[remaining.length - 1].id
          : currentActive;
      });
      return remaining;
    });
  };

  // Close all open tabs associated with a paper identity
  const closeTabsForPaper = (fileBase: string) => {
    setOpenTabs((prev) => {
      const remaining = prev.filter((t) => {
        if (
          t.id === 'welcome' ||
          t.id === 'search-import' ||
          t.id === 'settings' ||
          t.id === 'data-grid'
        ) {
          return true;
        }
        return getPaperFileBase(t.path || t.title) !== fileBase;
      });

      if (remaining.length === 0) {
        setActiveTabId('');
        return [];
      }

      setActiveTabId((currentActive) => {
        const stillOpen = remaining.some((t) => t.id === currentActive);
        return stillOpen ? currentActive : remaining[remaining.length - 1].id;
      });

      return remaining;
    });
  };

  // New File Handler
  const handleNewFile = () => {
    const newId = `untitled-${Date.now()}`;
    setOpenTabs((prev) => [
      ...prev.filter((t) => t.id !== 'welcome'),
      { id: newId, title: 'Untitled-1' },
    ]);
    setActiveTabId(newId);
  };

  // Open File from Workspace
  const handleOpenFile = async (
    file: WorkspaceFile,
    options?: { asText?: boolean },
  ) => {
    if (file.isDir || !file.handle || file.handle.kind !== 'file') return;
    const fileHandle = file.handle as FileSystemFileHandle;

    try {
      const isPdf = file.name.toLowerCase().endsWith('.pdf');
      const isMd = file.name.toLowerCase().endsWith('.md');
      const isTabular = /\.(csv|tsv|tab)$/i.test(file.name);
      const isPaperDoc = isPdf || isMd;

      // 1. Tabular files (.csv, .tsv, .tab) open into Data Grid by default (unless requested as text)
      if (isTabular && !options?.asText) {
        try {
          const rawText = await readTextFileHandle(fileHandle);
          const current = loadActiveGridState();
          const reconciled = reconcileGridWithCsv(current, rawText, file.name);
          saveActiveGridState(
            { ...reconciled, filePath: file.path || file.name },
            { description: `Load ${file.name}` },
          );
          handleOpenTab('data-grid', 'Data Grid');
          return;
        } catch (tabErr) {
          console.warn(
            'Failed to parse tabular file for Data Grid, falling back to text editor:',
            tabErr,
          );
        }
      }

      if (isPaperDoc) {
        const targetBase = getPaperFileBase(file.path || file.name);
        const targetFormat: ReaderViewFormat = isPdf ? 'pdf' : 'reading';
        const existingTab = findExistingPaperTab(
          openTabs,
          file.path || file.name,
        );

        if (existingTab) {
          let contentToUse = existingTab.content;
          if (isMd && !contentToUse) {
            try {
              contentToUse = await readTextFileHandle(fileHandle);
            } catch (readErr) {
              console.warn('Could not read markdown content:', readErr);
            }
          }

          setOpenTabs((prev) =>
            prev.map((t) =>
              t.id === existingTab.id
                ? {
                    ...t,
                    handle: fileHandle,
                    content: contentToUse || t.content,
                  }
                : t,
            ),
          );
          setActiveTabId(existingTab.id);

          window.dispatchEvent(
            new CustomEvent('litsift-set-paper-format', {
              detail: {
                tabId: existingTab.id,
                fileBase: targetBase,
                format: targetFormat,
              },
            }),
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
          }),
        );
      }
    } catch (e) {
      console.error('Error opening file:', e);
    }
  };

  // Open a newly created file (e.g., forked paper) without running findExistingPaperTab dedup
  // since the _edit_<n> pattern guarantees a unique base name.
  const handleOpenCreatedFile = useCallback(
    (result: {
      path: string;
      name: string;
      content: string;
      handle: FileSystemFileHandle;
    }) => {
      const tabId = result.path;
      setOpenTabs((prev) => {
        const filtered = prev.filter((t) => t.id !== 'welcome');
        const exists = filtered.some((t) => t.id === tabId);
        if (exists) {
          return filtered.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  title: result.name,
                  content: result.content,
                  path: result.path,
                  handle: result.handle,
                  isDeletedOnDisk: false,
                }
              : t,
          );
        }
        return [
          ...filtered,
          {
            id: tabId,
            title: result.name,
            content: result.content,
            path: result.path,
            handle: result.handle,
          },
        ];
      });
      setActiveTabId(tabId);
    },
    [],
  );

  // Cascade Rename Sync
  const handleRenameFileCascade = (
    oldIdentifier: string,
    newPdfName: string,
  ) => {
    const oldBase = getPaperFileBase(oldIdentifier);
    const newBase = getPaperFileBase(newPdfName);

    setOpenTabs((prev) =>
      prev.map((tab) => {
        if (getPaperFileBase(tab.path || tab.title) === oldBase) {
          const isPdf = tab.title.toLowerCase().endsWith('.pdf');
          const updatedTitle = isPdf ? `${newBase}.pdf` : `${newBase}.md`;
          const updatedPath = isPdf
            ? `${newBase}.pdf`
            : `markdown/${newBase}.md`;
          return {
            ...tab,
            id: updatedPath,
            title: updatedTitle,
            path: updatedPath,
          };
        }
        return tab;
      }),
    );

    setActiveTabId((prev) => {
      if (getPaperFileBase(prev) === oldBase) {
        const isPdf = prev.toLowerCase().endsWith('.pdf');
        return isPdf ? `${newBase}.pdf` : `markdown/${newBase}.md`;
      }
      return prev;
    });
  };

  const prepareForWorkspaceSwitch = useCallback(() => {
    isRestoredRef.current = false;
    setActivePaperContext(null);
  }, []);

  // Restores saved tabs and layout for a workspace from localStorage
  const applyWorkspaceSession = async (
    workspaceId: string,
    files: WorkspaceFile[],
    isFreshOpen = false,
  ) => {
    const savedSession = loadWorkspaceSession(workspaceId);
    if (savedSession) {
      if (savedSession.activeActivityItem)
        layout.setActiveActivityItem(savedSession.activeActivityItem);
      if (typeof savedSession.isPrimarySidebarOpen === 'boolean')
        layout.setIsPrimarySidebarOpen(savedSession.isPrimarySidebarOpen);
      if (savedSession.primaryWidth)
        layout.setPrimaryWidth(savedSession.primaryWidth);
      if (typeof savedSession.isSecondarySidebarOpen === 'boolean')
        layout.setIsSecondarySidebarOpen(savedSession.isSecondarySidebarOpen);
      if (savedSession.secondaryWidth)
        layout.setSecondaryWidth(savedSession.secondaryWidth);
      if (typeof savedSession.isBottomPanelOpen === 'boolean')
        layout.setIsBottomPanelOpen(savedSession.isBottomPanelOpen);
      if (savedSession.panelHeight)
        layout.setPanelHeight(savedSession.panelHeight);
      if (savedSession.maximizedPane !== undefined)
        layout.setMaximizedPane(savedSession.maximizedPane);
      if (typeof savedSession.isActivityBarVisible === 'boolean')
        layout.setIsActivityBarVisible(savedSession.isActivityBarVisible);

      const restoredTabs = await restoreTabsFromSession(
        savedSession.openTabs || [],
        files,
      );
      const onlySearchImport =
        restoredTabs.length === 1 && restoredTabs[0].id === 'search-import';
      const firstPdf = findFirstWorkspacePdf(files);

      if (
        (restoredTabs.length === 0 || (onlySearchImport && isFreshOpen)) &&
        firstPdf
      ) {
        openDefaultWorkspaceContent(files);
      } else if (restoredTabs.length > 0) {
        setOpenTabs(restoredTabs);
        const hasActive = restoredTabs.some(
          (t) => t.id === savedSession.activeTabId,
        );
        setActiveTabId(
          hasActive ? savedSession.activeTabId : restoredTabs[0].id,
        );
      } else {
        openDefaultWorkspaceContent(files);
      }
    } else {
      openDefaultWorkspaceContent(files);
    }

    isRestoredRef.current = true;
  };

  // Debounced auto-save workspace session
  useEffect(() => {
    const workspaceId = workspaceFolder?.id;
    if (!workspaceId || !isRestoredRef.current) return;

    const timer = setTimeout(() => {
      const tabsToSave = openTabs
        .filter((t) => t.id !== 'welcome')
        .map((t) => ({ id: t.id, title: t.title, path: t.path }));

      const session = {
        workspaceId,
        openTabs: tabsToSave,
        activeTabId,
        activeActivityItem: layout.activeActivityItem,
        isPrimarySidebarOpen: layout.isPrimarySidebarOpen,
        primaryWidth: layout.primaryWidth,
        isSecondarySidebarOpen: layout.isSecondarySidebarOpen,
        secondaryWidth: layout.secondaryWidth,
        isBottomPanelOpen: layout.isBottomPanelOpen,
        panelHeight: layout.panelHeight,
        maximizedPane: layout.maximizedPane,
        isActivityBarVisible: layout.isActivityBarVisible,
        updatedAt: Date.now(),
      };
      saveWorkspaceSession(session);
      void savePortableSection('workspaceSession', session).catch(
        (e: unknown) => console.warn('Failed to persist workspace session:', e),
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [
    workspaceFolder?.id,
    openTabs,
    activeTabId,
    layout.activeActivityItem,
    layout.isPrimarySidebarOpen,
    layout.primaryWidth,
    layout.isSecondarySidebarOpen,
    layout.secondaryWidth,
    layout.isBottomPanelOpen,
    layout.panelHeight,
    layout.maximizedPane,
    layout.isActivityBarVisible,
  ]);

  // Global typed workbench command listener for opening Settings tab
  useEffect(() => {
    return subscribeWorkbenchCommands((command) => {
      if (command.type === 'open_settings') {
        handleOpenSettings();
      }
    });
  }, [handleOpenSettings]);

  // Global Event Listener for Provenance Navigation Tab Activation
  useEffect(() => {
    const handleProvenanceNavigate = (e: Event) => {
      const customEvent = e as CustomEvent<ProvenanceNavigateEventDetail>;
      const anchor = customEvent.detail?.anchor;
      if (!anchor) return;

      const targetTab = openTabs.find((t) => {
        const base = getPaperFileBase(t.path || t.title);
        if (
          anchor.fileBase &&
          base.toLowerCase() === anchor.fileBase.toLowerCase()
        )
          return true;
        if (
          anchor.doi &&
          (t.id.toLowerCase().includes(anchor.doi.toLowerCase()) ||
            t.title.toLowerCase().includes(anchor.doi.toLowerCase()))
        ) {
          return true;
        }
        return false;
      });

      // If paper tab is not currently open, auto-open from workspace files
      if (!targetTab && workspaceFolder?.files && anchor.fileBase) {
        const cleanBase = anchor.fileBase.toLowerCase();
        const matchedFile = workspaceFolder.files.find((f) => {
          const fBase = getPaperFileBase(f.path || f.name).toLowerCase();
          return fBase === cleanBase;
        });

        if (matchedFile?.handle && matchedFile.handle.kind === 'file') {
          const tabId = matchedFile.path || matchedFile.name;
          const targetBase = getPaperFileBase(tabId);
          const newTab: EditorTab = {
            id: tabId,
            title: matchedFile.name,
            path: tabId,
            handle: matchedFile.handle as FileSystemFileHandle,
            content: '',
          };
          setOpenTabs((prev) => [...prev, newTab]);
          setActiveTabId(tabId);
          const targetFormat =
            customEvent.detail?.targetFormat === 'pdf' ||
            (anchor.pageNumber && !customEvent.detail?.targetFormat)
              ? 'pdf'
              : 'reading';

          setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent('litsift-set-paper-format', {
                detail: { tabId, fileBase: targetBase, format: targetFormat },
              }),
            );
            provenanceService.dispatchNavigateToProvenance(
              anchor,
              customEvent.detail?.targetFormat,
            );
          }, 150);
          return;
        }
      }

      if (targetTab) {
        setActiveTabId(targetTab.id);
        const targetBase = getPaperFileBase(targetTab.path || targetTab.title);
        if (
          customEvent.detail?.targetFormat === 'pdf' ||
          (anchor.pageNumber && !customEvent.detail?.targetFormat)
        ) {
          window.dispatchEvent(
            new CustomEvent('litsift-set-paper-format', {
              detail: {
                tabId: targetTab.id,
                fileBase: targetBase,
                format: 'pdf',
              },
            }),
          );
        } else if (customEvent.detail?.targetFormat === 'markdown') {
          window.dispatchEvent(
            new CustomEvent('litsift-set-paper-format', {
              detail: {
                tabId: targetTab.id,
                fileBase: targetBase,
                format: 'reading',
              },
            }),
          );
        }
      }
    };

    window.addEventListener(
      PROVENANCE_NAVIGATE_EVENT,
      handleProvenanceNavigate,
    );
    return () => {
      window.removeEventListener(
        PROVENANCE_NAVIGATE_EVENT,
        handleProvenanceNavigate,
      );
    };
  }, [openTabs, workspaceFolder]);

  useEffect(() => {
    const getTabType = (tab: EditorTab): string => {
      if (tab.id === 'welcome') return 'welcome';
      if (tab.id === 'settings') return 'settings';
      if (tab.id === 'data-grid' || tab.title.toLowerCase().endsWith('.csv'))
        return 'grid';
      if (tab.title.toLowerCase().endsWith('.pdf')) return 'pdf';
      if (tab.title.toLowerCase().endsWith('.md')) return 'markdown';
      return tab.handle ? 'file' : 'tab';
    };

    const activeTab = openTabs.find((t) => t.id === activeTabId) || openTabs[0];
    if (!activeTab) {
      setActiveTabSnapshot(null);
      return;
    }

    setActiveTabSnapshot({
      id: activeTab.id,
      title: activeTab.title,
      type: getTabType(activeTab),
      filePath: activeTab.path,
      openTabs: openTabs.map((t) => ({
        id: t.id,
        title: t.title,
        type: getTabType(t),
      })),
    });
  }, [openTabs, activeTabId]);

  const setTabDeletedOnDisk = useCallback((tabId: string, deleted: boolean) => {
    setOpenTabs((prev) =>
      prev.map((t) =>
        t.id === tabId && Boolean(t.isDeletedOnDisk) !== deleted
          ? { ...t, isDeletedOnDisk: deleted }
          : t,
      ),
    );
  }, []);

  // Reconcile open file tabs against disk mutations (VS Code model):
  // - In-app permanent delete: close clean tabs immediately; keep dirty tabs marked deleted.
  // - External delete: keep tab open with `(deleted)` badge; never discard unsaved edits.
  // - File restored on disk: clear `(deleted)` badge automatically.
  useEffect(() => {
    const isSpecialTab = (t: EditorTab) =>
      t.id === 'welcome' ||
      t.id === 'search-import' ||
      t.id === 'settings' ||
      t.id === 'data-grid';

    const handleFileChange = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (!detail || detail.action !== 'delete' || !detail.path) return;
      const deletedNorm = normalizeWorkspacePath(detail.path).toLowerCase();
      const isInAppUserDelete = detail.source === 'user';

      setOpenTabs((prev) => {
        const next: EditorTab[] = [];
        let changed = false;

        for (const tab of prev) {
          if (isSpecialTab(tab) || !tab.path) {
            next.push(tab);
            continue;
          }
          const tabNorm = normalizeWorkspacePath(tab.path).toLowerCase();
          const matches =
            tabNorm === deletedNorm ||
            (Boolean(detail.isDir) && tabNorm.startsWith(`${deletedNorm}/`));

          if (!matches) {
            next.push(tab);
            continue;
          }

          changed = true;
          if (isInAppUserDelete && !tab.isDirty) {
            // Close clean tab immediately on explicit in-app permanent delete
            continue;
          }
          next.push({ ...tab, isDeletedOnDisk: true });
        }

        if (!changed) return prev;
        if (next.length === 0) {
          if (workspaceFolder) {
            setActiveTabId('search-import');
            return [{ id: 'search-import', title: 'Search & Import' }];
          }
          setActiveTabId('welcome');
          return [{ id: 'welcome', title: 'Welcome' }];
        }
        setActiveTabId((cur) =>
          next.some((t) => t.id === cur) ? cur : next[next.length - 1].id,
        );
        return next;
      });
    };

    const handlePaperDeleted = (e: Event) => {
      const detail = (
        e as CustomEvent<{ fileBase?: string; permanent?: boolean }>
      ).detail;
      if (!detail?.fileBase) return;
      const targetBase = detail.fileBase;

      setOpenTabs((prev) => {
        const next: EditorTab[] = [];
        let changed = false;

        for (const tab of prev) {
          if (isSpecialTab(tab)) {
            next.push(tab);
            continue;
          }
          const matches =
            getPaperFileBase(tab.path || tab.title) === targetBase;
          if (!matches) {
            next.push(tab);
            continue;
          }
          changed = true;
          if (!tab.isDirty) continue;
          next.push({ ...tab, isDeletedOnDisk: true });
        }

        if (!changed) return prev;
        if (next.length === 0) {
          if (workspaceFolder) {
            setActiveTabId('search-import');
            return [{ id: 'search-import', title: 'Search & Import' }];
          }
          setActiveTabId('welcome');
          return [{ id: 'welcome', title: 'Welcome' }];
        }
        setActiveTabId((cur) =>
          next.some((t) => t.id === cur) ? cur : next[next.length - 1].id,
        );
        return next;
      });
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleFileChange);
    window.addEventListener('litsift-paper-deleted', handlePaperDeleted);
    return () => {
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleFileChange,
      );
      window.removeEventListener('litsift-paper-deleted', handlePaperDeleted);
    };
  }, [workspaceFolder]);

  useEffect(() => {
    if (!workspaceFolder || !isRestoredRef.current) return;
    const presentPaths = new Set(
      workspaceFolder.files
        .filter((f) => !f.isDir)
        .map((f) => normalizeWorkspacePath(f.path || f.name).toLowerCase()),
    );

    setOpenTabs((prev) => {
      let changed = false;
      const next = prev.map((tab) => {
        if (
          tab.id === 'welcome' ||
          tab.id === 'search-import' ||
          tab.id === 'settings' ||
          tab.id === 'data-grid' ||
          !tab.path
        ) {
          return tab;
        }
        const norm = normalizeWorkspacePath(tab.path).toLowerCase();
        const exists = presentPaths.has(norm);
        const shouldBeDeleted = !exists;
        if (Boolean(tab.isDeletedOnDisk) !== shouldBeDeleted) {
          changed = true;
          return { ...tab, isDeletedOnDisk: shouldBeDeleted };
        }
        return tab;
      });
      return changed ? next : prev;
    });
  }, [workspaceFolder]);

  return {
    openTabs,
    setOpenTabs,
    activeTabId,
    setActiveTabId,
    activePaperContext,
    setActivePaperContext,
    handleOpenTab,
    handleCloseTab,
    closeTabsForPaper,
    setTabDeletedOnDisk,
    handleNewFile,
    handleOpenFile,
    handleOpenCreatedFile,
    handleOpenSettings,
    handleRenameFileCascade,
    openDefaultWorkspaceContent,
    applyWorkspaceSession,
    prepareForWorkspaceSwitch,
  };
}
