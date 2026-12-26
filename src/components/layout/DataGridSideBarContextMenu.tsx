import type React from 'react';
import { buildDataGridSideBarContextMenuEntries } from '../../shell/menus';
import type { WorkspaceFile } from '../../types/layout';
import { FloatingMenu } from './FloatingMenu';
import { MenuList } from './MenuList';

export interface DataGridSideBarContextMenuPosition {
  x: number;
  y: number;
  targetFile: WorkspaceFile | null;
}

interface DataGridSideBarContextMenuProps {
  position: DataGridSideBarContextMenuPosition;
  onClose: () => void;
  onOpenTable: (file: WorkspaceFile) => void;
  onOpenAsText?: (file: WorkspaceFile) => void;
  onSetExtractionTarget?: (file: WorkspaceFile) => void;
  onRevealInExplorer?: (file: WorkspaceFile | null) => void;
  onRenameTable?: (file: WorkspaceFile) => void;
  onDuplicateTable?: (file: WorkspaceFile) => void;
  onCopyPath?: (file: WorkspaceFile) => void;
  onDeleteTable?: (file: WorkspaceFile) => void;
  onCreateNewTable: () => void;
}

export const DataGridSideBarContextMenu: React.FC<
  DataGridSideBarContextMenuProps
> = ({
  position,
  onClose,
  onOpenTable,
  onOpenAsText,
  onSetExtractionTarget,
  onRevealInExplorer,
  onRenameTable,
  onDuplicateTable,
  onCopyPath,
  onDeleteTable,
  onCreateNewTable,
}) => {
  const { x, y, targetFile } = position;

  const entries = buildDataGridSideBarContextMenuEntries({
    hasTargetFile: Boolean(targetFile),
    onOpenTable: targetFile ? () => onOpenTable(targetFile) : undefined,
    onOpenAsText:
      targetFile && onOpenAsText ? () => onOpenAsText(targetFile) : undefined,
    onSetExtractionTarget:
      targetFile && onSetExtractionTarget
        ? () => onSetExtractionTarget(targetFile)
        : undefined,
    onRevealInExplorer: onRevealInExplorer
      ? () => onRevealInExplorer(targetFile)
      : undefined,
    onRenameTable:
      targetFile && onRenameTable ? () => onRenameTable(targetFile) : undefined,
    onDuplicateTable:
      targetFile && onDuplicateTable
        ? () => onDuplicateTable(targetFile)
        : undefined,
    onCopyPath:
      targetFile && onCopyPath ? () => onCopyPath(targetFile) : undefined,
    onDeleteTable:
      targetFile && onDeleteTable ? () => onDeleteTable(targetFile) : undefined,
    onCreateNewTable,
  });

  return (
    <FloatingMenu
      isOpen
      anchorPoint={{ x, y }}
      backdrop
      autoFocusFirst
      onClose={onClose}
      onClick={(e) => e.stopPropagation()}
      ariaLabel="table context menu"
    >
      <MenuList entries={entries} onClose={onClose} />
    </FloatingMenu>
  );
};
