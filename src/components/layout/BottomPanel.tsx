import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Maximize2, 
  Minimize2,
  Filter,
  Copy,
  Check,
  Trash2,
  MoreHorizontal,
} from 'lucide-react';
import { AgentTelemetryConsole } from './AgentTelemetryConsole';
import { agentLogger, LogLevel } from '../../agent/telemetry/logger';
import { BottomPanelDataGrid, type ActivePaperContext } from './BottomPanelDataGrid';
import { GridHistoryControls } from '../grid/GridHistoryControls';

interface BottomPanelProps {
  height: number;
  onResizeStart?: (e: React.MouseEvent) => void;
  onClose: () => void;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  activePaperContext?: ActivePaperContext | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  onOpenFullGrid?: () => void;
  activeTab?: 'output' | 'grid';
  onTabChange?: (tab: 'output' | 'grid') => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  height,
  onResizeStart: _onResizeStart,
  onClose,
  isMaximized,
  onToggleMaximize,
  activePaperContext,
  workspaceDirHandle,
  onOpenFullGrid,
  activeTab: propActiveTab,
  onTabChange,
}) => {
  const [internalTab, setInternalTab] = useState<'output' | 'grid'>(propActiveTab || 'output');
  const activeTab = propActiveTab !== undefined ? propActiveTab : internalTab;

  const setActiveTab = (tab: 'output' | 'grid') => {
    setInternalTab(tab);
    onTabChange?.(tab);
  };

  // Synchronize external prop changes
  useEffect(() => {
    if (propActiveTab !== undefined) {
      setInternalTab(propActiveTab);
    }
  }, [propActiveTab]);
  const [filterLevel, setFilterLevel] = useState<LogLevel | 'ALL'>('ALL');
  const [logCount, setLogCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Listen for programmatic tab switch events (e.g. from ui_navigate or auto-reveal)
  useEffect(() => {
    const handleSetTab = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab: 'output' | 'grid' }>;
      if (customEvent.detail?.tab) {
        setActiveTab(customEvent.detail.tab);
      }
    };
    window.addEventListener('litsift-bottom-panel-tab', handleSetTab);
    return () => window.removeEventListener('litsift-bottom-panel-tab', handleSetTab);
  }, []);

  useEffect(() => {
    const unsubscribe = agentLogger.subscribe((logs) => {
      setLogCount(logs.length);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

  const handleCopyAll = () => {
    const text = agentLogger.exportAsText();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleClear = () => {
    agentLogger.clear();
  };

  return (
    <div 
      style={{ height: isMaximized ? '100%' : `${height}px` }} 
      className={`w-full px-1 pb-1 flex flex-col select-none relative z-20 ${
        isMaximized ? 'flex-1 min-h-0' : 'flex-shrink-0'
      }`}
    >
      {/* Box container with rounded corners and border */}
      <div className="w-full h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-col relative shadow-sm">
        {/* Unified Compact Header Bar */}
        <div className="h-[32px] px-2.5 flex items-center justify-between text-xs bg-[#181818]">
          {/* Left: Tab Switcher (VS Code Pill Style) */}
          <div className="flex items-center space-x-1 py-1">
            <button
              type="button"
              onClick={() => setActiveTab('output')}
              className={`px-2.5 py-1 text-xs font-normal rounded transition-colors cursor-pointer ${
                activeTab === 'output'
                  ? 'bg-[#2d2d2d] text-[#e0e0e0]'
                  : 'text-[#888888] hover:text-[#cccccc] hover:bg-[#222222]'
              }`}
            >
              Output
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('grid')}
              className={`px-2.5 py-1 text-xs font-normal rounded transition-colors cursor-pointer ${
                activeTab === 'grid'
                  ? 'bg-[#2d2d2d] text-[#e0e0e0]'
                  : 'text-[#888888] hover:text-[#cccccc] hover:bg-[#222222]'
              }`}
            >
              Data Grid
            </button>
          </div>

          {/* Right: Contextual Controls & Window Actions */}
          <div className="flex items-center space-x-1 relative" ref={menuRef}>
            {/* Quick Action Tools for Output tab */}
            {activeTab === 'output' && (
              <>
                <div className="hidden sm:flex items-center space-x-1.5 mr-0.5">
                  <div className="flex items-center space-x-1 text-[#888888]">
                    <Filter className="w-3 h-3 text-[#666666]" />
                    <select
                      value={filterLevel}
                      onChange={(e) => setFilterLevel(e.target.value as LogLevel | 'ALL')}
                      className="bg-[#242424] text-[#cccccc] border border-[#333333] rounded px-1.5 py-0.5 text-[10px] focus:outline-none cursor-pointer"
                      title="Filter log levels"
                    >
                      <option value="ALL">ALL ({logCount})</option>
                      <option value="INFO">INFO</option>
                      <option value="API">API</option>
                      <option value="TOOL">TOOL</option>
                      <option value="WARN">WARN</option>
                      <option value="ERROR">ERROR</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAll}
                    title="Copy all interaction logs"
                    className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={handleClear}
                    title="Clear interaction logs"
                    className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* More Actions `···` Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMenuOpen(!isMenuOpen)}
                    title="More Actions..."
                    className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5" />
                  </button>

                  {/* Floating Dropdown Context Menu */}
                  {isMenuOpen && (
                    <div className="absolute right-0 top-full mt-1 w-44 rounded-md bg-[#1f1f1f] border border-[#333333] shadow-lg py-1 z-50 text-[11px] font-sans text-[#cccccc]">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#666666] uppercase tracking-wider">
                        Filter Level
                      </div>
                      {(['ALL', 'INFO', 'API', 'TOOL', 'WARN', 'ERROR'] as const).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            setFilterLevel(lvl);
                            setIsMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1 hover:bg-[#2a2d2e] flex items-center justify-between cursor-pointer ${
                            filterLevel === lvl ? 'text-[#38bdf8] font-medium' : 'text-[#cccccc]'
                          }`}
                        >
                          <span>{lvl}</span>
                          {filterLevel === lvl && <Check className="w-3 h-3 text-[#38bdf8]" />}
                        </button>
                      ))}
                      <div className="h-[1px] bg-[#2b2b2b] my-1" />
                      <button
                        type="button"
                        onClick={() => {
                          handleCopyAll();
                          setIsMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-1 hover:bg-[#2a2d2e] flex items-center space-x-2 text-[#cccccc] cursor-pointer"
                      >
                        <Copy className="w-3 h-3 text-[#888888]" />
                        <span>{copied ? 'Copied' : 'Copy All Logs'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          handleClear();
                          setIsMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-1 hover:bg-[#2a2d2e] flex items-center space-x-2 text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Clear Logs</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Quick Action Tools for Data Grid tab */}
            {activeTab === 'grid' && (
              <div className="flex items-center space-x-1 mr-1">
                <GridHistoryControls />
              </div>
            )}

            {/* Vertical Divider */}
            <div className="w-[1px] h-3.5 bg-[#2b2b2b] mx-0.5" />

            {/* Window Control Buttons */}
            <button 
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? "Restore Panel Size" : "Maximize Panel"}
              className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
            >
              {isMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button 
              type="button"
              onClick={onClose}
              title="Close Panel (Ctrl+J)"
              className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Panel Body: Output Telemetry or Contextual Filtered Data Grid */}
        <div className="flex-1 overflow-hidden min-h-0 bg-[#181818]">
          {activeTab === 'grid' ? (
            <BottomPanelDataGrid
              paperContext={activePaperContext}
              workspaceDirHandle={workspaceDirHandle}
              onOpenFullGrid={onOpenFullGrid}
            />
          ) : (
            <AgentTelemetryConsole filterLevel={filterLevel} />
          )}
        </div>
      </div>
    </div>
  );
};

export default BottomPanel;
