import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  const [isWorkspaceFolderOpen, setIsWorkspaceFolderOpen] = useState(true);
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState(false);

  // Inline Table of Contents state
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);
  const [tocMap, setTocMap] = useState<Record<string, TocItem[]>>({});
  const [loadingTocFile, setLoadingTocFile] = useState<string | null>(null);
  const [paperActiveFormats, setPaperActiveFormats] = useState<Record<string, ReaderViewFormat>>({});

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

  const handleStartRename = (e: React.MouseEvent) => {
    e.stopPropagation();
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
        return workspaceFolder ? `Explorer: ${workspaceFolder.name}` : 'Explorer';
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
      <div className="h-[35px] px-4 flex items-center justify-between text-[11px] font-semibold text-[#cccccc]">
        <span className="truncate">{getHeaderTitle()}</span>
        <div className="flex items-center space-x-0.5">
          {activeView === 'explorer' && workspaceFolder && onRefreshFolder && (
            <button
              onClick={() => onRefreshFolder()}
              title="Refresh Explorer"
              className="text-[#858585] hover:text-white p-1 rounded transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          <button className="text-[#858585] hover:text-white p-1 rounded">
            <MoreHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Side Bar Body */}
      <div className="flex-1 overflow-y-auto text-xs py-1">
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
              <div>
                <div className="flex items-center justify-between px-2 py-1 text-[#cccccc] font-bold text-[11px] hover:bg-[#2a2d2e] select-none uppercase tracking-wide group">
                  {isEditingName ? (
                    <div className="flex items-center space-x-1 flex-1 py-0.5" onClick={(e) => e.stopPropagation()}>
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
                        className="text-[#38bdf8] hover:text-white p-0.5"
                        title="Save name"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div 
                      onClick={() => setIsWorkspaceFolderOpen(!isWorkspaceFolderOpen)}
                      onDoubleClick={handleStartRename}
                      className="flex items-center cursor-pointer flex-1 truncate"
                      title="Double-click to rename workspace"
                    >
                      {isWorkspaceFolderOpen ? (
                        <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585] flex-shrink-0" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585] flex-shrink-0" />
                      )}
                      <span className="truncate">{workspaceFolder.name}</span>
                    </div>
                  )}

                  {/* Actions Header */}
                  {!isEditingName && (
                    <div className="flex items-center space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {onRenameWorkspace && (
                        <button 
                          onClick={handleStartRename}
                          title="Rename Workspace"
                          className="hover:text-white p-0.5 rounded text-[#858585]"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      {onRefreshFolder && (
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            onRefreshFolder();
                          }}
                          title="Refresh Folder"
                          className="hover:text-white p-0.5 rounded text-[#858585]"
                        >
                          <RefreshCw className="w-3 h-3" />
                        </button>
                      )}
                      <button 
                        onClick={onCloseFolder}
                        title="Close Workspace"
                        className="hover:text-white p-0.5 rounded text-[#858585]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {isWorkspaceFolderOpen && (
                  <div className="pl-3 pr-2 space-y-0.5">
                    {unifiedItems.length === 0 ? (
                      <div className="pl-4 py-2 text-[11px] text-[#858585] italic">
                        Folder is empty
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

                        return (
                          <div key={item.id} className="flex flex-col">
                            <div 
                              onClick={() => !isEditingThisItem && handleItemClick(item)}
                              className={`flex items-center px-2 py-1 text-[#cccccc] hover:bg-[#2a2d2e] rounded cursor-pointer group transition-colors ${
                                isExpanded ? 'bg-[#252526]/80 text-white' : ''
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
    </div>
  );
};

export default PrimarySideBar;
