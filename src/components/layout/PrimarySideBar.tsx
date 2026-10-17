import React, { useState } from 'react';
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
}) => {
  const [isNoFolderOpen, setIsNoFolderOpen] = useState(true);
  const [isWorkspaceFolderOpen, setIsWorkspaceFolderOpen] = useState(true);
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [isTimelineOpen, setIsTimelineOpen] = useState(false);

  // Inline rename state
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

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
                      workspaceFolder.files.map((file) => (
                        <div 
                          key={file.path || file.name}
                          onClick={() => {
                            if (onOpenFile) {
                              onOpenFile(file);
                            } else {
                              onOpenTab(file.path || file.name, file.name);
                            }
                          }}
                          className="flex items-center px-2 py-1 text-[#cccccc] hover:bg-[#2a2d2e] rounded cursor-pointer group"
                        >
                          {renderFileIcon(file.name)}
                          <span className="truncate group-hover:text-white">{file.name}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Outline Accordion */}
            <div className="mt-2 border-t border-[#2b2b2b]">
              <div 
                onClick={() => setIsOutlineOpen(!isOutlineOpen)}
                className="flex items-center px-3 py-1 text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
              >
                {isOutlineOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                )}
                <span>Outline</span>
              </div>
              {isOutlineOpen && (
                <div className="pl-6 pr-2 py-2 text-[11px] text-[#858585]">
                  No symbols found.
                </div>
              )}
            </div>

            {/* Timeline Accordion */}
            <div className="mt-1 border-t border-[#2b2b2b]">
              <div 
                onClick={() => setIsTimelineOpen(!isTimelineOpen)}
                className="flex items-center px-3 py-1 text-[#cccccc] font-semibold text-[11px] cursor-pointer hover:bg-[#2a2d2e] select-none"
              >
                {isTimelineOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 mr-1 text-[#858585]" />
                )}
                <span>Timeline</span>
              </div>
              {isTimelineOpen && (
                <div className="pl-6 pr-2 py-2 text-[11px] text-[#858585]">
                  No timeline history.
                </div>
              )}
            </div>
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
    </div>
  );
};

export default PrimarySideBar;
