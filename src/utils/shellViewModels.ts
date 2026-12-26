/**
 * Pure shell view-model builders shaped 1:1 to `vs-ui`'s contracts
 * (`TabBarItem`, `WorkbenchMaximizedPane`, etc.) with zero dependency on `vs-ui`.
 */

import type { EditorTab, MaximizedPane } from '../types/layout';
import { getPaperFileBase, type ReaderViewFormat } from './paperReaderUtils';

export type ShellTabKind =
  | 'welcome'
  | 'search'
  | 'settings'
  | 'grid'
  | 'paper-pdf'
  | 'paper-md'
  | 'markdown'
  | 'file';

export interface ShellTabViewModel {
  id: string;
  label: string;
  kind: ShellTabKind;
  closable: boolean;
  dirty: boolean;
  deleted: boolean;
  italic: boolean;
  tooltip: string;
}

export function buildEditorTabViewModels(
  openTabs: EditorTab[],
  paperFormatMap: Record<string, ReaderViewFormat>,
  gridTitle: string,
  preferredReaderFormat: ReaderViewFormat = 'reading',
): ShellTabViewModel[] {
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

    let kind: ShellTabKind = 'file';
    if (isWelcome) kind = 'welcome';
    else if (isSearch) kind = 'search';
    else if (isSettings) kind = 'settings';
    else if (isGrid) kind = 'grid';
    else if (isPaper) kind = paperFormat === 'pdf' ? 'paper-pdf' : 'paper-md';
    else if (tab.title.toLowerCase().endsWith('.md')) kind = 'markdown';

    const deleted = Boolean(tab.isDeletedOnDisk);
    return {
      id: tab.id,
      label,
      kind,
      closable: true,
      dirty: Boolean(tab.isDirty),
      deleted,
      italic: isWelcome,
      tooltip: deleted ? `${label} (deleted from disk)` : label,
    };
  });
}

export function normalizeMaximizedPane(value: unknown): MaximizedPane {
  return value === 'bottomPanel' || value === 'secondarySideBar' ? value : null;
}
