import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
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
} from 'lucide-react';
import { ActivityBarItem, WorkspaceFolder, WorkspaceFile } from '../../types/layout';
import { extractTocFromMarkdown, TocItem } from '../../utils/tocParser';
import * as pdfjsLib from 'pdfjs-dist';
import { extractOutlineFromPdf } from '../../utils/pdfOutlineParser';
import { 
  groupWorkspaceFilesIntoPapers, 
  UnifiedPaperItem, 
  getPaperFileBase,
  ReaderViewFormat,
} from '../../utils/paperReaderUtils';
import {
  ExplorerContextMenu,
  ContextMenuPosition,
  WorkspaceClipboard,
} from './ExplorerContextMenu';
import {
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  readBlobFileHandle,
  deletePaperWithCascade,
  WORKSPACE_FILE_CHANGED_EVENT,
} from '../../services/fileSystemService';
import { DeletePaperModal } from '../reader/DeletePaperModal';
import { revealInSystemExplorer } from '../../services/systemExplorerService';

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
  onOpenFile?: (file: WorkspaceFile) => void;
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
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState(false);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isHeaderMenuOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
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
  const [loadingTocFile, setLoadingTocFile] = useState<string | null>(null);
  const [paperActiveFormats, setPaperActiveFormats] = useState<Record<string, ReaderViewFormat>>({});

  // Context Menu, Clipboard & Inline Creation State
  const [contextMenu, setContextMenu] = useState<ContextMenuPosition | null>(null);
  const [clipboard, setClipboard] = useState<WorkspaceClipboard | null>(null);
  const [cutItemKey, setCutItemKey] = useState<string | null>(null);
  const [creatingItem, setCreatingItem] = useState<{ type: 'file' | 'folder'; parentDirPath: string } | null>(null);
  const [newItemDraft, setNewItemDraft] = useState<string>('');
  const [paperToDelete, setPaperToDelete] = useState<UnifiedPaperItem | null>(null);

  // Re-sync file tree on file system mutations
  useEffect(() => {
    const handleWsFileChange = () => {
      onRefreshFolder?.();
    };
    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleWsFileChange);
    return () => window.removeEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleWsFileChange);
  }, [onRefreshFolder]);

  // Memoize unified paper items to eliminate duplicate file rows
  const unifiedItems = useMemo(() => {
    if (!workspaceFolder?.files) return [];
    return groupWorkspaceFilesIntoPapers(workspaceFolder.files);
  }, [workspaceFolder?.files]);

  const getActiveFormatForPaper = useCallback((item: UnifiedPaperItem): ReaderViewFormat => {
    if (paperActiveFormats[item.fileBase]) {
      return paperActiveFormats[item.fileBase];
    }
    return item.hasMd ? 'reading' : 'pdf';
  }, [paperActiveFormats]);

  // Listen to active section from reader scroll spy
  useEffect(() => {
    const handleActiveSection = (e: Event) => {
      const customEvent = e as CustomEvent<{ sectionId: string }>;
      if (customEvent.detail?.sectionId) {
        setActiveSectionId(customEvent.detail.sectionId);
      }
    };

    window.addEventListener('litsift-active-section', handleActiveSection);
    return () => window.removeEventListener('litsift-active-section', handleActiveSection);
  }, []);

  // Listen to PDF outline broadcasts and active page changes
  useEffect(() => {
    const handlePdfOutline = (e: Event) => {
      const customEvent = e as CustomEvent<{ fileName: string; items: TocItem[] }>;
      if (customEvent.detail && customEvent.detail.items?.length) {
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
      const customEvent = e as CustomEvent<{ pageNumber: number; fileName?: string }>;
      if (customEvent.detail && customEvent.detail.pageNumber) {
        const fileKey = expandedFile;
        const items = fileKey
          ? tocMap[`${fileKey}:pdf`] || tocMap[fileKey] || (customEvent.detail.fileName ? tocMap[getPaperFileBase(customEvent.detail.fileName)] : [])
          : [];
        if (items && items.length > 0) {
          let currentItem = items[0];
          for (const it of items) {
            if (it.pageNumber !== undefined && it.pageNumber <= customEvent.detail.pageNumber) {
              currentItem = it;
            } else if (it.pageNumber !== undefined && it.pageNumber > customEvent.detail.pageNumber) {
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
      window.removeEventListener('litsift-pdf-outline-loaded', handlePdfOutline);
      window.removeEventListener('litsift-pdf-page-changed', handlePdfPage);
    };
  }, [expandedFile, tocMap]);

  // Inline rename state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [editingFileKey, setEditingFileKey] = useState<string | null>(null);
  const [fileRenameDraft, setFileRenameDraft] = useState('');

  const loadTocForPaper = useCallback(async (item: UnifiedPaperItem, targetFormat?: ReaderViewFormat) => {
    const format = targetFormat || (paperActiveFormats[item.fileBase] || (item.hasMd ? 'reading' : 'pdf'));
    const isPdf = format === 'pdf';
    const formatKey = `${item.fileBase}:${isPdf ? 'pdf' : 'md'}`;

    if (tocMap[formatKey]) return;

    if (isPdf) {
      if (item.hasPdf && item.pdfFile?.handle && item.pdfFile.handle.kind === 'file') {
        try {
          setLoadingTocFile(formatKey);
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
        } finally {
          setLoadingTocFile(null);
        }
      }
    } else {
      if (item.hasMd && item.mdFile?.handle && item.mdFile.handle.kind === 'file') {
        try {
          setLoadingTocFile(formatKey);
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
        } finally {
          setLoadingTocFile(null);
        }
      }
    }
  }, [paperActiveFormats, tocMap]);

  // Synchronize format and automatically refresh TOC when format changes in reader
  useEffect(() => {
    const handlePaperFormatChanged = (e: Event) => {
      const customEvent = e as CustomEvent<{ tabId?: string; fileBase: string; format: ReaderViewFormat }>;
      if (customEvent.detail && customEvent.detail.fileBase) {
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

    window.addEventListener('litsift-set-paper-format', handlePaperFormatChanged);
    return () => window.removeEventListener('litsift-set-paper-format', handlePaperFormatChanged);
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
    return () => window.removeEventListener('litsift-paper-deleted', handlePaperDeleted);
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
    const targetFile = (item.hasMd && item.mdFile) ? item.mdFile : item.pdfFile;
    if (targetFile) {
      if (onOpenFile) {
        onOpenFile(targetFile);
      } else {
        onOpenTab(targetFile.path || targetFile.name, targetFile.name);
      }
    }

    const defaultFmt: ReaderViewFormat = (item.hasMd && item.mdFile) ? 'reading' : 'pdf';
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

  const handleToggleExpandChevron = async (e: React.MouseEvent, item: UnifiedPaperItem) => {
    e.stopPropagation();
    if (expandedFile === item.fileBase) {
      setExpandedFile(null);
    } else {
      setExpandedFile(item.fileBase);
      await loadTocForPaper(item);
    }
  };

  const handleSectionClick = (e: React.MouseEvent, tocItem: TocItem, item: UnifiedPaperItem) => {
    e.stopPropagation();
    const currentFmt = getActiveFormatForPaper(item);
    const isPdfItem = tocItem.pageNumber !== undefined || currentFmt === 'pdf';

    const targetFile = isPdfItem ? (item.pdfFile || item.mdFile) : (item.mdFile || item.pdfFile);
    if (targetFile) {
      if (onOpenFile) {
        onOpenFile(targetFile);
      } else {
        onOpenTab(targetFile.path || targetFile.name, targetFile.name);
      }
    }
    setActiveSectionId(tocItem.id);

    if (tocItem.pageNumber !== undefined) {
      window.dispatchEvent(
        new CustomEvent('litsift-pdf-jump-page', {
          detail: { pageNumber: tocItem.pageNumber },
        })
      );
    } else {
      window.dispatchEvent(
        new CustomEvent('litsift-scroll-to-section', {
          detail: { sectionId: tocItem.id },
        })
      );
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

  const handleContextMenu = (e: React.MouseEvent, item: UnifiedPaperItem | null) => {
    e.preventDefault();
    e.stopPropagation();

    let parentDir = '';
    if (item) {
      const rawPath = item.rawFile?.path || item.pdfFile?.path || item.mdFile?.path || '';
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

  const handleStartCreate = (type: 'file' | 'folder', parentDirPath: string) => {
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
      const targetPath = creatingItem?.parentDirPath ? `${creatingItem.parentDirPath}/${trimmed}` : trimmed;
      if (creatingItem?.type === 'file') {
        const res = await createWorkspaceFile(workspaceFolder.handle, targetPath, '', { defaultExtension: '.txt' });
        if (res.handle && onOpenFile) {
          onOpenFile({ name: res.name, path: res.relativePath, handle: res.handle });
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
      const targetPath = targetParentDirPath ? `${targetParentDirPath}/${srcName}` : srcName;

      const fileData = await readBlobFileHandle(srcFile.handle as FileSystemFileHandle);
      const content = await fileData.text();
      await createWorkspaceFile(workspaceFolder.handle, targetPath, content);

      if (clipboard.operation === 'cut') {
        await deleteWorkspaceFileOrFolder(workspaceFolder.handle, srcFile.path || srcFile.name);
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
    if (!targetFile || !targetFile.handle || targetFile.handle.kind !== 'file') return;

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

      const file = await readBlobFileHandle(targetFile.handle as FileSystemFileHandle);
      const text = await file.text();
      await createWorkspaceFile(workspaceFolder.handle, destPath, text);
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to duplicate file:', err);
    }
  };

  const handleDeleteItem = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    if (!item.isOther) {
      setPaperToDelete(item);
    } else {
      const targetPath = item.rawFile?.path || item.title;
      const isConfirmed = window.confirm(`Permanently delete "${item.title}" from disk?`);
      if (isConfirmed) {
        try {
          await deleteWorkspaceFileOrFolder(workspaceFolder.handle, targetPath);
          onRefreshFolder?.();
        } catch (err) {
          console.error('Failed to delete file/folder:', err);
        }
      }
    }
  };

  const handleCopyPath = (item: UnifiedPaperItem) => {
    const targetPath = item.rawFile?.path || item.pdfFile?.path || item.mdFile?.path || item.title;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(targetPath);
    }
  };

  const handleAskAgent = (item: UnifiedPaperItem) => {
    const targetPath = item.rawFile?.path || item.pdfFile?.path || item.mdFile?.path || item.title;
    window.dispatchEvent(
      new CustomEvent('litsift-ask-agent-file', {
        detail: {
          fileName: item.title,
          path: targetPath,
          isPaper: !item.isOther,
        },
      })
    );
  };

  const handleConfirmDeletePaper = async (options: { removeFromGrid: boolean } = { removeFromGrid: true }) => {
    if (!workspaceFolder?.handle || !paperToDelete) return;
    try {
      const targetPath = paperToDelete.pdfFile?.path || paperToDelete.mdFile?.path || paperToDelete.title;
      await deletePaperWithCascade(workspaceFolder.handle, targetPath);
      window.dispatchEvent(
        new CustomEvent('litsift-paper-deleted', {
          detail: { fileBase: paperToDelete.fileBase, removeFromGrid: options.removeFromGrid },
        })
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
    const relPath = item?.rawFile?.path || item?.pdfFile?.path || item?.mdFile?.path;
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
      case 'search':
        return 'Search';
      case 'source-control':
        return 'Source Control';
      case 'run-debug':
        return 'Run and Debug';
      case 'extensions':
        return 'Extensions';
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
      return <FileText className="w-3.5 h-3.5 mr-2 text-[#e06c75] flex-shrink-0" />;
    }
    if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
      return <Table className="w-3.5 h-3.5 mr-2 text-[#98c379] flex-shrink-0" />;
    }
    if (lower.endsWith('.md') || lower.endsWith('.txt')) {
      return <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />;
    }
    return <FileCode className="w-3.5 h-3.5 mr-2 text-[#61afef] flex-shrink-0" />;
  };

  const renderItemIcon = (item: UnifiedPaperItem) => {
    if (item.isOther && item.rawFile) {
      return renderFileIcon(item.rawFile.name);
    }
    if (item.hasPdf) {
      return <FileText className="w-3.5 h-3.5 mr-2 text-[#e06c75] flex-shrink-0" />;
    }
    return <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />;
  };

  return (
    <div className="w-full h-full bg-[#181818] flex flex-col select-none relative z-10 font-sans">
      {/* Side Bar Header (Borderless) */}
      <div className="h-[35px] px-3 flex items-center justify-between text-[11px] font-semibold text-[#cccccc] relative">
        {activeView === 'explorer' && workspaceFolder && isEditingName ? (
          <div className="flex items-center space-x-1 flex-1 py-0.5 mr-2" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              autoFocus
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
            onDoubleClick={activeView === 'explorer' && workspaceFolder ? () => handleStartRename() : undefined}
            title={activeView === 'explorer' && workspaceFolder ? 'Double-click to rename workspace' : undefined}
          >
            {activeView === 'explorer' && workspaceFolder ? workspaceFolder.name : getHeaderTitle()}
          </span>
        )}

        <div className="flex items-center space-x-0.5 relative">
          {activeView === 'explorer' && workspaceFolder && onRefreshFolder && (
            <button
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
            <button className="text-[#858585] hover:text-white p-1 rounded">
              <MoreHorizontal className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Side Bar Body */}
      <div 
        className="flex-1 overflow-y-auto text-xs py-1"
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
              <div className="space-y-0.5">
                {/* Accordion: No Folder Opened */}
                <div 
                  onClick={() => setIsNoFolderOpen(!isNoFolderOpen)}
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
              /* Case B: Folder Is Opened */
              <div 
                onContextMenu={(e) => handleContextMenu(e, null)}
                className="px-2 space-y-0.5 min-h-[40px]"
              >
                {/* Inline Creation Input */}
                {creatingItem && (
                  <div 
                    className="flex items-center px-2 py-1 bg-[#2a2d2e] rounded mb-1 border border-[#007acc] animate-in fade-in duration-100" 
                    onClick={(e) => e.stopPropagation()}
                  >
                        {creatingItem.type === 'file' ? (
                          <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 mr-2 text-[#e5c07b] flex-shrink-0" />
                        )}
                        <input
                          type="text"
                          autoFocus
                          value={newItemDraft}
                          placeholder={creatingItem.type === 'file' ? 'filename.txt' : 'folder_name'}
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
                          onClick={handleSaveCreate}
                          className="text-[#38bdf8] hover:text-white p-0.5"
                          title="Create"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {unifiedItems.length === 0 && !creatingItem ? (
                      <div className="pl-4 py-2 text-[11px] text-[#858585] italic">
                        Folder is empty. Right-click to create files or folders.
                      </div>
                    ) : (
                      unifiedItems.map((item) => {
                        const isExpanded = expandedFile === item.fileBase;
                        const currentFormat = getActiveFormatForPaper(item);
                        const isPdfMode = currentFormat === 'pdf';
                        const formatKey = `${item.fileBase}:${isPdfMode ? 'pdf' : 'md'}`;
                        const tocItems =
                          tocMap[formatKey] ||
                          (isPdfMode
                            ? tocMap[`${item.fileBase}:pdf`] || []
                            : tocMap[`${item.fileBase}:md`] || tocMap[item.fileBase] || []);
                        const isLoadingThisToc = loadingTocFile === formatKey;
                        const isEditingThisItem = editingFileKey === item.fileBase;
                        const isPaper = !item.isOther;
                        const isCut = cutItemKey === item.fileBase || cutItemKey === item.id;

                        return (
                          <div key={item.id} className="flex flex-col">
                            <div 
                              onClick={() => !isEditingThisItem && handleItemClick(item)}
                              onContextMenu={(e) => handleContextMenu(e, item)}
                              className={`flex items-center px-2 py-1 text-[#cccccc] hover:bg-[#2a2d2e] rounded cursor-pointer group transition-colors ${
                                isExpanded ? 'bg-[#252526]/80 text-white' : ''
                              } ${
                                isCut ? 'opacity-40' : ''
                              }`}
                            >
                              {isPaper && !isEditingThisItem && (
                                <span
                                  onClick={(e) => handleToggleExpandChevron(e, item)}
                                  className="w-3.5 h-3.5 flex items-center justify-center mr-0.5 text-[#858585] hover:text-white rounded transition-colors"
                                  title={isExpanded ? 'Collapse sections' : 'Expand sections'}
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3 h-3 text-[#58a6ff]" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3 opacity-60 group-hover:opacity-100" />
                                  )}
                                </span>
                              )}
                              {renderItemIcon(item)}
                              
                              {isEditingThisItem ? (
                                <div className="flex items-center space-x-1 flex-1 min-w-0 ml-1" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="text"
                                    value={fileRenameDraft}
                                    autoFocus
                                    onChange={(e) => setFileRenameDraft(e.target.value)}
                                    onKeyDown={async (e) => {
                                      if (e.key === 'Enter') {
                                        await handleSaveItemRename(item);
                                      }
                                      if (e.key === 'Escape') setEditingFileKey(null);
                                    }}
                                    onBlur={async () => {
                                      await handleSaveItemRename(item);
                                    }}
                                    className="bg-[#1e1e1e] border border-[#007acc] rounded px-1.5 py-0.5 text-xs text-white focus:outline-none flex-1 min-w-0"
                                  />
                                  <button
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      await handleSaveItemRename(item);
                                    }}
                                    className="text-[#38bdf8] hover:text-white p-0.5"
                                    title="Save name"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <span className={`truncate text-xs flex-1 ${isExpanded ? 'font-medium text-white' : 'group-hover:text-white'}`}>
                                    {item.title}
                                  </span>
                                  {onRenameFile && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingFileKey(item.fileBase);
                                        setFileRenameDraft(item.title);
                                      }}
                                      title={isPaper ? 'Rename paper' : 'Rename file'}
                                      className="opacity-0 group-hover:opacity-100 hover:text-white p-0.5 rounded text-[#858585] transition-opacity ml-1"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>

                            {/* Inline Collapsible Table of Contents */}
                            {isExpanded && isPaper && (
                              <div className="ml-5 mr-1 my-1 pl-2.5 border-l border-[#30363d] space-y-0.5 select-none animate-in fade-in duration-100">
                                {isLoadingThisToc ? (
                                  <div className="text-[10px] text-[#7d8590] py-1 italic">
                                    Loading sections...
                                  </div>
                                ) : tocItems.length === 0 ? (
                                  <div className="text-[10px] text-[#7d8590] py-1 italic">
                                    {isPdfMode ? 'No document bookmarks' : 'No section headings'}
                                  </div>
                                ) : (
                                  tocItems.map((tocItem) => {
                                    const isActive = activeSectionId === tocItem.id;
                                    return (
                                      <div
                                        key={tocItem.id}
                                        onClick={(e) => handleSectionClick(e, tocItem, item)}
                                        className={`flex items-center text-[11px] py-1 px-1.5 rounded cursor-pointer transition-all ${
                                          tocItem.level === 3 ? 'pl-3.5 text-[10.5px]' : ''
                                        } ${
                                          isActive
                                            ? 'text-[#e6edf3] font-medium bg-[#58a6ff]/15 border-l-2 border-[#58a6ff]'
                                            : 'text-[#8b949e] hover:text-[#cccccc] hover:bg-[#252526]'
                                        }`}
                                        title={tocItem.title}
                                      >
                                        {tocItem.pageNumber !== undefined && (
                                          <span className="text-[9.5px] font-mono text-[#6e7681] mr-1.5 shrink-0">
                                            p.{tocItem.pageNumber}
                                          </span>
                                        )}
                                        <span className="truncate">{tocItem.title}</span>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
              </div>
            )}
          </>
        )}

        {/* Paper Search View */}
        {activeView === 'paper-search' && (
          <div className="p-3 space-y-3">
            <div className="text-[11px] text-[#858585] leading-relaxed">
              Query millions of open access biomedical and scientific papers via Europe PMC & OpenAlex.
            </div>
            <button
              onClick={() => onOpenTab('search-import', 'Search & Import')}
              className="w-full py-1.5 px-3 bg-[#007acc] hover:bg-[#0062a3] text-white rounded text-xs font-medium cursor-pointer transition-colors flex items-center justify-center space-x-1.5 shadow-sm"
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>Open Search Canvas</span>
            </button>
            <div className="pt-2 border-t border-[#2b2b2b] space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#6e7681]">Supported Inputs</div>
              <ul className="text-[11px] text-[#858585] space-y-1">
                <li>• Free-text keywords & queries</li>
                <li>• DOIs (<span className="font-mono text-[#a5d6ff]">10.1016/...</span>)</li>
                <li>• PubMed IDs (<span className="font-mono text-[#a5d6ff]">38189543</span>)</li>
                <li>• PMC IDs (<span className="font-mono text-[#a5d6ff]">PMC10772984</span>)</li>
                <li>• Batch multi-line identifiers</li>
                <li>• Direct PDF / CSV drag & drop</li>
              </ul>
            </div>
          </div>
        )}

        {/* Search View */}
        {activeView === 'search' && (
          <div className="p-3 space-y-2">
            <input 
              type="text" 
              placeholder="Search files..." 
              className="w-full bg-[#252526] border border-[#3c3c3c] focus:border-[#007acc] rounded px-2 py-1 text-xs text-[#cccccc] focus:outline-none"
            />
            <div className="text-[11px] text-[#858585] pt-2">No results.</div>
          </div>
        )}

        {/* Source Control View */}
        {activeView === 'source-control' && (
          <div className="p-3 text-[11px] text-[#858585]">
            No source control providers registered.
          </div>
        )}

        {/* Run and Debug View */}
        {activeView === 'run-debug' && (
          <div className="p-3 text-[11px] text-[#858585]">
            No debug configurations registered.
          </div>
        )}

        {/* Extensions View */}
        {activeView === 'extensions' && (
          <div className="p-3 space-y-2">
            <input 
              type="text" 
              placeholder="Search Extensions in Marketplace..." 
              className="w-full bg-[#252526] border border-[#3c3c3c] focus:border-[#007acc] rounded px-2 py-1 text-xs text-[#cccccc] focus:outline-none"
            />
            <div className="text-[11px] text-[#858585] pt-2">No extensions installed.</div>
          </div>
        )}
      </div>

      {/* Anchored Bottom Accordions (Outline & Timeline) */}
      {activeView === 'explorer' && (
        <div className="flex-shrink-0 border-t border-[#2b2b2b] bg-[#181818] select-none">
          {/* Outline Accordion */}
          <div>
            <div 
              onClick={() => setIsOutlineOpen(!isOutlineOpen)}
              className="flex items-center px-3 py-1.5 text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
            >
              {isOutlineOpen ? (
                <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
              )}
              <span>Outline</span>
            </div>
            {isOutlineOpen && (
              <div className="pl-6 pr-2 py-2 text-[11px] text-[#8b949e] max-h-36 overflow-y-auto space-y-0.5">
                {expandedFile &&
                ((tocMap[`${expandedFile}:${paperActiveFormats[expandedFile] === 'pdf' ? 'pdf' : 'md'}`] ||
                  tocMap[expandedFile])?.length) ? (
                  (tocMap[`${expandedFile}:${paperActiveFormats[expandedFile] === 'pdf' ? 'pdf' : 'md'}`] ||
                   tocMap[expandedFile])!.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setActiveSectionId(item.id);
                        if (item.pageNumber !== undefined) {
                          window.dispatchEvent(
                            new CustomEvent('litsift-pdf-jump-page', {
                              detail: { pageNumber: item.pageNumber },
                            })
                          );
                        } else {
                          window.dispatchEvent(
                            new CustomEvent('litsift-scroll-to-section', {
                              detail: { sectionId: item.id },
                            })
                          );
                        }
                      }}
                      className={`py-0.5 px-1 rounded cursor-pointer truncate ${
                        item.level === 3 ? 'pl-3 text-[10px]' : ''
                      } ${
                        activeSectionId === item.id
                          ? 'text-[#58a6ff] font-medium'
                          : 'hover:text-[#cccccc]'
                      }`}
                      title={item.title}
                    >
                      {item.pageNumber !== undefined && (
                        <span className="text-[9.5px] font-mono text-[#6e7681] mr-1.5 shrink-0">
                          p.{item.pageNumber}
                        </span>
                      )}
                      {item.title}
                    </div>
                  ))
                ) : (
                  <span className="italic text-[#6e7681]">No symbols found.</span>
                )}
              </div>
            )}
          </div>

          {/* Timeline Accordion */}
          <div className="border-t border-[#242424]">
            <div 
              onClick={() => setIsTimelineOpen(!isTimelineOpen)}
              className="flex items-center px-3 py-1.5 text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
            >
              {isTimelineOpen ? (
                <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
              )}
              <span>Timeline</span>
            </div>
            {isTimelineOpen && (
              <div className="pl-6 pr-2 py-2 text-[11px] text-[#858585] max-h-36 overflow-y-auto">
                No timeline history.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Explorer Right-Click Context Menu */}
      {contextMenu && (
        <ExplorerContextMenu
          position={contextMenu}
          clipboard={clipboard}
          onClose={() => setContextMenu(null)}
          onRevealInExplorer={handleRevealInExplorer}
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
