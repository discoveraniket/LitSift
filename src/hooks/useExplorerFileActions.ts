import type React from 'react';
import { useState } from 'react';
import type { WorkspaceFile, WorkspaceFolder } from '../types/layout';
import type { UnifiedPaperItem } from '../utils/paperReaderUtils';
import {
  createWorkspaceFile,
  createWorkspaceFolder,
  deletePaperWithCascade,
  deleteWorkspaceFileOrFolder,
  normalizeWorkspacePath,
  readBlobFileHandle,
} from '../services/fileSystemService';
import { removePaperTriageEntries } from '../services/paperTriageService';
import { removePaperOnlineMetadata } from '../services/doiMetadataService';
import { revealInSystemExplorer } from '../services/systemExplorerService';
import { getItemTriageKey, type usePaperTriage } from './usePaperTriage';

export interface ExplorerClipboard {
  operation: 'cut' | 'copy';
  item: UnifiedPaperItem;
  file: WorkspaceFile;
}

export interface ExplorerContextMenuPosition {
  x: number;
  y: number;
  targetItem: UnifiedPaperItem | null;
  parentDirPath: string;
}

export interface UseExplorerFileActionsOptions {
  workspaceFolder: WorkspaceFolder | null;
  unifiedItems: UnifiedPaperItem[];
  triage: ReturnType<typeof usePaperTriage>;
  onOpenFile?: (file: WorkspaceFile, options?: { asText?: boolean }) => void;
  onRenameFile?: (file: WorkspaceFile, newName: string) => Promise<void>;
  onRefreshFolder?: () => void;
}

export function useExplorerFileActions({
  workspaceFolder,
  unifiedItems,
  triage,
  onOpenFile,
  onRenameFile,
  onRefreshFolder,
}: UseExplorerFileActionsOptions) {
  const [contextMenu, setContextMenu] =
    useState<ExplorerContextMenuPosition | null>(null);
  const [clipboard, setClipboard] = useState<ExplorerClipboard | null>(null);
  const [_cutItemKey, setCutItemKey] = useState<string | null>(null);
  const [creatingItem, setCreatingItem] = useState<{
    type: 'file' | 'folder';
    parentDirPath: string;
  } | null>(null);
  const [newItemDraft, setNewItemDraft] = useState('');
  const [editingFileKey, setEditingFileKey] = useState<string | null>(null);
  const [fileRenameDraft, setFileRenameDraft] = useState('');
  const [paperToDelete, setPaperToDelete] = useState<UnifiedPaperItem | null>(
    null,
  );

  const handleSaveItemRename = async (item: UnifiedPaperItem) => {
    const trimmed = fileRenameDraft.trim();
    if (trimmed && trimmed !== item.title && onRenameFile) {
      const targetFile = item.pdfFile || item.mdFile || item.rawFile;
      if (targetFile) {
        await onRenameFile(targetFile, trimmed);
      }
    }
    setEditingFileKey(null);
  };

  const handleContextMenu = (
    e: React.MouseEvent,
    item: UnifiedPaperItem | null,
  ) => {
    e.preventDefault();
    e.stopPropagation();

    let parentDir = '';
    if (item) {
      const rawPath =
        item.rawFile?.path || item.pdfFile?.path || item.mdFile?.path || '';
      if (item.rawFile?.isDir) {
        parentDir = rawPath || item.title;
      } else {
        const parts = rawPath.replace(/\\/g, '/').split('/');
        parts.pop();
        parentDir = parts.join('/');
      }
    }

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      targetItem: item,
      parentDirPath: parentDir,
    });
  };

  const handleStartCreate = (
    type: 'file' | 'folder',
    parentDirPath: string,
  ) => {
    setCreatingItem({ type, parentDirPath });
    setNewItemDraft('');
  };

  const handleSaveCreate = async () => {
    const trimmed = newItemDraft.trim();
    if (!trimmed || !workspaceFolder?.handle) {
      setCreatingItem(null);
      setNewItemDraft('');
      return;
    }

    try {
      const targetPath = creatingItem?.parentDirPath
        ? `${creatingItem.parentDirPath}/${trimmed}`
        : trimmed;
      if (creatingItem?.type === 'file') {
        const res = await createWorkspaceFile(
          workspaceFolder.handle,
          targetPath,
          '',
          { defaultExtension: '.txt' },
        );
        if (res.handle && onOpenFile) {
          onOpenFile({
            name: res.name,
            path: res.relativePath,
            handle: res.handle,
          });
        }
      } else {
        await createWorkspaceFolder(workspaceFolder.handle, targetPath);
      }
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to create file/folder:', err);
    } finally {
      setCreatingItem(null);
      setNewItemDraft('');
    }
  };

  const handleCut = (item: UnifiedPaperItem) => {
    const targetFile = item.rawFile || item.pdfFile || item.mdFile;
    if (!targetFile) return;
    setClipboard({ operation: 'cut', item, file: targetFile });
    setCutItemKey(item.fileBase || item.id);
  };

  const handleCopy = (item: UnifiedPaperItem) => {
    const targetFile = item.rawFile || item.pdfFile || item.mdFile;
    if (!targetFile) return;
    setClipboard({ operation: 'copy', item, file: targetFile });
    setCutItemKey(null);
  };

  const handlePaste = async (targetParentDirPath: string) => {
    if (!clipboard || !workspaceFolder?.handle) return;
    const srcFile = clipboard.file;
    if (!srcFile.handle || srcFile.handle.kind !== 'file') return;

    try {
      const srcName = srcFile.name;
      const targetPath = targetParentDirPath
        ? `${targetParentDirPath}/${srcName}`
        : srcName;

      const fileData = await readBlobFileHandle(
        srcFile.handle as FileSystemFileHandle,
      );
      const content = await fileData.text();
      await createWorkspaceFile(workspaceFolder.handle, targetPath, content);

      if (clipboard.operation === 'cut') {
        await deleteWorkspaceFileOrFolder(
          workspaceFolder.handle,
          srcFile.path || srcFile.name,
        );
        setClipboard(null);
        setCutItemKey(null);
      }
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to paste item:', err);
    }
  };

  const handleStartRenameItem = (item: UnifiedPaperItem) => {
    setEditingFileKey(item.fileBase);
    setFileRenameDraft(item.title);
  };

  const handleDuplicate = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    const targetFile = item.rawFile || item.mdFile || item.pdfFile;
    if (!targetFile || !targetFile.handle || targetFile.handle.kind !== 'file')
      return;

    try {
      const name = targetFile.name;
      const dotIdx = name.lastIndexOf('.');
      const baseName = dotIdx !== -1 ? name.slice(0, dotIdx) : name;
      const ext = dotIdx !== -1 ? name.slice(dotIdx) : '';
      const newName = `${baseName}_copy${ext}`;

      const rawPath = targetFile.path || targetFile.name;
      const parts = rawPath.replace(/\\/g, '/').split('/');
      parts.pop();
      const parentDir = parts.join('/');
      const destPath = parentDir ? `${parentDir}/${newName}` : newName;

      const file = await readBlobFileHandle(
        targetFile.handle as FileSystemFileHandle,
      );
      const text = await file.text();
      await createWorkspaceFile(workspaceFolder.handle, destPath, text);
      onRefreshFolder?.();
    } catch (err) {
      console.error('Failed to duplicate file:', err);
    }
  };

  const collectFolderDescendantCleanup = (folderPath: string) => {
    const prefix = `${normalizeWorkspacePath(folderPath).toLowerCase()}/`;
    const descendantPapers: UnifiedPaperItem[] = [];
    const descendantKeys: string[] = [];
    for (const candidate of unifiedItems) {
      const paths = [
        candidate.rawFile?.path,
        candidate.pdfFile?.path,
        candidate.mdFile?.path,
      ]
        .filter((p): p is string => Boolean(p))
        .map((p) => normalizeWorkspacePath(p).toLowerCase());
      if (paths.some((p) => p.startsWith(prefix))) {
        descendantKeys.push(getItemTriageKey(candidate), candidate.fileBase);
        if (!candidate.isOther) descendantPapers.push(candidate);
      }
    }
    return { descendantPapers, descendantKeys };
  };

  const permanentlyDeleteSingleNonPaper = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return false;
    const wsId = workspaceFolder.id || 'default_ws';
    const targetPath = normalizeWorkspacePath(item.rawFile?.path || item.title);
    const isDir = Boolean(item.rawFile?.isDir);
    const triageKey = getItemTriageKey(item);
    const { descendantPapers, descendantKeys } = isDir
      ? collectFolderDescendantCleanup(targetPath)
      : { descendantPapers: [], descendantKeys: [] };

    await deleteWorkspaceFileOrFolder(workspaceFolder.handle, targetPath, {
      recursive: true,
      requestPermission: true,
      isDir,
      source: 'user',
    });

    for (const paper of descendantPapers) {
      const knownPaths = [paper.pdfFile?.path, paper.mdFile?.path].filter(
        (p): p is string => Boolean(p),
      );
      await deletePaperWithCascade(
        workspaceFolder.handle,
        paper.pdfFile?.path || paper.mdFile?.path || paper.fileBase,
        { knownPaths, requestPermission: false },
      ).catch(() => null);
      await removePaperOnlineMetadata(wsId, [paper.fileBase]);
    }

    const keysToPurge = [triageKey, item.fileBase, ...descendantKeys];
    await removePaperTriageEntries(wsId, keysToPurge, workspaceFolder.handle);
    return true;
  };

  const handleDeleteItem = async (item: UnifiedPaperItem) => {
    if (!workspaceFolder?.handle) return;
    const triageKey = getItemTriageKey(item);
    const isAlreadyInDeleted = triage.categorized.deleted.some(
      (p) => getItemTriageKey(p) === triageKey,
    );

    if (isAlreadyInDeleted) {
      if (!item.isOther) {
        setPaperToDelete(item);
      } else {
        const isDir = Boolean(item.rawFile?.isDir);
        const promptMsg = isDir
          ? `Permanently delete folder "${item.title}" and all its contents from disk?`
          : `Permanently delete "${item.title}" from disk? Extracted rows in the Data Grid are preserved.`;
        const isConfirmed = window.confirm(promptMsg);
        if (isConfirmed) {
          try {
            await permanentlyDeleteSingleNonPaper(item);
            onRefreshFolder?.();
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('Failed to delete file/folder:', err);
            window.alert(`Could not delete "${item.title}": ${msg}`);
          }
        }
      }
    } else {
      await triage.handleMoveToStatus([triageKey], 'deleted');
    }
  };

  const handlePermanentDeleteSelection = async (selectedKeys: string[]) => {
    if (!workspaceFolder?.handle || selectedKeys.length === 0) return;
    const wsId = workspaceFolder.id || 'default_ws';

    if (selectedKeys.length === 1) {
      const target = unifiedItems.find(
        (item) => getItemTriageKey(item) === selectedKeys[0],
      );
      if (target) {
        await handleDeleteItem(target);
      }
      return;
    }

    const confirmed = window.confirm(
      `Permanently delete ${selectedKeys.length} selected items from disk? Extracted rows in the Data Grid are preserved.`,
    );
    if (!confirmed) return;

    const failed: string[] = [];
    for (const key of selectedKeys) {
      const target = unifiedItems.find(
        (item) => getItemTriageKey(item) === key,
      );
      if (!target) continue;
      try {
        if (target.isOther) {
          await permanentlyDeleteSingleNonPaper(target);
        } else {
          const knownPaths = [target.pdfFile?.path, target.mdFile?.path].filter(
            (p): p is string => Boolean(p),
          );
          const targetPath =
            target.pdfFile?.path || target.mdFile?.path || target.title;
          const res = await deletePaperWithCascade(
            workspaceFolder.handle,
            targetPath,
            { knownPaths, requestPermission: true },
          );
          if (!res.success) {
            failed.push(`${target.title}: ${res.error || 'Delete failed'}`);
            continue;
          }
          await removePaperTriageEntries(
            wsId,
            [target.fileBase, ...(res.removedTriageKeys || [])],
            workspaceFolder.handle,
          );
          await removePaperOnlineMetadata(wsId, [
            target.fileBase,
            ...(res.removedTriageKeys || []),
          ]);
          window.dispatchEvent(
            new CustomEvent('litsift-paper-deleted', {
              detail: { fileBase: target.fileBase, permanent: true },
            }),
          );
        }
      } catch (err) {
        failed.push(
          `${target.title}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (failed.length > 0) {
      window.alert(`Some items could not be deleted:\n\n${failed.join('\n')}`);
    }

    triage.clearSelection();
    onRefreshFolder?.();
  };

  const handleConfirmDeletePaper = async () => {
    if (!workspaceFolder?.handle || !paperToDelete) return;
    const wsId = workspaceFolder.id || 'default_ws';
    const knownPaths = [
      paperToDelete.pdfFile?.path,
      paperToDelete.mdFile?.path,
    ].filter((p): p is string => Boolean(p));
    const targetPath =
      paperToDelete.pdfFile?.path ||
      paperToDelete.mdFile?.path ||
      paperToDelete.title;

    const res = await deletePaperWithCascade(
      workspaceFolder.handle,
      targetPath,
      { knownPaths, requestPermission: true },
    );

    if (!res.success) {
      throw new Error(
        res.error ||
          `Failed to delete files for "${paperToDelete.title}" from disk.`,
      );
    }

    const keysToPurge = [
      paperToDelete.fileBase,
      ...(res.removedTriageKeys || []),
    ];
    await removePaperTriageEntries(wsId, keysToPurge, workspaceFolder.handle);
    await removePaperOnlineMetadata(wsId, keysToPurge);

    window.dispatchEvent(
      new CustomEvent('litsift-paper-deleted', {
        detail: { fileBase: paperToDelete.fileBase, permanent: true },
      }),
    );
    setPaperToDelete(null);
    onRefreshFolder?.();
  };

  const handleCopyPath = (item: UnifiedPaperItem) => {
    const targetPath =
      item.rawFile?.path ||
      item.pdfFile?.path ||
      item.mdFile?.path ||
      item.title;
    if (navigator?.clipboard?.writeText) {
      void navigator.clipboard.writeText(targetPath);
    }
  };

  const handleAskAgent = (item: UnifiedPaperItem) => {
    const targetPath =
      item.rawFile?.path ||
      item.pdfFile?.path ||
      item.mdFile?.path ||
      item.title;
    window.dispatchEvent(
      new CustomEvent('litsift-ask-agent-file', {
        detail: {
          fileName: item.title,
          path: targetPath,
          isPaper: !item.isOther,
        },
      }),
    );
  };

  const handleRevealInExplorer = (item?: UnifiedPaperItem | null) => {
    if (!workspaceFolder) return;
    const relPath =
      item?.rawFile?.path || item?.pdfFile?.path || item?.mdFile?.path;
    revealInSystemExplorer({
      folderName: workspaceFolder.name,
      relativePath: relPath,
      cachedPath: workspaceFolder.path,
    });
  };

  return {
    contextMenu,
    setContextMenu,
    clipboard,
    creatingItem,
    setCreatingItem,
    newItemDraft,
    setNewItemDraft,
    editingFileKey,
    setEditingFileKey,
    fileRenameDraft,
    setFileRenameDraft,
    paperToDelete,
    setPaperToDelete,
    handleSaveItemRename,
    handleContextMenu,
    handleStartCreate,
    handleSaveCreate,
    handleCut,
    handleCopy,
    handlePaste,
    handleStartRenameItem,
    handleDuplicate,
    handleDeleteItem,
    handlePermanentDeleteSelection,
    handleConfirmDeletePaper,
    handleCopyPath,
    handleAskAgent,
    handleRevealInExplorer,
  };
}
