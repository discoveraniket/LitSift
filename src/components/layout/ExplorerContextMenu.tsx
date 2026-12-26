import type React from 'react';
import type { PaperTriageStatus } from '../../services/paperTriageService';
import { buildExplorerContextMenuEntries } from '../../shell/menus';
import type { WorkspaceFile } from '../../types/layout';
import type { UnifiedPaperItem } from '../../utils/paperReaderUtils';
import { FloatingMenu } from './FloatingMenu';
import { MenuList } from './MenuList';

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
  onOpenAsText?: (targetItem: UnifiedPaperItem) => void;
  onOpenInDataGrid?: (targetItem: UnifiedPaperItem) => void;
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
  onOpenAsText,
  onOpenInDataGrid,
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
  const { x, y, targetItem, parentDirPath } = position;
  const targetFileName = targetItem?.rawFile?.name || targetItem?.title || '';
  const isTabular = /\.(csv|tsv|tab)$/i.test(targetFileName);

  const entries = buildExplorerContextMenuEntries({
    hasTarget: Boolean(targetItem),
    isPaper: Boolean(targetItem && !targetItem.isOther),
    isOther: Boolean(targetItem?.isOther),
    isTabular,
    hasClipboard: Boolean(clipboard),
    currentStatus,
    onOpenInDataGrid:
      targetItem && onOpenInDataGrid
        ? () => onOpenInDataGrid(targetItem)
        : undefined,
    onOpenAsText:
      targetItem && onOpenAsText ? () => onOpenAsText(targetItem) : undefined,
    onMoveToStatus:
      targetItem && onMoveToStatus
        ? (status) => onMoveToStatus(targetItem, status)
        : undefined,
    onRevealInExplorer: onRevealInExplorer
      ? () => onRevealInExplorer(targetItem)
      : undefined,
    onNewFile: () => onNewFile(parentDirPath),
    onNewFolder: () => onNewFolder(parentDirPath),
    onCut: () => targetItem && onCut(targetItem),
    onCopy: () => targetItem && onCopy(targetItem),
    onPaste: () => onPaste(parentDirPath),
    onRename: () => targetItem && onRename(targetItem),
    onDuplicate: () => targetItem && onDuplicate(targetItem),
    onDelete: () => targetItem && onDelete(targetItem),
    onCopyPath: () => targetItem && onCopyPath(targetItem),
    onAskAgent: () => targetItem && onAskAgent(targetItem),
  });

  return (
    <FloatingMenu
      isOpen
      anchorPoint={{ x, y }}
      backdrop
      autoFocusFirst
      onClose={onClose}
      onClick={(e) => e.stopPropagation()}
      ariaLabel="file context menu"
    >
      <MenuList entries={entries} onClose={onClose} />
    </FloatingMenu>
  );
};
