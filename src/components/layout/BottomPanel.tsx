import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TabBar } from '@discoveraniket/workbench-ui';
import { Check, Copy, Filter, Trash2 } from 'lucide-react';
import { AgentTelemetryConsole } from './AgentTelemetryConsole';
import { agentLogger, type LogLevel } from '../../agent/telemetry/logger';
import { useGridHistory } from '../../hooks/useGridHistory';
import { cancelDirectPaperExtraction } from '../../services/quickExtractService';
import { navigateWorkbench } from '../../services/workbenchCommandService';
import { buildBottomPanelMenuEntries } from '../../shell/menus';
import { buildBottomPanelTabs } from '../../shell/tabs';
import type { ActivePaperContext } from '../../types/layout';
import {
  BottomPanelDataGrid,
  type BottomPanelDataGridHandle,
  type BottomPanelGridActionState,
} from './BottomPanelDataGrid';
import { toWorkbenchMenuEntries } from './workbenchUiAdapters';

interface BottomPanelProps {
  onClose?: () => void;
  isMaximized: boolean;
  onToggleMaximize: () => void;
  activePaperContext?: ActivePaperContext | null;
  workspaceDirHandle?: FileSystemDirectoryHandle;
  activeTab?: 'output' | 'grid';
  onTabChange?: (tab: 'output' | 'grid') => void;
}

export const BottomPanel: React.FC<BottomPanelProps> = ({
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

  useEffect(() => {
    if (propActiveTab !== undefined) {
      setInternalTab(propActiveTab);
    }
  }, [propActiveTab]);

  const [filterLevel, setFilterLevel] = useState<LogLevel | 'ALL'>('ALL');
  const [logCount, setLogCount] = useState(0);
  const [copied, setCopied] = useState(false);
  const [gridActionState, setGridActionState] =
    useState<BottomPanelGridActionState>({
      hasColumns: false,
      hasRows: false,
      isEmptyForPaper: false,
      canExtract: false,
      canBackfill: false,
      isExtracting: false,
    });

  const gridRef = useRef<BottomPanelDataGridHandle>(null);

  const { canUndo, canRedo, undoDescription, redoDescription, undo, redo } =
    useGridHistory({ enableShortcuts: activeTab === 'grid' });

  useEffect(() => {
    return agentLogger.subscribe((logs) => {
      setLogCount(logs.length);
    });
  }, []);

  const handleCopyAll = () => {
    const text = agentLogger.exportAsText();
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleClear = () => {
    agentLogger.clear();
  };

  const panelTabItems = useMemo(
    () =>
      buildBottomPanelTabs().map((tab) => ({ id: tab.id, label: tab.label })),
    [],
  );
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

  const outputActions =
    activeTab === 'output' ? (
      <div className="hidden sm:flex items-center space-x-1.5 mr-0.5">
        <div className="flex items-center space-x-1 text-[var(--vs-fg-muted)]">
          <Filter className="w-3 h-3 opacity-70" />
          <select
            value={filterLevel}
            onChange={(e) => setFilterLevel(e.target.value as LogLevel | 'ALL')}
            className="bg-[var(--vs-bg-tabbar)] text-[var(--vs-fg-primary)] border border-[var(--vs-border-separator)] rounded px-1.5 py-0.5 text-[10px] focus:outline-none cursor-pointer"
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
          className="p-1 rounded hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-primary)] transition-colors cursor-pointer"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-[var(--vs-fg-success)]" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClear}
          title="Clear interaction logs"
          className="p-1 rounded hover:bg-[var(--vs-bg-hover)] text-[var(--vs-fg-muted)] hover:text-[var(--vs-fg-danger)] transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : undefined;

  return (
    <div className="w-full h-full flex flex-col overflow-hidden min-h-0 select-none bg-[var(--vs-bg-surface)]">
      <TabBar
        variant={activeTab === 'grid' ? 'editor' : 'panel'}
        ariaLabel="Bottom panel tabs"
        items={panelTabItems}
        activeId={activeTab}
        onSelect={(id) => setActiveTab(id as 'output' | 'grid')}
        actions={outputActions}
        menuItems={toWorkbenchMenuEntries(bottomPanelMenuEntries)}
        menuLabel="More Actions..."
        isMaximized={isMaximized}
        onToggleMaximize={onToggleMaximize}
      />

      <div className="flex-1 overflow-hidden min-h-0 bg-[var(--vs-bg-surface)]">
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
  );
};

export default BottomPanel;
