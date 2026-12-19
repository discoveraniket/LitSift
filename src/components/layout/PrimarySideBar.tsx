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
} from 'lucide-react';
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
  readBlobFileHandle,
  deletePaperWithCascade,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../../services/fileSystemService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import { revealInSystemExplorer } from '../../services/systemExplorerService';
import { usePaperTriage } from '../../hooks/usePaperTriage';
import { TriageAccordionSection } from './triage/TriageAccordionSection';
import { TriageBatchBar } from './triage/TriageBatchBar';
import { TriageUndoToast } from './triage/TriageUndoToast';
import { DataGridSideBarPanel } from './DataGridSideBarPanel';
import { PdfConversionSideBarPanel } from './PdfConversionSideBarPanel';

interface PrimarySideBarProps {
  activeView: ActivityBarItem;
  width: number;
  workspaceFolder: WorkspaceFolder | null;
  onResizeStart?: (e: React.MouseEvent) => void;
  onOpenFolderClick?: () => void;
  onNewFolderClick: () => void;
  onCloseFolder: () => void;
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
  onResizeStart: _onResizeStart,
  onOpenFolderClick,
  onNewFolderClick: _onNewFolderClick,
  onCloseFolder,
  onOpenTab,
  onRenameWorkspace,
  onRefreshFolder,
  onOpenFile,
  onRenameFile,
}) => {
  const [isNoFolderOpen, setIsNoFolderOpen] = useState(true);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isHeaderMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        headerMenuRef.current &&
        !headerMenuRef.current.contains(e.target as Node)
      ) {
        setIsHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isHeaderMenuOpen]);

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

  // Re-sync file tree on file system mutations (ignore internal manifest writes)
  useEffect(() => {
    const handleWsFileChange = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (detail?.source === 'manifest' || detail?.path === 'litsift.json') {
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
          triage.categorized.deleted.map((p) => p.fileBase),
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

  const handleDeleteItem = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    const isAlreadyInDeleted = triage.categorized.deleted.some(
      (p) => p.fileBase === item.fileBase,
    );

    if (isAlreadyInDeleted || item.isOther) {
      // Hard delete from disk
      if (!item.isOther) {
        setPaperToDelete(item);
      } else {
        const targetPath = item.rawFile?.path || item.title;
        const isConfirmed = window.confirm(
          `Permanently delete "${item.title}" from disk?`,
        );
        if (isConfirmed) {
          try {
            await deleteWorkspaceFileOrFolder(
              workspaceFolder.handle,
              targetPath,
            );
            onRefreshFolder?.();
          } catch (err) {
            console.error('Failed to delete file/folder:', err);
          }
        }
      }
    } else {
      // Soft delete to 'deleted' section
      await triage.handleMoveToStatus([item.fileBase], 'deleted');
    }
  };

  const handlePermanentDeleteSelection = async (fileBases: string[]) => {
    if (!workspaceFolder?.handle || fileBases.length === 0) return;

    if (fileBases.length === 1) {
      const target = unifiedItems.find(
        (item) => item.fileBase === fileBases[0],
      );
      if (target) {
        await handleDeleteItem(target);
      }
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete ${fileBases.length} selected items from disk?`,
    );
    if (!confirmed) return;

    for (const base of fileBases) {
      const target = unifiedItems.find((item) => item.fileBase === base);
      if (!target) continue;
      if (target.isOther) {
        await deleteWorkspaceFileOrFolder(
          workspaceFolder.handle,
          target.rawFile?.path || target.title,
        ).catch(() => false);
      } else {
        const targetPath =
          target.pdfFile?.path || target.mdFile?.path || target.title;
        await deletePaperWithCascade(workspaceFolder.handle, targetPath).catch(
          () => null,
        );
        window.dispatchEvent(
          new CustomEvent('litsift-paper-deleted', {
            detail: { fileBase: target.fileBase, removeFromGrid: true },
          }),
        );
      }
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

  const handleConfirmDeletePaper = async (
    options: { removeFromGrid: boolean } = { removeFromGrid: true },
  ) => {
    if (!workspaceFolder?.handle || !paperToDelete) return;
    try {
      const targetPath =
        paperToDelete.pdfFile?.path ||
        paperToDelete.mdFile?.path ||
        paperToDelete.title;
      await deletePaperWithCascade(workspaceFolder.handle, targetPath);
      window.dispatchEvent(
        new CustomEvent('litsift-paper-deleted', {
          detail: {
            fileBase: paperToDelete.fileBase,
            removeFromGrid: options.removeFromGrid,
          },
        }),
      );
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to delete paper:', err);
    } finally {
      setPaperToDelete(null);
    }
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
          <div
            className="flex items-center space-x-1 flex-1 py-0.5 mr-2"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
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
            <div className="relative" ref={headerMenuRef}>
              <button
                type="button"
                onClick={() => setIsHeaderMenuOpen((prev) => !prev)}
                title="More Actions"
                className="text-[#858585] hover:text-white p-1 rounded transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {isHeaderMenuOpen && (
                <div className="absolute right-0 top-full mt-1 w-44 bg-[#252526] border border-[#3c3c3c] rounded shadow-xl py-1 z-50 text-xs text-[#cccccc]">
                  {onRenameWorkspace && (
                    <button
                      type="button"
                      onClick={(e) => {
                        setIsHeaderMenuOpen(false);
                        handleStartRename(e);
                      }}
                      className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white text-left transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                      <span>Rename</span>
                    </button>
                  )}
                  {workspaceFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        handleRevealInExplorer();
                      }}
                      className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white text-left transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 mr-2 text-[#e5c07b]" />
                      <span>Reveal in File Explorer</span>
                    </button>
                  )}
                  {onCloseFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        onCloseFolder();
                      }}
                      className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white text-left transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                      <span>Close</span>
                    </button>
                  )}
                </div>
              )}
            </div>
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
                <div
                  onClick={() => setIsNoFolderOpen(!isNoFolderOpen)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setIsNoFolderOpen(!isNoFolderOpen);
                    }
                  }}
                  className="flex items-center px-3 py-1 text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
                >
                  {isNoFolderOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                  )}
                  <span>No Folder Opened</span>
                </div>

                {isNoFolderOpen && (
                  <div className="px-4 py-2 space-y-3">
                    <p className="text-xs text-[#858585] leading-relaxed">
                      You have not yet opened a workspace folder.
                    </p>

                    <div className="space-y-2">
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
                  <div
                    className="flex items-center px-2 py-1 mx-2 bg-[#2a2d2e] rounded mb-1 border border-[#007acc] animate-in fade-in duration-100"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                  >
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
                    triage.handleMoveToStatus([item.fileBase], status)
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
                    triage.handleMoveToStatus([item.fileBase], status)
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
                    triage.handleMoveToStatus([item.fileBase], status)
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
                    triage.handleMoveToStatus([item.fileBase], status)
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
            triage.categorized.deleted.some((p) => p.fileBase === id),
          )
        }
        onMoveToStatus={(status) => {
          const selected = Array.from(triage.selectedIds);
          const allInDeleted =
            selected.length > 0 &&
            selected.every((id) =>
              triage.categorized.deleted.some((p) => p.fileBase === id),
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
              ? triage.categorized.done.some(
                  (p) => p.fileBase === contextMenu.targetItem?.fileBase,
                )
                ? 'done'
                : triage.categorized.review.some(
                      (p) => p.fileBase === contextMenu.targetItem?.fileBase,
                    )
                  ? 'review'
                  : triage.categorized.deleted.some(
                        (p) => p.fileBase === contextMenu.targetItem?.fileBase,
                      )
                    ? 'deleted'
                    : 'pending'
              : undefined
          }
          onMoveToStatus={(item, status) =>
            triage.handleMoveToStatus([item.fileBase], status)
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
