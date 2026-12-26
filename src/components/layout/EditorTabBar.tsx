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
import type { ReaderViewFormat } from '../../utils/paperReaderUtils';
import { loadPreferredReaderFormat } from '../../utils/sessionManager';
import {
  buildEditorTabViewModels,
  type ShellTabKind,
} from '../../utils/shellViewModels';

interface EditorTabBarProps {
  openTabs: EditorTab[];
  activeTabId: string;
  paperFormatMap: Record<string, ReaderViewFormat>;
  gridTitle: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string, event: React.MouseEvent) => void;
}

function renderTabIcon(kind: ShellTabKind): React.ReactNode {
  switch (kind) {
    case 'welcome':
      return <LitSiftLogo size={15} className="mr-2 flex-shrink-0" />;
    case 'search':
      return (
        <Search className="w-3.5 h-3.5 mr-2 text-[#38bdf8] flex-shrink-0" />
      );
    case 'settings':
      return (
        <Settings className="w-3.5 h-3.5 mr-2 text-[#58a6ff] flex-shrink-0" />
      );
    case 'grid':
      return (
        <Table className="w-3.5 h-3.5 mr-2 text-[#98c379] flex-shrink-0" />
      );
    case 'paper-pdf':
      return (
        <FileText className="w-3.5 h-3.5 mr-2 text-[#f87171] flex-shrink-0" />
      );
    case 'paper-md':
    case 'markdown':
      return <File className="w-3.5 h-3.5 mr-2 text-[#4d9375] flex-shrink-0" />;
    default:
      return (
        <FileCode className="w-3.5 h-3.5 mr-2 text-[#61afef] flex-shrink-0" />
      );
  }
}

/**
 * Pure presentation EditorTabBar shaped 1:1 to `vs-ui`'s `TabBarItem[]` contract.
 * Tab label/format derivation lives in `buildEditorTabViewModels`.
 */
export const EditorTabBar: React.FC<EditorTabBarProps> = ({
  openTabs,
  activeTabId,
  paperFormatMap,
  gridTitle,
  onSelectTab,
  onCloseTab,
}) => {
  const preferredFormat = loadPreferredReaderFormat() || 'reading';
  const items = buildEditorTabViewModels(
    openTabs,
    paperFormatMap,
    gridTitle,
    preferredFormat,
  );

  return (
    <div
      className={`tab-strip-scrollbar flex items-center h-full overflow-x-auto overflow-y-hidden ${items[0]?.id === activeTabId ? 'pl-0 pr-1' : 'px-1'}`}
    >
      {items.map((item, index) => {
        const isActive = item.id === activeTabId;
        const isFirst = index === 0;

        return (
          <div
            key={item.id}
            onClick={() => onSelectTab(item.id)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSelectTab(item.id);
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
            {renderTabIcon(item.kind)}

            <span
              className={`truncate max-w-[160px] mr-2.5 font-normal ${item.italic ? 'italic' : ''} ${
                item.deleted ? 'line-through opacity-60 text-[#f87171]' : ''
              }`}
              title={item.tooltip}
            >
              {item.label}
              {item.deleted && (
                <span className="no-underline ml-1 text-[10px] text-[#f87171]/90">
                  (deleted)
                </span>
              )}
            </span>

            {item.dirty && (
              <span
                className="w-2 h-2 rounded-full bg-white/75 mr-1 flex-shrink-0 group-hover:hidden"
                title="Unsaved changes"
              />
            )}

            <button
              type="button"
              onClick={(event) => onCloseTab(item.id, event)}
              className={`opacity-70 group-hover:opacity-100 hover:bg-white/15 hover:text-white rounded p-0.5 transition-all ml-0.5 ${
                item.dirty ? 'hidden group-hover:block' : ''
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
};
