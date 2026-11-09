import React, { useEffect, useRef } from 'react';
import {
  FolderOpen,
  FilePlus,
  FolderPlus,
  Scissors,
  Copy,
  ClipboardPaste,
  Pencil,
  Trash2,
  Sparkles,
  Link,
} from 'lucide-react';
import { UnifiedPaperItem } from '../../utils/paperReaderUtils';
import { WorkspaceFile } from '../../types/layout';

export interface ContextMenuPosition {
  x: number;
  y: number;
  targetItem: UnifiedPaperItem | null;
  parentDirPath: string;
}

export interface WorkspaceClipboard {
  operation: 'copy' | 'cut';
  item: UnifiedPaperItem;
  file: WorkspaceFile;
}

interface ExplorerContextMenuProps {
  position: ContextMenuPosition;
  clipboard: WorkspaceClipboard | null;
  onClose: () => void;
  onRevealInExplorer?: (targetItem: UnifiedPaperItem | null) => void;
  onNewFile: (parentDirPath: string) => void;
  onNewFolder: (parentDirPath: string) => void;
  onCut: (item: UnifiedPaperItem) => void;
  onCopy: (item: UnifiedPaperItem) => void;
  onPaste: (parentDirPath: string) => void;
  onRename: (item: UnifiedPaperItem) => void;
  onDuplicate: (item: UnifiedPaperItem) => void;
  onDelete: (item: UnifiedPaperItem) => void;
  onCopyPath: (item: UnifiedPaperItem) => void;
  onAskAgent: (item: UnifiedPaperItem) => void;
}

export const ExplorerContextMenu: React.FC<ExplorerContextMenuProps> = ({
  position,
  clipboard,
  onClose,
  onRevealInExplorer,
  onNewFile,
  onNewFolder,
  onCut,
  onCopy,
  onPaste,
  onRename,
  onDuplicate,
  onDelete,
  onCopyPath,
  onAskAgent,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { x, y, targetItem, parentDirPath } = position;

  // Close on Escape or click outside
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // Viewport-safe bounds calculation
  const safeX = Math.max(10, Math.min(x, window.innerWidth - 230));
  const safeY = Math.max(10, Math.min(y, window.innerHeight - 340));

  return (
    <>
      {/* Click-away backdrop */}
      <div
        className="fixed inset-0 z-40 cursor-default"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />

      {/* Floating Context Menu */}
      <div
        ref={menuRef}
        style={{ top: safeY, left: safeX }}
        className="fixed z-50 w-56 bg-[#252526] border border-[#454545] rounded-md shadow-2xl py-1 text-xs select-none text-[#cccccc] animate-in fade-in zoom-in-95 duration-75"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Reveal in File Explorer */}
        {onRevealInExplorer && (
          <>
            <button
              onClick={() => {
                onClose();
                onRevealInExplorer(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center space-x-2">
                <FolderOpen className="w-3.5 h-3.5 text-[#e5c07b]" />
                <span>Reveal in File Explorer</span>
              </div>
              <span className="text-[10px] text-[#858585]">Shift+Alt+R</span>
            </button>
            <div className="border-b border-[#3c3c3c] my-1" />
          </>
        )}

        {/* 1. New File & New Folder */}
        <button
          onClick={() => {
            onClose();
            onNewFile(parentDirPath);
          }}
          className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center space-x-2">
            <FilePlus className="w-3.5 h-3.5 text-[#58a6ff]" />
            <span>New File</span>
          </div>
          <span className="text-[10px] text-[#858585]">.txt</span>
        </button>

        <button
          onClick={() => {
            onClose();
            onNewFolder(parentDirPath);
          }}
          className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
        >
          <div className="flex items-center space-x-2">
            <FolderPlus className="w-3.5 h-3.5 text-[#e5c07b]" />
            <span>New Folder</span>
          </div>
        </button>

        <div className="border-b border-[#3c3c3c] my-1" />

        {/* 2. Cut, Copy, Paste */}
        {targetItem && (
          <>
            <button
              onClick={() => {
                onClose();
                onCut(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center space-x-2">
                <Scissors className="w-3.5 h-3.5 text-[#858585]" />
                <span>Cut</span>
              </div>
              <span className="text-[10px] text-[#858585]">Ctrl+X</span>
            </button>

            <button
              onClick={() => {
                onClose();
                onCopy(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center space-x-2">
                <Copy className="w-3.5 h-3.5 text-[#858585]" />
                <span>Copy</span>
              </div>
              <span className="text-[10px] text-[#858585]">Ctrl+C</span>
            </button>
          </>
        )}

        <button
          disabled={!clipboard}
          onClick={() => {
            if (clipboard) {
              onClose();
              onPaste(parentDirPath);
            }
          }}
          className={`w-full flex items-center justify-between px-3 py-1.5 transition-colors text-left ${
            clipboard
              ? 'hover:bg-[#007acc] hover:text-white cursor-pointer'
              : 'opacity-40 cursor-not-allowed'
          }`}
        >
          <div className="flex items-center space-x-2">
            <ClipboardPaste className="w-3.5 h-3.5 text-[#98c379]" />
            <span>Paste</span>
          </div>
          <span className="text-[10px] text-[#858585]">Ctrl+V</span>
        </button>

        {targetItem && <div className="border-b border-[#3c3c3c] my-1" />}

        {/* 3. Rename, Duplicate, Delete */}
        {targetItem && (
          <>
            <button
              onClick={() => {
                onClose();
                onRename(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center space-x-2">
                <Pencil className="w-3.5 h-3.5 text-[#858585]" />
                <span>Rename</span>
              </div>
              <span className="text-[10px] text-[#858585]">F2</span>
            </button>

            {targetItem.isOther && (
              <button
                onClick={() => {
                  onClose();
                  onDuplicate(targetItem);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center space-x-2">
                  <Copy className="w-3.5 h-3.5 text-[#858585]" />
                  <span>Duplicate</span>
                </div>
              </button>
            )}

            <button
              onClick={() => {
                onClose();
                onDelete(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#d9534f] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
            >
              <div className="flex items-center space-x-2">
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </div>
              <span className="text-[10px] opacity-70">Del</span>
            </button>
          </>
        )}

        {targetItem && <div className="border-b border-[#3c3c3c] my-1" />}

        {/* 4. Path & Agent shortcuts */}
        {targetItem && (
          <>
            <button
              onClick={() => {
                onClose();
                onCopyPath(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <div className="flex items-center space-x-2">
                <Link className="w-3.5 h-3.5 text-[#858585]" />
                <span>Copy Relative Path</span>
              </div>
            </button>

            <button
              onClick={() => {
                onClose();
                onAskAgent(targetItem);
              }}
              className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#4ec9b0]"
            >
              <div className="flex items-center space-x-2">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Ask Agent about File</span>
              </div>
            </button>
          </>
        )}
      </div>
    </>
  );
};
