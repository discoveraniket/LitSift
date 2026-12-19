import type React from 'react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Maximize2,
  Minimize2,
  Filter,
  Copy,
  Check,
  Trash2,
  MoreHorizontal,
  Sparkles,
  Plus,
  Undo2,
  Redo2,
  Table2,
  X,
  RefreshCw,
} from 'lucide-react';
import { AgentTelemetryConsole } from './AgentTelemetryConsole';
import { agentLogger, type LogLevel } from '../../agent/telemetry/logger';
import {
  BottomPanelDataGrid,
  type ActivePaperContext,
  type BottomPanelDataGridHandle,
  type BottomPanelGridActionState,
} from './BottomPanelDataGrid';
import { useGridHistory } from '../../hooks/useGridHistory';
import { cancelDirectPaperExtraction } from '../../services/quickExtractService';

interface BottomPanelProps {
  height: number;
  onResizeStart?: (e: React.MouseEvent) => void;
  onClose: () => void;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  activePaperContext?: ActivePaperContext | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  activeTab?: 'output' | 'grid';
  onTabChange?: (tab: 'output' | 'grid') => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
  height,
  onResizeStart: _onResizeStart,
  onClose: _onClose,
  isMaximized,
  onToggleMaximize,
  activePaperContext,
  workspaceDirHandle,
  activeTab: propActiveTab,
  onTabChange,
}) => {
  const [internalTab, setInternalTab] = useState<'output' | 'grid'>(
    propActiveTab || 'output',
  );
  const activeTab = propActiveTab !== undefined ? propActiveTab : internalTab;

  const setActiveTab = useCallback(
    (tab: 'output' | 'grid') => {
      setInternalTab(tab);
      onTabChange?.(tab);
    },
    [onTabChange],
  );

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
  const [menuPos, setMenuPos] = useState<{
    right: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const [gridActionState, setGridActionState] =
    useState<BottomPanelGridActionState>({
      hasColumns: false,
      hasRows: false,
      isEmptyForPaper: false,
      canExtract: false,
      canBackfill: false,
      isExtracting: false,
    });

  const menuRef = useRef<HTMLDivElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<BottomPanelDataGridHandle>(null);

  const { canUndo, canRedo, undoDescription, redoDescription, undo, redo } =
    useGridHistory({ enableShortcuts: activeTab === 'grid' });

  // Listen for programmatic tab switch events (e.g. from ui_navigate or auto-reveal)
  useEffect(() => {
    const handleSetTab = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab: 'output' | 'grid' }>;
      if (customEvent.detail?.tab) {
        setActiveTab(customEvent.detail.tab);
      }
    };
    window.addEventListener('litsift-bottom-panel-tab', handleSetTab);
    return () =>
      window.removeEventListener('litsift-bottom-panel-tab', handleSetTab);
  }, [setActiveTab]);

  useEffect(() => {
    const unsubscribe = agentLogger.subscribe((logs) => {
      setLogCount(logs.length);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        moreBtnRef.current &&
        !moreBtnRef.current.contains(target)
      ) {
        setIsMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isMenuOpen]);

  const toggleMoreMenu = () => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
      return;
    }
    const rect = moreBtnRef.current?.getBoundingClientRect();
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom;
      const right = Math.max(8, window.innerWidth - rect.right);
      if (spaceBelow < 240) {
        setMenuPos({ right, bottom: window.innerHeight - rect.top + 4 });
      } else {
        setMenuPos({ right, top: rect.bottom + 4 });
      }
    }
    setIsMenuOpen(true);
  };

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
      <div className="w-full h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-col relative min-w-0">
        {/* Unified Compact Header Bar */}
        <div className="h-[35px] flex items-center justify-between text-xs bg-[#2b2b2b]">
          {/* Left: Panel tabs */}
          <div
            className={`flex items-center h-full overflow-x-auto overflow-y-hidden ${
              activeTab === 'output' ? 'pl-0 pr-1' : 'px-1'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveTab('output')}
              style={{
                marginRight: activeTab === 'output' ? 8 : 2,
                marginLeft: activeTab === 'output' ? 0 : 4,
              }}
              className={`flex items-center px-3 cursor-pointer group text-xs transition-all relative flex-shrink-0 ${
                activeTab === 'output'
                  ? 'h-[28px] my-auto bg-[#181818] text-white z-10 rounded-[10px]'
                  : 'h-[28px] my-auto rounded-[6px] bg-transparent text-[#969696] hover:text-[#e0e0e0] hover:bg-white/[0.08]'
              }`}
            >
              Output
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('grid')}
              style={{
                marginRight: activeTab === 'grid' ? 8 : 2,
                marginLeft: activeTab === 'grid' ? 8 : 2,
              }}
              className={`flex items-center px-3 cursor-pointer group text-xs transition-all relative flex-shrink-0 ${
                activeTab === 'grid'
                  ? 'h-[28px] my-auto bg-[#1f1f1f] text-white z-10 rounded-[10px]'
                  : 'h-[28px] my-auto rounded-[6px] bg-transparent text-[#969696] hover:text-[#e0e0e0] hover:bg-white/[0.08]'
              }`}
            >
              Data Grid
            </button>
          </div>

          {/* Right: Contextual Controls & Window Actions */}
          <div className="flex items-center space-x-1 relative pr-2.5">
            {/* Quick Action Tools for Output tab */}
            {activeTab === 'output' && (
              <div className="hidden sm:flex items-center space-x-1.5 mr-0.5">
                <div className="flex items-center space-x-1 text-[#888888]">
                  <Filter className="w-3 h-3 text-[#666666]" />
                  <select
                    value={filterLevel}
                    onChange={(e) =>
                      setFilterLevel(e.target.value as LogLevel | 'ALL')
                    }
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
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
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
            )}

            {/* Window Control Buttons: Maximize + Unified More Actions (...) */}
            <button
              type="button"
              onClick={onToggleMaximize}
              title={isMaximized ? 'Restore Panel Size' : 'Maximize Panel'}
              className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
            >
              {isMaximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              ref={moreBtnRef}
              type="button"
              onClick={toggleMoreMenu}
              title="More Actions..."
              className="p-1 rounded hover:bg-[#2a2d2e] text-[#888888] hover:text-[#cccccc] transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Portal Dropdown Menu (prevents clipping inside short panel) */}
        {isMenuOpen &&
          menuPos &&
          createPortal(
            <div
              ref={menuRef}
              style={{
                position: 'fixed',
                right: `${menuPos.right}px`,
                ...(menuPos.top !== undefined
                  ? { top: `${menuPos.top}px` }
                  : {}),
                ...(menuPos.bottom !== undefined
                  ? { bottom: `${menuPos.bottom}px` }
                  : {}),
              }}
              className="w-52 rounded-md bg-[#1f1f1f] border border-[#333333] shadow-2xl py-1 z-50 text-[11px] font-sans text-[#cccccc] select-none"
            >
              {activeTab === 'grid' ? (
                <>
                  <button
                    type="button"
                    disabled={
                      !gridActionState.isExtracting &&
                      !gridActionState.canExtract
                    }
                    title={
                      gridActionState.isExtracting
                        ? 'Stop running extraction'
                        : gridActionState.canExtract
                          ? 'Extract structured rows from the active paper'
                          : gridActionState.disabledReason
                    }
                    onClick={() => {
                      setIsMenuOpen(false);
                      if (gridActionState.isExtracting) {
                        cancelDirectPaperExtraction();
                      } else {
                        void gridRef.current?.extractPaperData();
                      }
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                      gridActionState.isExtracting
                        ? 'hover:bg-[#2a2d2e] text-rose-300 cursor-pointer'
                        : gridActionState.canExtract
                          ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                          : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    {gridActionState.isExtracting ? (
                      <>
                        <X className="w-3.5 h-3.5 text-rose-400" />
                        <span>Stop Extraction</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#4ec9b0]" />
                        <span>Extract Paper Data</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={!gridActionState.canBackfill}
                    title={
                      gridActionState.canBackfill
                        ? 'Fill missing author/journal metadata on existing rows'
                        : 'Open a workspace with grid rows first'
                    }
                    onClick={() => {
                      setIsMenuOpen(false);
                      void gridRef.current?.backfillMetadata();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                      gridActionState.canBackfill
                        ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                        : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-[#58a6ff]" />
                    <span>Backfill Missing Metadata</span>
                  </button>

                  <button
                    type="button"
                    disabled={!gridActionState.hasColumns}
                    onClick={() => {
                      setIsMenuOpen(false);
                      gridRef.current?.addRow();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                      gridActionState.hasColumns
                        ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                        : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 text-[#888888]" />
                    <span>Add Row</span>
                  </button>

                  <button
                    type="button"
                    disabled={!gridActionState.hasColumns}
                    onClick={() => {
                      setIsMenuOpen(false);
                      gridRef.current?.addColumn();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center space-x-2 ${
                      gridActionState.hasColumns
                        ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                        : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5 text-[#888888]" />
                    <span>Add Column</span>
                  </button>

                  <div className="h-[1px] bg-[#2b2b2b] my-1" />

                  <button
                    type="button"
                    disabled={!canUndo}
                    title={
                      canUndo
                        ? `Undo: ${undoDescription || 'action'}`
                        : 'Nothing to undo'
                    }
                    onClick={() => {
                      setIsMenuOpen(false);
                      undo();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center justify-between ${
                      canUndo
                        ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                        : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center space-x-2">
                      <Undo2 className="w-3.5 h-3.5" />
                      <span>Undo</span>
                    </span>
                    <span className="text-[10px] text-[#6e7681]">Ctrl+Z</span>
                  </button>

                  <button
                    type="button"
                    disabled={!canRedo}
                    title={
                      canRedo
                        ? `Redo: ${redoDescription || 'action'}`
                        : 'Nothing to redo'
                    }
                    onClick={() => {
                      setIsMenuOpen(false);
                      redo();
                    }}
                    className={`w-full text-left px-3 py-1.5 flex items-center justify-between ${
                      canRedo
                        ? 'hover:bg-[#2a2d2e] text-[#cccccc] cursor-pointer'
                        : 'text-[#666666] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <span className="flex items-center space-x-2">
                      <Redo2 className="w-3.5 h-3.5" />
                      <span>Redo</span>
                    </span>
                    <span className="text-[10px] text-[#6e7681]">Ctrl+Y</span>
                  </button>

                  <div className="h-[1px] bg-[#2b2b2b] my-1" />

                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      window.dispatchEvent(
                        new CustomEvent('litsift-workbench-navigate', {
                          detail: { target: 'full_data_grid' },
                        }),
                      );
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[#2a2d2e] flex items-center space-x-2 text-[#cccccc] cursor-pointer"
                  >
                    <Table2 className="w-3.5 h-3.5 text-[#888888]" />
                    <span>Open Full Data Grid</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="px-2.5 py-1 text-[10px] font-semibold text-[#666666] uppercase tracking-wider">
                    Filter Level
                  </div>
                  {(
                    ['ALL', 'INFO', 'API', 'TOOL', 'WARN', 'ERROR'] as const
                  ).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setFilterLevel(lvl);
                        setIsMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-1 hover:bg-[#2a2d2e] flex items-center justify-between cursor-pointer ${
                        filterLevel === lvl
                          ? 'text-[#38bdf8] font-medium'
                          : 'text-[#cccccc]'
                      }`}
                    >
                      <span>{lvl}</span>
                      {filterLevel === lvl && (
                        <Check className="w-3 h-3 text-[#38bdf8]" />
                      )}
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
                </>
              )}
            </div>,
            document.body,
          )}

        {/* Panel Body: Output Telemetry or Contextual Filtered Data Grid */}
        <div className="flex-1 overflow-hidden min-h-0 bg-[#181818]">
          {activeTab === 'grid' ? (
            <BottomPanelDataGrid
              ref={gridRef}
              paperContext={activePaperContext}
              workspaceDirHandle={workspaceDirHandle}
              onActionStateChange={setGridActionState}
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
