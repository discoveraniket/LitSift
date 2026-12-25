import type React from 'react';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
import { extractTocFromMarkdown, type TocItem } from '../../utils/tocParser';
import * as pdfjsLib from 'pdfjs-dist';
import { extractOutlineFromPdf } from '../../utils/pdfOutlineParser';
import {
  groupWorkspaceFilesIntoPapers,
  type UnifiedPaperItem,
  getPaperFileBase,
  type ReaderViewFormat,
} from '../../utils/paperReaderUtils';
import {
  ExplorerContextMenu,
  type ContextMenuPosition,
  type WorkspaceClipboard,
} from './ExplorerContextMenu';
import {
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  normalizeWorkspacePath,
  readBlobFileHandle,
  deletePaperWithCascade,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import { removePaperTriageEntries } from '../../services/paperTriageService';
import { removePaperOnlineMetadata } from '../../services/doiMetadataService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import { revealInSystemExplorer } from '../../services/systemExplorerService';
import { getItemTriageKey, usePaperTriage } from '../../hooks/usePaperTriage';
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

  // Inline Table of Contents state
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [tocMap, setTocMap] = useState<Record<string, TocItem[]>>({});
  const [paperActiveFormats, setPaperActiveFormats] = useState<
    Record<string, ReaderViewFormat>
  >({});

  // Context Menu, Clipboard & Inline Creation State
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(
    null,
  );
  const [clipboard, setClipboard] = useState<WorkspaceClipboard | null>(null);
  const [_cutItemKey, setCutItemKey] = useState<string | null>(null);
  const [creatingItem, setCreatingItem] = useState<{
    type: 'file' | 'folder';
    parentDirPath: string;
  } | null>(null);
  const [newItemDraft, setNewItemDraft] = useState<string>('');
  const [paperToDelete, setPaperToDelete] = useState<UnifiedPaperItem | null>(
    null,
  );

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
  }, [triage]);

  // Listen to active section from reader scroll spy
  useEffect(() => {
    const handleActiveSection = (e: Event) => {
      const customEvent = e as CustomEvent<{ sectionId: string }>;
      if (customEvent.detail?.sectionId) {
        setActiveSectionId(customEvent.detail.sectionId);
      }
    };

    window.addEventListener('litsift-active-section', handleActiveSection);
    return () =>
      window.removeEventListener('litsift-active-section', handleActiveSection);
  }, []);

  // Listen to PDF outline broadcasts and active page changes
  useEffect(() => {
    const handlePdfOutline = (e: Event) => {
      const customEvent = e as CustomEvent<{
        fileName: string;
        items: TocItem[];
      }>;
      if (customEvent.detail?.items?.length) {
        const key = customEvent.detail.fileName;
        const fileBase = getPaperFileBase(key);
        setTocMap((prev) => ({
          ...prev,
          [key]: customEvent.detail.items,
          [fileBase]: customEvent.detail.items,
          [`${fileBase}:pdf`]: customEvent.detail.items,
        }));
      }
    };

    const handlePdfPage = (e: Event) => {
      const customEvent = e as CustomEvent<{
        pageNumber: number;
        fileName?: string;
      }>;
      if (customEvent.detail?.pageNumber) {
        const fileKey = expandedFile;
        const items = fileKey
          ? tocMap[`${fileKey}:pdf`] ||
            tocMap[fileKey] ||
            (customEvent.detail.fileName
              ? tocMap[getPaperFileBase(customEvent.detail.fileName)]
              : [])
          : [];
        if (items && items.length > 0) {
          let currentItem = items[0];
          for (const it of items) {
            if (
              it.pageNumber !== undefined &&
              it.pageNumber <= customEvent.detail.pageNumber
            ) {
              currentItem = it;
            } else if (
              it.pageNumber !== undefined &&
              it.pageNumber > customEvent.detail.pageNumber
            ) {
              break;
            }
          }
          if (currentItem) {
            setActiveSectionId(currentItem.id);
          }
        }
      }
    };

    window.addEventListener('litsift-pdf-outline-loaded', handlePdfOutline);
    window.addEventListener('litsift-pdf-page-changed', handlePdfPage);
    return () => {
      window.removeEventListener(
        'litsift-pdf-outline-loaded',
        handlePdfOutline,
      );
      window.removeEventListener('litsift-pdf-page-changed', handlePdfPage);
    };
  }, [expandedFile, tocMap]);

  // Inline rename state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [editingFileKey, setEditingFileKey] = useState<string | null>(null);
  const [fileRenameDraft, setFileRenameDraft] = useState('');

  const loadTocForPaper = useCallback(
    async (item: UnifiedPaperItem, targetFormat?: ReaderViewFormat) => {
      const format =
        targetFormat ||
        paperActiveFormats[item.fileBase] ||
        (item.hasMd ? 'reading' : 'pdf');
      const isPdf = format === 'pdf';
      const formatKey = `${item.fileBase}:${isPdf ? 'pdf' : 'md'}`;

      if (tocMap[formatKey]) return;

      if (isPdf) {
        if (
          item.hasPdf &&
          item.pdfFile?.handle &&
          item.pdfFile.handle.kind === 'file'
        ) {
          try {
            const fh = item.pdfFile.handle as FileSystemFileHandle;
            const fileObj = await fh.getFile();
            const buffer = await fileObj.arrayBuffer();
            const loadingTask = pdfjsLib.getDocument({ data: buffer });
            const doc = await loadingTask.promise;
            const items = await extractOutlineFromPdf(doc, true);
            setTocMap((prev) => ({
              ...prev,
              [formatKey]: items,
              [`${item.fileBase}:pdf`]: items,
              [item.fileBase]: items,
            }));
          } catch (err) {
            console.warn('Could not read PDF outline for paper:', err);
          }
        }
      } else {
        if (
          item.hasMd &&
          item.mdFile?.handle &&
          item.mdFile.handle.kind === 'file'
        ) {
          try {
            const fh = item.mdFile.handle as FileSystemFileHandle;
            const fileObj = await fh.getFile();
            const text = await fileObj.text();
            const items = extractTocFromMarkdown(text);
            setTocMap((prev) => ({
              ...prev,
              [formatKey]: items,
              [`${item.fileBase}:md`]: items,
              [item.fileBase]: items,
            }));
          } catch (err) {
            console.warn('Could not read Markdown TOC for paper:', err);
          }
        }
      }
    },
    [paperActiveFormats, tocMap],
  );

  // Synchronize format and automatically refresh TOC when format changes in reader
  useEffect(() => {
    const handlePaperFormatChanged = (e: Event) => {
      const customEvent = e as CustomEvent<{
        tabId?: string;
        fileBase: string;
        format: ReaderViewFormat;
      }>;
      if (customEvent.detail?.fileBase) {
        const { fileBase, format } = customEvent.detail;
        setPaperActiveFormats((prev) => ({
          ...prev,
          [fileBase]: format,
        }));

        // If this paper is currently expanded in the Explorer, load the TOC for the new format immediately
        const matchingItem = unifiedItems.find((p) => p.fileBase === fileBase);
        if (matchingItem && expandedFile === fileBase) {
          loadTocForPaper(matchingItem, format);
        }
      }
    };

    window.addEventListener(
      'litsift-set-paper-format',
      handlePaperFormatChanged,
    );
    return () =>
      window.removeEventListener(
        'litsift-set-paper-format',
        handlePaperFormatChanged,
      );
  }, [unifiedItems, expandedFile, loadTocForPaper]);

  // Clean up TOC and collapse state if paper was deleted
  useEffect(() => {
    const handlePaperDeleted = (e: Event) => {
      const customEvent = e as CustomEvent<{ fileBase: string }>;
      const fileBase = customEvent.detail?.fileBase;
      if (fileBase) {
        setExpandedFile((prev) => (prev === fileBase ? null : prev));
        setTocMap((prev) => {
          const next = { ...prev };
          delete next[`${fileBase}:md`];
          delete next[`${fileBase}:pdf`];
          return next;
        });
      }
      onRefreshFolder?.();
    };
    window.addEventListener('litsift-paper-deleted', handlePaperDeleted);
    return () =>
      window.removeEventListener('litsift-paper-deleted', handlePaperDeleted);
  }, [onRefreshFolder]);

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

    // Default to Markdown if available, otherwise PDF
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

  const handleToggleExpandChevron = async (
    e: React.MouseEvent,
    item: UnifiedPaperItem,
  ) => {
    e.stopPropagation();
    if (expandedFile === item.fileBase) {
      setExpandedFile(null);
    } else {
      setExpandedFile(item.fileBase);
      await loadTocForPaper(item);
    }
  };

  const handleSaveItemRename = async (item: UnifiedPaperItem) => {
    const trimmed = fileRenameDraft.trim();
    if (trimmed && trimmed !== item.title && onRenameFile) {
      const targetFile = item.pdfFile || item.mdFile || item.rawFile;
      if (targetFile) {
        await onRenameFile(targetFile, trimmed);
      }
    }
    setEditingFileKey(null);
  };

  const handleContextMenu = (
    e: React.MouseEvent,
    item: UnifiedPaperItem | null,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    let parentDir = '';
    if (item) {
      const rawPath =
        item.rawFile?.path || item.pdfFile?.path || item.mdFile?.path || '';
      if (item.rawFile?.isDir) {
        parentDir = rawPath || item.title;
      } else {
        const parts = rawPath.replace(/\\/g, '/').split('/');
        parts.pop();
        parentDir = parts.join('/');
      }
    }

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      targetItem: item,
      parentDirPath: parentDir,
    });
  };

  const handleStartCreate = (
    type: 'file' | 'folder',
    parentDirPath: string,
  ) => {
    setCreatingItem({ type, parentDirPath });
    setNewItemDraft('');
  };

  const handleSaveCreate = async () => {
    const trimmed = newItemDraft.trim();
    if (!trimmed || !workspaceFolder?.handle) {
      setCreatingItem(null);
      setNewItemDraft('');
      return;
    }

    try {
      const targetPath = creatingItem?.parentDirPath
        ? `${creatingItem.parentDirPath}/${trimmed}`
        : trimmed;
      if (creatingItem?.type === 'file') {
        const res = await createWorkspaceFile(
          workspaceFolder.handle,
          targetPath,
          '',
          { defaultExtension: '.txt' },
        );
        if (res.handle && onOpenFile) {
          onOpenFile({
            name: res.name,
            path: res.relativePath,
            handle: res.handle,
          });
        }
      } else {
        await createWorkspaceFolder(workspaceFolder.handle, targetPath);
      }
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to create file/folder:', err);
    } finally {
      setCreatingItem(null);
      setNewItemDraft('');
    }
  };

  const handleCut = (item: UnifiedPaperItem) => {
    const targetFile = item.rawFile || item.pdfFile || item.mdFile;
    if (!targetFile) return;
    setClipboard({ operation: 'cut', item, file: targetFile });
    setCutItemKey(item.fileBase || item.id);
  };

  const handleCopy = (item: UnifiedPaperItem) => {
    const targetFile = item.rawFile || item.pdfFile || item.mdFile;
    if (!targetFile) return;
    setClipboard({ operation: 'copy', item, file: targetFile });
    setCutItemKey(null);
  };

  const handlePaste = async (targetParentDirPath: string) => {
    if (!clipboard || !workspaceFolder?.handle) return;
    const srcFile = clipboard.file;
    if (!srcFile.handle || srcFile.handle.kind !== 'file') return;

    try {
      const srcName = srcFile.name;
      const targetPath = targetParentDirPath
        ? `${targetParentDirPath}/${srcName}`
        : srcName;

      const fileData = await readBlobFileHandle(
        srcFile.handle as FileSystemFileHandle,
      );
      const content = await fileData.text();
      await createWorkspaceFile(workspaceFolder.handle, targetPath, content);

      if (clipboard.operation === 'cut') {
        await deleteWorkspaceFileOrFolder(
          workspaceFolder.handle,
          srcFile.path || srcFile.name,
        );
        setClipboard(null);
        setCutItemKey(null);
      }
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to paste item:', err);
    }
  };

  const handleStartRenameItem = (item: UnifiedPaperItem) => {
    setEditingFileKey(item.fileBase);
    setFileRenameDraft(item.title);
  };

  const handleDuplicate = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    const targetFile = item.rawFile || item.mdFile || item.pdfFile;
    if (!targetFile || !targetFile.handle || targetFile.handle.kind !== 'file')
      return;

    try {
      const name = targetFile.name;
      const dotIdx = name.lastIndexOf('.');
      const baseName = dotIdx !== -1 ? name.slice(0, dotIdx) : name;
      const ext = dotIdx !== -1 ? name.slice(dotIdx) : '';
      const newName = `${baseName}_copy${ext}`;

      const rawPath = targetFile.path || targetFile.name;
      const parts = rawPath.replace(/\\/g, '/').split('/');
      parts.pop();
      const parentDir = parts.join('/');
      const destPath = parentDir ? `${parentDir}/${newName}` : newName;

      const file = await readBlobFileHandle(
        targetFile.handle as FileSystemFileHandle,
      );
      const text = await file.text();
      await createWorkspaceFile(workspaceFolder.handle, destPath, text);
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to duplicate file:', err);
    }
  };

  const collectFolderDescendantCleanup = (folderPath: string) => {
    const prefix = `${normalizeWorkspacePath(folderPath).toLowerCase()}/`;
    const descendantPapers: UnifiedPaperItem[] = [];
    const descendantKeys: string[] = [];
    for (const candidate of unifiedItems) {
      const paths = [
        candidate.rawFile?.path,
        candidate.pdfFile?.path,
        candidate.mdFile?.path,
      ]
        .filter((p): p is string => Boolean(p))
        .map((p) => normalizeWorkspacePath(p).toLowerCase());
      if (paths.some((p) => p.startsWith(prefix))) {
        descendantKeys.push(getItemTriageKey(candidate), candidate.fileBase);
        if (!candidate.isOther) descendantPapers.push(candidate);
      }
    }
    return { descendantPapers, descendantKeys };
  };

  const permanentlyDeleteSingleNonPaper = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return false;
    const wsId = workspaceFolder.id || 'default_ws';
    const targetPath = normalizeWorkspacePath(item.rawFile?.path || item.title);
    const isDir = Boolean(item.rawFile?.isDir);
    const triageKey = getItemTriageKey(item);
    const { descendantPapers, descendantKeys } = isDir
      ? collectFolderDescendantCleanup(targetPath)
      : { descendantPapers: [], descendantKeys: [] };

    await deleteWorkspaceFileOrFolder(workspaceFolder.handle, targetPath, {
      recursive: true,
      requestPermission: true,
      isDir,
      source: 'user',
    });

    // Clean up internal .litsift artifacts for any papers that lived inside the deleted folder
    for (const paper of descendantPapers) {
      const knownPaths = [paper.pdfFile?.path, paper.mdFile?.path].filter(
        (p): p is string => Boolean(p),
      );
      await deletePaperWithCascade(
        workspaceFolder.handle,
        paper.pdfFile?.path || paper.mdFile?.path || paper.fileBase,
        { knownPaths, requestPermission: false },
      ).catch(() => null);
      await removePaperOnlineMetadata(wsId, [paper.fileBase]);
    }

    const keysToPurge = [triageKey, item.fileBase, ...descendantKeys];
    await removePaperTriageEntries(wsId, keysToPurge, workspaceFolder.handle);
    return true;
  };

  const handleDeleteItem = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    const triageKey = getItemTriageKey(item);
    const isAlreadyInDeleted = triage.categorized.deleted.some(
      (p) => getItemTriageKey(p) === triageKey,
    );

    if (isAlreadyInDeleted) {
      // Permanent hard delete from disk (only allowed from DELETED section)
      if (!item.isOther) {
        setPaperToDelete(item);
      } else {
        const isDir = Boolean(item.rawFile?.isDir);
        const promptMsg = isDir
          ? `Permanently delete folder "${item.title}" and all its contents from disk?`
          : `Permanently delete "${item.title}" from disk? Extracted rows in the Data Grid are preserved.`;
        const isConfirmed = window.confirm(promptMsg);
        if (isConfirmed) {
          try {
            await permanentlyDeleteSingleNonPaper(item);
            onRefreshFolder?.();
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('Failed to delete file/folder:', err);
            window.alert(`Could not delete "${item.title}": ${msg}`);
          }
        }
      }
    } else {
      // Uniform VS Code-style soft delete: move ALL files and folders to DELETED first
      await triage.handleMoveToStatus([triageKey], 'deleted');
    }
  };

  const handlePermanentDeleteSelection = async (selectedKeys: string[]) => {
    if (!workspaceFolder?.handle || selectedKeys.length === 0) return;
    const wsId = workspaceFolder.id || 'default_ws';

    if (selectedKeys.length === 1) {
      const target = unifiedItems.find(
        (item) => getItemTriageKey(item) === selectedKeys[0],
      );
      if (target) {
        await handleDeleteItem(target);
      }
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete ${selectedKeys.length} selected items from disk? Extracted rows in the Data Grid are preserved.`,
    );
    if (!confirmed) return;

    const failed: string[] = [];
    for (const key of selectedKeys) {
      const target = unifiedItems.find(
        (item) => getItemTriageKey(item) === key,
      );
      if (!target) continue;
      try {
        if (target.isOther) {
          await permanentlyDeleteSingleNonPaper(target);
        } else {
          const knownPaths = [target.pdfFile?.path, target.mdFile?.path].filter(
            (p): p is string => Boolean(p),
          );
          const targetPath =
            target.pdfFile?.path || target.mdFile?.path || target.title;
          const res = await deletePaperWithCascade(
            workspaceFolder.handle,
            targetPath,
            { knownPaths, requestPermission: true },
          );
          if (!res.success) {
            failed.push(`${target.title}: ${res.error || 'Delete failed'}`);
            continue;
          }
          await removePaperTriageEntries(
            wsId,
            [target.fileBase, ...(res.removedTriageKeys || [])],
            workspaceFolder.handle,
          );
          await removePaperOnlineMetadata(wsId, [
            target.fileBase,
            ...(res.removedTriageKeys || []),
          ]);
          window.dispatchEvent(
            new CustomEvent('litsift-paper-deleted', {
              detail: { fileBase: target.fileBase, permanent: true },
            }),
          );
        }
      } catch (err) {
        failed.push(
          `${target.title}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (failed.length > 0) {
      window.alert(`Some items could not be deleted:\n\n${failed.join('\n')}`);
    }

    triage.clearSelection();
    onRefreshFolder?.();
  };

  const handleCopyPath = (item: UnifiedPaperItem) => {
    const targetPath =
      item.rawFile?.path ||
      item.pdfFile?.path ||
      item.mdFile?.path ||
      item.title;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(targetPath);
    }
  };

  const handleAskAgent = (item: UnifiedPaperItem) => {
    const targetPath =
      item.rawFile?.path ||
      item.pdfFile?.path ||
      item.mdFile?.path ||
      item.title;
    window.dispatchEvent(
      new CustomEvent('litsift-ask-agent-file', {
        detail: {
          fileName: item.title,
          path: targetPath,
          isPaper: !item.isOther,
        },
      }),
    );
  };

  const handleConfirmDeletePaper = async () => {
    if (!workspaceFolder?.handle || !paperToDelete) return;
    const wsId = workspaceFolder.id || 'default_ws';
    const knownPaths = [
      paperToDelete.pdfFile?.path,
      paperToDelete.mdFile?.path,
    ].filter((p): p is string => Boolean(p));
    const targetPath =
      paperToDelete.pdfFile?.path ||
      paperToDelete.mdFile?.path ||
      paperToDelete.title;

    const res = await deletePaperWithCascade(
      workspaceFolder.handle,
      targetPath,
      { knownPaths, requestPermission: true },
    );

    if (!res.success) {
      throw new Error(
        res.error ||
          `Failed to delete files for "${paperToDelete.title}" from disk.`,
      );
    }

    const keysToPurge = [
      paperToDelete.fileBase,
      ...(res.removedTriageKeys || []),
    ];
    await removePaperTriageEntries(wsId, keysToPurge, workspaceFolder.handle);
    await removePaperOnlineMetadata(wsId, keysToPurge);

    window.dispatchEvent(
      new CustomEvent('litsift-paper-deleted', {
        detail: {
          fileBase: paperToDelete.fileBase,
          permanent: true,
        },
      }),
    );
    setPaperToDelete(null);
    onRefreshFolder?.();
  };

  const handleRevealInExplorer = (item?: UnifiedPaperItem | null) => {
    if (!workspaceFolder) return;
    const relPath =
      item?.rawFile?.path || item?.pdfFile?.path || item?.mdFile?.path;
    revealInSystemExplorer({
      folderName: workspaceFolder.name,
      relativePath: relPath,
      cachedPath: workspaceFolder.path,
    });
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
                  onTocItemClick={(tocItem) => {
                    setActiveSectionId(tocItem.id);
                    if (tocItem.pageNumber !== undefined) {
                      window.dispatchEvent(
                        new CustomEvent('litsift-pdf-jump-page', {
                          detail: { pageNumber: tocItem.pageNumber },
                        }),
                      );
                    } else {
                      window.dispatchEvent(
                        new CustomEvent('litsift-scroll-to-section', {
                          detail: { sectionId: tocItem.id },
                        }),
                      );
                    }
                  }}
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
                  onTocItemClick={(tocItem) => {
                    setActiveSectionId(tocItem.id);
                    if (tocItem.pageNumber !== undefined) {
                      window.dispatchEvent(
                        new CustomEvent('litsift-pdf-jump-page', {
                          detail: { pageNumber: tocItem.pageNumber },
                        }),
                      );
                    } else {
                      window.dispatchEvent(
                        new CustomEvent('litsift-scroll-to-section', {
                          detail: { sectionId: tocItem.id },
                        }),
                      );
                    }
                  }}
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
                  onTocItemClick={(tocItem) => {
                    setActiveSectionId(tocItem.id);
                    if (tocItem.pageNumber !== undefined) {
                      window.dispatchEvent(
                        new CustomEvent('litsift-pdf-jump-page', {
                          detail: { pageNumber: tocItem.pageNumber },
                        }),
                      );
                    } else {
                      window.dispatchEvent(
                        new CustomEvent('litsift-scroll-to-section', {
                          detail: { sectionId: tocItem.id },
                        }),
                      );
                    }
                  }}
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
                  onTocItemClick={(tocItem) => {
                    setActiveSectionId(tocItem.id);
                    if (tocItem.pageNumber !== undefined) {
                      window.dispatchEvent(
                        new CustomEvent('litsift-pdf-jump-page', {
                          detail: { pageNumber: tocItem.pageNumber },
                        }),
                      );
                    } else {
                      window.dispatchEvent(
                        new CustomEvent('litsift-scroll-to-section', {
                          detail: { sectionId: tocItem.id },
                        }),
                      );
                    }
                  }}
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
