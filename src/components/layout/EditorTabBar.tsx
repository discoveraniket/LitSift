import type React from 'react';
import {
  File,
  FileCode,
  FileText,
  Search,
  Settings,
  Table,
  X,
} from 'lucide-react';
import { LitSiftLogo } from '../brand/LitSiftLogo';
import type { EditorTab } from '../../types/layout';
import {
  type ReaderViewFormat,
  getPaperFileBase,
} from '../../utils/paperReaderUtils';
import { loadPreferredReaderFormat } from '../../utils/sessionManager';

interface EditorTabBarProps {
  openTabs: EditorTab[];
  activeTabId: string;
  paperFormatMap: Record<string, ReaderViewFormat>;
  gridTitle: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, event: React.MouseEvent) => void;
}

export const EditorTabBar: React.FC<EditorTabBarProps> = ({
  openTabs,
  activeTabId,
  paperFormatMap,
  gridTitle,
  onSelectTab,
  onCloseTab,
}) => (
  <div
    className={`tab-strip-scrollbar flex items-center h-full overflow-x-auto overflow-y-hidden ${openTabs[0]?.id === activeTabId ? 'pl-0 pr-1' : 'px-1'}`}
  >
    {openTabs.map((tab, index) => {
      const isActive = tab.id === activeTabId;
      const isWelcome = tab.id === 'welcome';
      const isSearch = tab.id === 'search-import';
      const isSettings = tab.id === 'settings';
      const isFirst = index === 0;

      const isTabPaper = Boolean(
        tab.title.toLowerCase().endsWith('.md') ||
          tab.title.toLowerCase().endsWith('.pdf') ||
          (tab.path &&
            (tab.path.toLowerCase().endsWith('.md') ||
              tab.path.toLowerCase().endsWith('.pdf'))),
      );

      const tabFormat: ReaderViewFormat = isTabPaper
        ? paperFormatMap[tab.id] ||
          (tab.title.toLowerCase().endsWith('.pdf')
            ? 'pdf'
            : loadPreferredReaderFormat() || 'reading')
        : 'reading';

      const tabFileBase = isTabPaper
        ? getPaperFileBase(tab.path || tab.title)
        : '';
      const isTabGrid = tab.id === 'data-grid';
      const tabDisplayTitle = isTabPaper
        ? tabFormat === 'pdf'
          ? `${tabFileBase}.pdf`
          : `${tabFileBase}.md`
        : isTabGrid
          ? gridTitle || 'Untitled Grid.csv'
          : tab.title;

      return (
        <div
          key={tab.id}
          onClick={() => onSelectTab(tab.id)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              onSelectTab(tab.id);
            }
          }}
          role="tab"
          tabIndex={0}
          style={{
            marginRight: isActive ? 8 : 2,
            marginLeft: isActive ? (isFirst ? 0 : 8) : isFirst ? 4 : 2,
          }}
          className={`flex items-center px-3 cursor-pointer group text-xs transition-all relative flex-shrink-0 ${
            isActive
              ? `h-full bg-[#1f1f1f] text-white z-10 rounded-tr-[10px] ${isFirst ? 'rounded-tl-none' : 'rounded-tl-[10px]'}`
              : 'h-[28px] my-auto rounded-[6px] bg-transparent text-[#969696] hover:text-[#e0e0e0] hover:bg-white/[0.08]'
          }`}
        >
          {isWelcome ? (
            <LitSiftLogo size={15} className="mr-2 flex-shrink-0" />
          ) : isSearch ? (
            <Search className="w-3.5 h-3.5 mr-2 text-[#38bdf8] flex-shrink-0" />
          ) : isSettings ? (
            <Settings className="w-3.5 h-3.5 mr-2 text-[#58a6ff] flex-shrink-0" />
          ) : isTabGrid ? (
            <Table className="w-3.5 h-3.5 mr-2 text-[#98c379] flex-shrink-0" />
          ) : isTabPaper ? (
            tabFormat === 'pdf' ? (
              <FileText className="w-3.5 h-3.5 mr-2 text-[#f87171] flex-shrink-0" />
            ) : (
              <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
            )
          ) : tab.title.endsWith('.md') ? (
            <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />
          ) : (
            <FileCode className="w-3.5 h-3.5 mr-2 text-[#61afef] flex-shrink-0" />
          )}

          <span
            className={`truncate max-w-[160px] mr-2.5 font-normal ${isWelcome ? 'italic' : ''} ${
              tab.isDeletedOnDisk
                ? 'line-through opacity-60 text-[#f87171]'
                : ''
            }`}
            title={
              tab.isDeletedOnDisk
                ? `${tabDisplayTitle} (deleted from disk)`
                : tabDisplayTitle
            }
          >
            {tabDisplayTitle}
            {tab.isDeletedOnDisk && (
              <span className="no-underline ml-1 text-[10px] text-[#f87171]/90">
                (deleted)
              </span>
            )}
          </span>

          {tab.isDirty && (
            <span
              className="w-2 h-2 rounded-full bg-white/75 mr-1 flex-shrink-0 group-hover:hidden"
              title="Unsaved changes"
            />
          )}

          <button
            type="button"
            onClick={(event) => onCloseTab(tab.id, event)}
            className={`opacity-70 group-hover:opacity-100 hover:bg-white/15 hover:text-white rounded p-0.5 transition-all ml-0.5 ${
              tab.isDirty ? 'hidden group-hover:block' : ''
            }`}
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {isActive && (
            <svg
              aria-hidden="true"
              style={{
                position: 'absolute',
                right: -8,
                bottom: 0,
                width: 8,
                height: 8,
                fill: '#1f1f1f',
                pointerEvents: 'none',
                zIndex: 10,
              }}
              viewBox="0 0 8 8"
            >
              <path d="M 0 0 A 8 8 0 0 0 8 8 L 0 8 Z" />
            </svg>
          )}

          {isActive && !isFirst && (
            <svg
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: -8,
                bottom: 0,
                width: 8,
                height: 8,
                fill: '#1f1f1f',
                pointerEvents: 'none',
                zIndex: 10,
              }}
              viewBox="0 0 8 8"
            >
              <path d="M 8 0 A 8 8 0 0 1 0 8 L 8 8 Z" />
            </svg>
          )}
        </div>
      );
    })}
  </div>
);
