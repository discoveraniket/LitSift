import type React from 'react';
import type { MaximizedPane } from '../../types/layout';

export interface WorkbenchTilesProps {
  titleBar?: React.ReactNode;
  activityBar?: React.ReactNode;
  primarySideBar?: React.ReactNode;
  editorArea: React.ReactNode;
  bottomPanel?: React.ReactNode;
  secondarySideBar?: React.ReactNode;
  statusBar?: React.ReactNode;
  showActivityBar: boolean;
  showPrimarySideBar: boolean;
  showBottomPanel: boolean;
  showSecondarySideBar: boolean;
  maximizedPane: MaximizedPane;
  primaryWidth: number;
  secondaryWidth: number;
  onStartPrimaryResize: (e: React.MouseEvent) => void;
  onStartSecondaryResize: (e: React.MouseEvent) => void;
  onToggleSecondaryHalfWidth: () => void;
  onStartPanelResize: (e: React.MouseEvent) => void;
}

/**
 * Pure slot-based layout shell shaped 1:1 to `vs-ui`'s `WorkbenchShell`.
 * Contains zero domain, service, or feature component imports.
 */
export const WorkbenchTiles: React.FC<WorkbenchTilesProps> = ({
  titleBar,
  activityBar,
  primarySideBar,
  editorArea,
  bottomPanel,
  secondarySideBar,
  statusBar,
  showActivityBar,
  showPrimarySideBar,
  showBottomPanel,
  showSecondarySideBar,
  maximizedPane,
  primaryWidth,
  secondaryWidth,
  onStartPrimaryResize,
  onStartSecondaryResize,
  onToggleSecondaryHalfWidth,
  onStartPanelResize,
}) => {
  return (
    <div className="h-screen w-screen flex flex-col bg-[#1f1f1f] overflow-hidden select-none font-sans">
      {/* 1. TITLE BAR */}
      {titleBar}

      {/* 2. 3-TILE FLOATING WORKBENCH BODY */}
      {maximizedPane !== 'bottomPanel' && (
        <div
          className={`flex-1 flex overflow-hidden p-1 ${showBottomPanel ? 'pb-0' : ''} relative bg-[#1f1f1f] min-h-0`}
        >
          {/* TILE 1: UNIFIED LEFT TILE (ACTIVITY BAR + PRIMARY SIDE BAR) */}
          {showActivityBar && (
            <div
              style={{
                width: showPrimarySideBar ? `${48 + primaryWidth}px` : '48px',
              }}
              className="h-full flex-shrink-0 rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-row relative transition-[width] duration-150 ease-out"
            >
              {activityBar}
              {showPrimarySideBar && (
                <div className="flex-1 h-full min-w-0 flex flex-col relative overflow-hidden">
                  {primarySideBar}
                </div>
              )}
            </div>
          )}

          {/* LEFT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
          {showActivityBar && showPrimarySideBar && (
            <div
              onMouseDown={onStartPrimaryResize}
              className="w-[4px] h-full cursor-col-resize hover:bg-[#0078d4] active:bg-[#0078d4] transition-colors z-20 flex-shrink-0 flex items-center justify-center group"
              title="Resize Side Bar"
            >
              <div className="flex flex-col items-center space-y-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
              </div>
            </div>
          )}

          {/* TILE 2: CENTER TILE (EDITOR AREA ONLY) */}
          {maximizedPane !== 'secondarySideBar' && (
            <div className="flex-1 flex flex-col h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden relative min-w-0">
              {editorArea}
            </div>
          )}

          {/* RIGHT RESIZER SASH (IN THIN INTER-TILE GAP WITH 3 VERTICAL DOTS) */}
          {maximizedPane !== 'secondarySideBar' && showSecondarySideBar && (
            <div
              onMouseDown={onStartSecondaryResize}
              onDoubleClick={onToggleSecondaryHalfWidth}
              className="w-[4px] h-full cursor-col-resize hover:bg-[#0078d4] active:bg-[#0078d4] transition-colors z-20 flex-shrink-0 flex items-center justify-center group"
              title="Resize Secondary Side Bar (Double-click to toggle 50% width)"
            >
              <div className="flex flex-col items-center space-y-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
                <span className="w-[2px] h-[2px] rounded-full bg-[#666666]" />
              </div>
            </div>
          )}

          {/* TILE 3: RIGHT TILE (AUXILIARY BAR / CHAT) */}
          {showSecondarySideBar && (
            <div
              style={
                maximizedPane === 'secondarySideBar'
                  ? undefined
                  : { width: `${secondaryWidth}px` }
              }
              className={`h-full rounded-lg border border-[#2b2b2b] bg-[#181818] overflow-hidden flex flex-col relative transition-all duration-150 ease-out ${
                maximizedPane === 'secondarySideBar'
                  ? 'flex-1 min-w-0'
                  : 'flex-shrink-0'
              }`}
            >
              {secondarySideBar}
            </div>
          )}
        </div>
      )}

      {/* 3. HORIZONTAL RESIZER SASH */}
      {showBottomPanel && maximizedPane !== 'bottomPanel' && (
        <div
          onMouseDown={onStartPanelResize}
          className="h-[4px] w-full cursor-row-resize hover:bg-[#0078d4]/40 active:bg-[#0078d4] transition-colors z-30 flex-shrink-0 flex items-center justify-center group select-none"
          title="Resize Panel"
        >
          <div className="flex flex-row items-center space-x-[3px] group-hover:opacity-0 transition-opacity pointer-events-none select-none">
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
            <span className="w-[3px] h-[2px] rounded-full bg-[#666666]" />
          </div>
        </div>
      )}

      {/* 4. FULL-WIDTH DOCKED BOTTOM PANEL */}
      {showBottomPanel && bottomPanel}

      {/* 5. STATUS BAR */}
      {statusBar}
    </div>
  );
};
