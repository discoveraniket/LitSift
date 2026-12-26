import type React from 'react';
import { useMemo } from 'react';
import {
  TabBar,
  type MenuEntry as WbMenuEntry,
} from '@discoveraniket/workbench-ui';
import { buildEditorTabViewModels } from '../../shell/tabs';
import type { EditorTab } from '../../types/layout';
import type { ReaderViewFormat } from '../../utils/paperReaderUtils';
import { loadPreferredReaderFormat } from '../../utils/sessionManager';
import { toWorkbenchTabItems } from './workbenchUiAdapters';

interface EditorTabBarProps {
  openTabs: EditorTab[];
  activeTabId: string;
  paperFormatMap: Record<string, ReaderViewFormat>;
  gridTitle: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  actions?: React.ReactNode;
  menuItems?: WbMenuEntry[];
  menuLabel?: string;
}

/**
 * EditorTabBar backed by `@discoveraniket/workbench-ui`'s `TabBar` (`variant="editor"`).
 * Tab labels, icons, tooltips, and suffixes come from `src/shell/tabs.ts`.
 */
export const EditorTabBar: React.FC<EditorTabBarProps> = ({
  openTabs,
  activeTabId,
  paperFormatMap,
  gridTitle,
  onSelectTab,
  onCloseTab,
  actions,
  menuItems,
  menuLabel = 'More Actions & Formats',
}) => {
  const preferredFormat = loadPreferredReaderFormat() || 'reading';
  const workbenchItems = useMemo(
    () =>
      toWorkbenchTabItems(
        buildEditorTabViewModels(
          openTabs,
          paperFormatMap,
          gridTitle,
          preferredFormat,
        ),
      ),
    [openTabs, paperFormatMap, gridTitle, preferredFormat],
  );

  return (
    <TabBar
      variant="editor"
      ariaLabel="Open editor tabs"
      items={workbenchItems}
      activeId={activeTabId}
      onSelect={onSelectTab}
      onCloseTab={onCloseTab}
      actions={actions}
      menuItems={menuItems}
      menuLabel={menuLabel}
    />
  );
};
