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
  Check,
  Clock,
  Inbox,
} from 'lucide-react';
import { UnifiedPaperItem } from '../../utils/paperReaderUtils';
import { WorkspaceFile } from '../../types/layout';
import { PaperTriageStatus } from '../../services/paperTriageService';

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
  currentStatus?: PaperTriageStatus;
  onMoveToStatus?: (item: UnifiedPaperItem, status: PaperTriageStatus) => void;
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
  currentStatus,
  onMoveToStatus,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { x, y, targetItem, parentDirPath } = position;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const safeX = Math.max(10, Math.min(x, window.innerWidth - 230));
  const safeY = Math.max(10, Math.min(y, window.innerHeight - 380));

  const isPaper = Boolean(targetItem && !targetItem.isOther);

  return (
    <>
      <div
        className="fixed inset-0 z-40 cursor-default"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />

      <div
        ref={menuRef}
        style={{ top: safeY, left: safeX }}
        className="fixed z-50 w-56 bg-[#252526] border border-[#454545] rounded-md shadow-2xl py-1 text-xs select-none text-[#cccccc] animate-in fade-in zoom-in-95 duration-75"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Triage Status Actions */}
        {isPaper && targetItem && onMoveToStatus && (
          <>
            {currentStatus !== 'done' && (
              <button
                onClick={() => {
                  onClose();
                  onMoveToStatus(targetItem, 'done');
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#4caf50]"
              >
                <div className="flex items-center space-x-2">
                  <Check className="w-3.5 h-3.5" />
                  <span>Mark as Done</span>
                </div>
                <span className="text-[10px] opacity-70">D</span>
              </button>
            )}

            {currentStatus !== 'review' && (
              <button
                onClick={() => {
                  onClose();
                  onMoveToStatus(targetItem, 'review');
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f59e0b]"
              >
                <div className="flex items-center space-x-2">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Mark for Review</span>
                </div>
                <span className="text-[10px] opacity-70">R</span>
              </button>
            )}

            {currentStatus !== 'pending' && (
              <button
                onClick={() => {
                  onClose();
                  onMoveToStatus(targetItem, 'pending');
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#38bdf8]"
              >
                <div className="flex items-center space-x-2">
                  <Inbox className="w-3.5 h-3.5" />
                  <span>Move to Pending</span>
                </div>
                <span className="text-[10px] opacity-70">P</span>
              </button>
            )}

            {currentStatus !== 'deleted' && (
              <button
                onClick={() => {
                  onClose();
                  onMoveToStatus(targetItem, 'deleted');
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
              >
                <div className="flex items-center space-x-2">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Move to Deleted</span>
                </div>
                <span className="text-[10px] opacity-70">Del</span>
              </button>
            )}

            <div className="border-b border-[#3c3c3c] my-1" />
          </>
        )}

        {/* Reveal in File Explorer */}
        {onRevealInExplorer && (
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
        )}

        {/* New File & New Folder */}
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

        {/* Cut, Copy, Paste */}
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
            clipboard ? 'hover:bg-[#007acc] hover:text-white cursor-pointer' : 'opacity-40 cursor-not-allowed'
          }`}
        >
          <div className="flex items-center space-x-2">
            <ClipboardPaste className="w-3.5 h-3.5 text-[#98c379]" />
            <span>Paste</span>
          </div>
          <span className="text-[10px] text-[#858585]">Ctrl+V</span>
        </button>

        {targetItem && <div className="border-b border-[#3c3c3c] my-1" />}

        {/* Rename & Hard Delete */}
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

            {/* In Deleted section or non-paper file: Hard delete */}
            {(currentStatus === 'deleted' || targetItem.isOther) && (
              <button
                onClick={() => {
                  onClose();
                  onDelete(targetItem);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#d9534f] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
              >
                <div className="flex items-center space-x-2">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{currentStatus === 'deleted' ? 'Permanently Delete from Disk' : 'Delete'}</span>
                </div>
                <span className="text-[10px] opacity-70">Shift+Del</span>
              </button>
            )}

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
