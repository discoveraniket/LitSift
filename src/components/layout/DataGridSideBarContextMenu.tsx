import React, { useEffect, useRef } from 'react';
import {
  FileSpreadsheet,
  FolderOpen,
  Pencil,
  Copy,
  Trash2,
  Plus,
  Files,
  Target,
} from 'lucide-react';
import { WorkspaceFile } from '../../types/layout';

export interface DataGridSideBarContextMenuPosition {
  x: number;
  y: number;
  targetFile: WorkspaceFile | null;
}

interface DataGridSideBarContextMenuProps {
  position: DataGridSideBarContextMenuPosition;
  onClose: () => void;
  onOpenTable: (file: WorkspaceFile) => void;
  onSetExtractionTarget?: (file: WorkspaceFile) => void;
  onRevealInExplorer?: (file: WorkspaceFile | null) => void;
  onRenameTable?: (file: WorkspaceFile) => void;
  onDuplicateTable?: (file: WorkspaceFile) => void;
  onCopyPath?: (file: WorkspaceFile) => void;
  onDeleteTable?: (file: WorkspaceFile) => void;
  onCreateNewTable: () => void;
}

export const DataGridSideBarContextMenu: React.FC<DataGridSideBarContextMenuProps> = ({
  position,
  onClose,
  onOpenTable,
  onSetExtractionTarget,
  onRevealInExplorer,
  onRenameTable,
  onDuplicateTable,
  onCopyPath,
  onDeleteTable,
  onCreateNewTable,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const { x, y, targetFile } = position;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const safeX = Math.max(10, Math.min(x, window.innerWidth - 220));
  const safeY = Math.max(10, Math.min(y, window.innerHeight - 260));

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
        className="fixed z-50 w-52 bg-[#252526] border border-[#454545] rounded-md shadow-2xl py-1 text-xs select-none text-[#cccccc] animate-in fade-in zoom-in-95 duration-75 font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {targetFile ? (
          <>
            <button
              onClick={() => {
                onClose();
                onOpenTable(targetFile);
              }}
              className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 mr-2 text-[#98c379]" />
              <span>Open Table</span>
            </button>

            {onSetExtractionTarget && (
              <button
                onClick={() => {
                  onClose();
                  onSetExtractionTarget(targetFile);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Target className="w-3.5 h-3.5 mr-2 text-[#4ec9b0]" />
                <span>Set as Extraction Target</span>
              </button>
            )}

            {onRevealInExplorer && (
              <button
                onClick={() => {
                  onClose();
                  onRevealInExplorer(targetFile);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <FolderOpen className="w-3.5 h-3.5 mr-2 text-[#e5c07b]" />
                <span>Reveal in File Explorer</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            {onRenameTable && (
              <button
                onClick={() => {
                  onClose();
                  onRenameTable(targetFile);
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <div className="flex items-center">
                  <Pencil className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                  <span>Rename</span>
                </div>
                <span className="text-[10px] text-[#858585]">F2</span>
              </button>
            )}

            {onDuplicateTable && (
              <button
                onClick={() => {
                  onClose();
                  onDuplicateTable(targetFile);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Files className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                <span>Duplicate</span>
              </button>
            )}

            {onCopyPath && (
              <button
                onClick={() => {
                  onClose();
                  onCopyPath(targetFile);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <Copy className="w-3.5 h-3.5 mr-2 text-[#858585]" />
                <span>Copy Path</span>
              </button>
            )}

            <div className="h-[1px] bg-[#3c3c3c] my-1" />

            <button
              onClick={() => {
                onClose();
                onCreateNewTable();
              }}
              className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <Plus className="w-3.5 h-3.5 mr-2 text-[#858585]" />
              <span>New Table</span>
            </button>

            {onDeleteTable && (
              <>
                <div className="h-[1px] bg-[#3c3c3c] my-1" />
                <button
                  onClick={() => {
                    onClose();
                    onDeleteTable(targetFile);
                  }}
                  className="w-full flex items-center justify-between px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left text-[#f87171]"
                >
                  <div className="flex items-center">
                    <Trash2 className="w-3.5 h-3.5 mr-2" />
                    <span>Delete Table</span>
                  </div>
                  <span className="text-[10px] opacity-70">Del</span>
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <button
              onClick={() => {
                onClose();
                onCreateNewTable();
              }}
              className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
            >
              <Plus className="w-3.5 h-3.5 mr-2 text-[#858585]" />
              <span>New Table</span>
            </button>

            {onRevealInExplorer && (
              <button
                onClick={() => {
                  onClose();
                  onRevealInExplorer(null);
                }}
                className="w-full flex items-center px-3 py-1.5 hover:bg-[#007acc] hover:text-white transition-colors cursor-pointer text-left"
              >
                <FolderOpen className="w-3.5 h-3.5 mr-2 text-[#e5c07b]" />
                <span>Reveal in File Explorer</span>
              </button>
            )}
          </>
        )}
      </div>
    </>
  );
};
