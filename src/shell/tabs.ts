/**
 * Pure tab contribution builders for Editor Area and Bottom Panel.
 * Zero React, JSX, Lucide, or CSS imports.
 */

import type {
  ShellIconName,
  ShellTabItem,
  ShellTone,
} from '../types/contributions';
import type { EditorTab } from '../types/layout';
import {
  getPaperFileBase,
  type ReaderViewFormat,
} from '../utils/paperReaderUtils';

export function buildEditorTabViewModels(
  openTabs: EditorTab[],
  paperFormatMap: Record<string, ReaderViewFormat>,
  gridTitle: string,
  preferredReaderFormat: ReaderViewFormat = 'reading',
): ShellTabItem[] {
  return openTabs.map((tab) => {
    const isWelcome = tab.id === 'welcome';
    const isSearch = tab.id === 'search-import';
    const isSettings = tab.id === 'settings';
    const isGrid = tab.id === 'data-grid';

    const isPaper = Boolean(
      tab.title.toLowerCase().endsWith('.md') ||
        tab.title.toLowerCase().endsWith('.pdf') ||
        (tab.path &&
          (tab.path.toLowerCase().endsWith('.md') ||
            tab.path.toLowerCase().endsWith('.pdf'))),
    );

    const paperFormat: ReaderViewFormat = isPaper
      ? paperFormatMap[tab.id] ||
        (tab.title.toLowerCase().endsWith('.pdf')
          ? 'pdf'
          : preferredReaderFormat)
      : 'reading';

    const fileBase = isPaper ? getPaperFileBase(tab.path || tab.title) : '';
    const label = isPaper
      ? paperFormat === 'pdf'
        ? `${fileBase}.pdf`
        : `${fileBase}.md`
      : isGrid
        ? gridTitle || 'Untitled Grid.csv'
        : tab.title;

    let icon: ShellIconName = 'file-code';
    let iconTone: ShellTone = 'info';

    if (isWelcome) {
      icon = 'brand-logo';
      iconTone = 'default';
    } else if (isSearch) {
      icon = 'search';
      iconTone = 'info';
    } else if (isSettings) {
      icon = 'settings';
      iconTone = 'info';
    } else if (isGrid) {
      icon = 'table';
      iconTone = 'success';
    } else if (isPaper && paperFormat === 'pdf') {
      icon = 'file-text';
      iconTone = 'danger';
    } else if (isPaper || tab.title.toLowerCase().endsWith('.md')) {
      icon = 'file';
      iconTone = 'accent';
    }

    const deleted = Boolean(tab.isDeletedOnDisk);
    return {
      id: tab.id,
      label,
      icon,
      iconTone,
      closable: true,
      dirty: Boolean(tab.isDirty),
      deleted,
      italic: isWelcome,
      tooltip: deleted ? `${label} (deleted from disk)` : label,
    };
  });
}

export function buildBottomPanelTabs(): Array<
  ShellTabItem & { id: 'output' | 'grid' }
> {
  return [
    { id: 'output', label: 'Output', activeSurface: 'panel' },
    { id: 'grid', label: 'Data Grid', activeSurface: 'editor' },
  ];
}
