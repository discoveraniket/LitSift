import type React from 'react';
import {
  WorkbenchShell,
  type WorkbenchLayoutConfig,
} from '@discoveraniket/workbench-ui';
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
  onPrimarySideBarCollapseChange?: (collapsed: boolean) => void;
  onBottomPanelCollapseChange?: (collapsed: boolean) => void;
  onSecondarySideBarCollapseChange?: (collapsed: boolean) => void;
  layout?: WorkbenchLayoutConfig;
}

const DEFAULT_SHELL_LAYOUT: WorkbenchLayoutConfig = {
  primarySideBar: { defaultSize: '20%', minSize: 170, maxSize: '40%' },
  secondarySideBar: { defaultSize: '22%', minSize: 220, maxSize: '45%' },
  bottomPanel: { defaultSize: '25%', minSize: 90 },
};

/**
 * Thin LitSift adapter wrapping `@discoveraniket/workbench-ui`'s `WorkbenchShell`.
 * Keeps full-width bottom panel (`bottomPanelPosition="full"`) and syncs drag-to-collapse.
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
  onPrimarySideBarCollapseChange,
  onBottomPanelCollapseChange,
  onSecondarySideBarCollapseChange,
  layout = DEFAULT_SHELL_LAYOUT,
}) => {
  return (
    <WorkbenchShell
      titleBar={titleBar}
      activityBar={activityBar}
      primarySideBar={primarySideBar}
      editorArea={editorArea}
      bottomPanel={bottomPanel}
      secondarySideBar={secondarySideBar}
      statusBar={statusBar}
      showActivityBar={showActivityBar}
      showPrimarySideBar={showPrimarySideBar}
      showBottomPanel={showBottomPanel}
      showSecondarySideBar={showSecondarySideBar}
      bottomPanelPosition="full"
      maximizedPane={maximizedPane}
      collapsible
      layout={layout}
      onPrimarySideBarCollapseChange={onPrimarySideBarCollapseChange}
      onBottomPanelCollapseChange={onBottomPanelCollapseChange}
      onSecondarySideBarCollapseChange={onSecondarySideBarCollapseChange}
    />
  );
};
