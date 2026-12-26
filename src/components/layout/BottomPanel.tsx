import type React from 'react';
import { useState, useEffect, useRef, useCallback } from 'react';
import { buildBottomPanelMenuEntries } from '../../shell/menus';
import { buildBottomPanelTabs } from '../../shell/tabs';
import { FloatingMenu } from './FloatingMenu';
import { MenuList } from './MenuList';
import {
  Maximize2,
  Minimize2,
  Filter,
  Copy,
  Check,
  Trash2,
  MoreHorizontal,
} from 'lucide-react';
import { AgentTelemetryConsole } from './AgentTelemetryConsole';
import { agentLogger, type LogLevel } from '../../agent/telemetry/logger';
import { navigateWorkbench } from '../../services/workbenchCommandService';
import type { ActivePaperContext } from '../../types/layout';
import {
  BottomPanelDataGrid,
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
  const [gridActionState, setGridActionState] =
    useState<BottomPanelGridActionState>({
      hasColumns: false,
      hasRows: false,
      isEmptyForPaper: false,
      canExtract: false,
      canBackfill: false,
      isExtracting: false,
    });

  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<BottomPanelDataGridHandle>(null);

  const { canUndo, canRedo, undoDescription, redoDescription, undo, redo } =
    useGridHistory({ enableShortcuts: activeTab === 'grid' });

  useEffect(() => {
    const unsubscribe = agentLogger.subscribe((logs) => {
      setLogCount(logs.length);
    });
    return unsubscribe;
  }, []);

  const toggleMoreMenu = () => {
    setIsMenuOpen((prev) => !prev);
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

  const panelTabs = buildBottomPanelTabs();
  const bottomPanelMenuEntries = buildBottomPanelMenuEntries({
    activeTab,
    filterLevel,
    copied,
    gridActionState,
    canUndo,
    canRedo,
    undoDescription,
    redoDescription,
    onExtractOrStop: () => {
      if (gridActionState.isExtracting) {
        cancelDirectPaperExtraction();
      } else {
        void gridRef.current?.extractPaperData();
      }
    },
    onBackfillMetadata: () => void gridRef.current?.backfillMetadata(),
    onAddRow: () => gridRef.current?.addRow(),
    onAddColumn: () => gridRef.current?.addColumn(),
    onUndo: undo,
    onRedo: redo,
    onOpenFullDataGrid: () => navigateWorkbench('full_data_grid'),
    onSetFilterLevel: setFilterLevel,
    onCopyAllLogs: handleCopyAll,
    onClearLogs: handleClear,
  });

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
          {/* Left: Panel tabs (shaped to vs-ui TabBar variant="panel") */}
          <div
            role="tablist"
            className={`flex items-center h-full overflow-x-auto overflow-y-hidden ${
              activeTab === 'output' ? 'pl-0 pr-1' : 'px-1'
            }`}
          >
            {panelTabs.map((tab, index) => {
              const isSelected = activeTab === tab.id;
              const activeBgClass =
                tab.activeSurface === 'editor'
                  ? 'bg-[#1f1f1f]'
                  : 'bg-[#181818]';
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActiveTab(tab.id)}
                  style={{
                    marginRight: isSelected ? 8 : 2,
                    marginLeft: isSelected
                      ? index === 0
                        ? 0
                        : 8
                      : index === 0
                        ? 4
                        : 2,
                  }}
                  className={`flex items-center px-3 cursor-pointer group text-xs transition-all relative flex-shrink-0 ${
                    isSelected
                      ? `h-[28px] my-auto ${activeBgClass} text-white z-10 rounded-[10px]`
                      : 'h-[28px] my-auto rounded-[6px] bg-transparent text-[#969696] hover:text-[#e0e0e0] hover:bg-white/[0.08]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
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
        <FloatingMenu
          isOpen={isMenuOpen}
          anchorRef={moreBtnRef}
          placement="top-end"
          onClose={() => setIsMenuOpen(false)}
          ariaLabel="Panel Actions"
        >
          <MenuList
            entries={bottomPanelMenuEntries}
            onClose={() => setIsMenuOpen(false)}
          />
        </FloatingMenu>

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
