import React, { useState, useEffect } from 'react';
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
        setTocMap((prev) => ({
          ...prev,
          [key]: customEvent.detail.items,
        }));
      }
    };

    const handlePdfPage = (e: Event) => {
      const customEvent = e as CustomEvent<{ pageNumber: number; fileName?: string }>;
      if (customEvent.detail && customEvent.detail.pageNumber) {
        const fileKey = expandedFile;
        if (fileKey && tocMap[fileKey]) {
          const items = tocMap[fileKey];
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

  const loadTocForFile = async (file: WorkspaceFile, fileKey: string) => {
    if (tocMap[fileKey] || !file.handle || file.handle.kind !== 'file') return;
    try {
      setLoadingTocFile(fileKey);
      const fh = file.handle as FileSystemFileHandle;
      const fileObj = await fh.getFile();
      if (file.name.toLowerCase().endsWith('.md')) {
        const text = await fileObj.text();
        const items = extractTocFromMarkdown(text);
        setTocMap((prev) => ({ ...prev, [fileKey]: items }));
      } else if (file.name.toLowerCase().endsWith('.pdf')) {
        const buffer = await fileObj.arrayBuffer();
        const loadingTask = pdfjsLib.getDocument({ data: buffer });
        const doc = await loadingTask.promise;
        const items = await extractOutlineFromPdf(doc, true);
        setTocMap((prev) => ({ ...prev, [fileKey]: items }));
      }
    } catch (err) {
      console.warn('Could not read TOC for file:', err);
    } finally {
      setLoadingTocFile(null);
    }
  };

  const handleFileClick = async (file: WorkspaceFile) => {
    const fileKey = file.path || file.name;
    const isMd = file.name.toLowerCase().endsWith('.md');
    const isPdf = file.name.toLowerCase().endsWith('.pdf');
    const isDocument = isMd || isPdf;

    if (onOpenFile) {
      onOpenFile(file);
    } else {
      onOpenTab(file.path || file.name, file.name);
    }

    if (!isDocument) {
      setExpandedFile(null);
      return;
    }

    if (expandedFile === fileKey) {
      setExpandedFile(null);
      return;
    }

    setExpandedFile(fileKey);
    await loadTocForFile(file, fileKey);
  };

  const handleToggleExpandChevron = async (e: React.MouseEvent, file: WorkspaceFile) => {
    e.stopPropagation();
    const fileKey = file.path || file.name;
    if (expandedFile === fileKey) {
      setExpandedFile(null);
    } else {
      setExpandedFile(fileKey);
      await loadTocForFile(file, fileKey);
    }
  };

  const handleSectionClick = (e: React.MouseEvent, item: TocItem, file: WorkspaceFile) => {
    e.stopPropagation();
    if (onOpenFile) {
      onOpenFile(file);
    } else {
      onOpenTab(file.path || file.name, file.name);
    }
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

  return (
    <div className="w-full h-full bg-[#181818] flex flex-col select-none relative z-10 font-sans">
      {/* Side Bar Header (Borderless) */}
      <div className="h-[35px] px-4 flex items-center justify-between text-[11px] font-semibold text-[#cccccc]">
        <span className="truncate">{getHeaderTitle()}</span>
        <button className="text-[#858585] hover:text-white p-1 rounded">
          <MoreHorizontal className="w-4 h-4" />
        </button>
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
                    {workspaceFolder.files.length === 0 ? (
                      <div className="pl-4 py-2 text-[11px] text-[#858585] italic">
                        Folder is empty
                      </div>
                    ) : (
                      workspaceFolder.files.map((file) => {
                        const fileKey = file.path || file.name;
                        const isMd = file.name.toLowerCase().endsWith('.md');
                        const isPdf = file.name.toLowerCase().endsWith('.pdf');
                        const isDocument = isMd || isPdf;
                        const isExpanded = expandedFile === fileKey;
                        const tocItems = tocMap[fileKey] || [];
                        const isLoadingThisToc = loadingTocFile === fileKey;

                        const isEditingThisFile = editingFileKey === fileKey;

                        return (
                          <div key={fileKey} className="flex flex-col">
                            <div 
                              onClick={() => !isEditingThisFile && handleFileClick(file)}
                              className={`flex items-center px-2 py-1 text-[#cccccc] hover:bg-[#2a2d2e] rounded cursor-pointer group transition-colors ${
                                isExpanded ? 'bg-[#252526]/80 text-white' : ''
                              }`}
                            >
                              {isDocument && !isEditingThisFile && (
                                <span
                                  onClick={(e) => handleToggleExpandChevron(e, file)}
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
                              {renderFileIcon(file.name)}
                              
                              {isEditingThisFile ? (
                                <div className="flex items-center space-x-1 flex-1 min-w-0 ml-1" onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="text"
                                    value={fileRenameDraft}
                                    autoFocus
                                    onChange={(e) => setFileRenameDraft(e.target.value)}
                                    onKeyDown={async (e) => {
                                      if (e.key === 'Enter') {
                                        if (fileRenameDraft.trim() && onRenameFile) {
                                          await onRenameFile(file, fileRenameDraft.trim());
                                        }
                                        setEditingFileKey(null);
                                      }
                                      if (e.key === 'Escape') setEditingFileKey(null);
                                    }}
                                    onBlur={async () => {
                                      if (fileRenameDraft.trim() && fileRenameDraft.trim() !== file.name && onRenameFile) {
                                        await onRenameFile(file, fileRenameDraft.trim());
                                      }
                                      setEditingFileKey(null);
                                    }}
                                    className="bg-[#1e1e1e] border border-[#007acc] rounded px-1.5 py-0.5 text-xs text-white focus:outline-none flex-1 min-w-0"
                                  />
                                  <button
                                    onClick={async (e) => {
                                      e.stopPropagation();
                                      if (fileRenameDraft.trim() && onRenameFile) {
                                        await onRenameFile(file, fileRenameDraft.trim());
                                      }
                                      setEditingFileKey(null);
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
                                    {file.name}
                                  </span>
                                  {onRenameFile && isDocument && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingFileKey(fileKey);
                                        setFileRenameDraft(file.name);
                                      }}
                                      title="Rename document"
                                      className="opacity-0 group-hover:opacity-100 hover:text-white p-0.5 rounded text-[#858585] transition-opacity ml-1"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>

                            {/* Inline Collapsible Table of Contents */}
                            {isExpanded && (
                              <div className="ml-5 mr-1 my-1 pl-2.5 border-l border-[#30363d] space-y-0.5 select-none animate-in fade-in duration-100">
                                {isLoadingThisToc ? (
                                  <div className="text-[10px] text-[#7d8590] py-1 italic">
                                    Loading sections...
                                  </div>
                                ) : tocItems.length === 0 ? (
                                  <div className="text-[10px] text-[#7d8590] py-1 italic">
                                    {isPdf ? 'No document bookmarks' : 'No section headings'}
                                  </div>
                                ) : (
                                  tocItems.map((item) => {
                                    const isActive = activeSectionId === item.id;
                                    return (
                                      <div
                                        key={item.id}
                                        onClick={(e) => handleSectionClick(e, item, file)}
                                        className={`flex items-center text-[11px] py-1 px-1.5 rounded cursor-pointer transition-all ${
                                          item.level === 3 ? 'pl-3.5 text-[10.5px]' : ''
                                        } ${
                                          isActive
                                            ? 'text-[#e6edf3] font-medium bg-[#58a6ff]/15 border-l-2 border-[#58a6ff]'
                                            : 'text-[#8b949e] hover:text-[#cccccc] hover:bg-[#252526]'
                                        }`}
                                        title={item.title}
                                      >
                                        {item.pageNumber !== undefined && (
                                          <span className="text-[9.5px] font-mono text-[#6e7681] mr-1.5 shrink-0">
                                            p.{item.pageNumber}
                                          </span>
                                        )}
                                        <span className="truncate">{item.title}</span>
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
                {expandedFile && tocMap[expandedFile]?.length ? (
                  tocMap[expandedFile].map((item) => (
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
