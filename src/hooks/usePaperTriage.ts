import type React from 'react';
import { useState, useEffect, useMemo, useCallback } from 'react';
import type { UnifiedPaperItem } from '../utils/paperReaderUtils';
import type { WorkspaceFile } from '../types/layout';
import {
  type PaperTriageStatus,
  initWorkspaceTriage,
  batchSetPaperStatus,
  undoLastAction,
  redoLastAction,
} from '../services/paperTriageService';
import {
  WORKSPACE_STATE_CLEARED_EVENT,
  WORKSPACE_STATE_RESTORED_EVENT,
} from '../services/workspaceStateService';
import { normalizeWorkspacePath } from '../services/workspaceAccessService';

/**
 * Returns the canonical triage key for a workspace item (VS Code URI-keying model):
 * - Non-paper files and folders use normalized relativePath (avoids bare filename collisions).
 * - Papers keep fileBase for compatibility with existing manifest/agent workflows.
 */
export function getItemTriageKey(item: UnifiedPaperItem): string {
  if (item.isOther && item.rawFile?.path) {
    return normalizeWorkspacePath(item.rawFile.path);
  }
  return item.fileBase;
}

/**
 * Checks whether an item is strictly nested inside any folder path in `prefixes`.
 */
export function isItemDescendantOfFolders(
  item: UnifiedPaperItem,
  folderPaths: string[],
): boolean {
  if (folderPaths.length === 0) return false;
  const itemPaths = [item.rawFile?.path, item.pdfFile?.path, item.mdFile?.path]
    .filter((p): p is string => Boolean(p))
    .map((p) => normalizeWorkspacePath(p).toLowerCase());

  if (itemPaths.length === 0) return false;

  for (const folder of folderPaths) {
    const prefix = `${normalizeWorkspacePath(folder).toLowerCase()}/`;
    if (itemPaths.some((p) => p.startsWith(prefix))) {
      return true;
    }
  }
  return false;
}

export interface UsePaperTriageProps {
  workspaceId?: string;
  dirHandle?: FileSystemDirectoryHandle;
  items: UnifiedPaperItem[];
  onOpenFile?: (file: WorkspaceFile) => void;
}

export function usePaperTriage({
  workspaceId = 'default_ws',
  dirHandle,
  items,
  onOpenFile,
}: UsePaperTriageProps) {
  // Single-expanded accordion: only one section open at a time
  const [activeSection, setActiveSection] =
    useState<PaperTriageStatus>('pending');
  const [triageMap, setTriageMap] = useState<Record<string, PaperTriageStatus>>(
    {},
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [undoToast, setUndoToast] = useState<{
    message: string;
    timestamp: number;
  } | null>(null);

  // Initialize and subscribe to triage updates
  useEffect(() => {
    let isMounted = true;
    initWorkspaceTriage(workspaceId, dirHandle).then((statuses) => {
      if (isMounted) setTriageMap(statuses);
    });

    const handleTriageUpdated = (e: Event) => {
      const custom = e as CustomEvent<{
        workspaceId: string;
        changes: Array<{ fileBase: string; newStatus: PaperTriageStatus }>;
        removedFileBases?: string[];
      }>;
      if (custom.detail?.workspaceId === workspaceId) {
        setTriageMap((prev) => {
          const next = { ...prev };
          for (const removed of custom.detail.removedFileBases || []) {
            delete next[removed];
          }
          for (const change of custom.detail.changes || []) {
            next[change.fileBase] = change.newStatus;
          }
          return next;
        });
      }
    };

    const handleWorkspaceCleared = () => {
      setTriageMap({});
      setSelectedIds(new Set());
      setLastSelectedId(null);
    };

    const handleWorkspaceRestored = (e: Event) => {
      const state = (
        e as CustomEvent<{ triage?: Record<string, PaperTriageStatus> }>
      ).detail;
      setTriageMap(state?.triage ? { ...state.triage } : {});
      setSelectedIds(new Set());
      setLastSelectedId(null);
    };

    window.addEventListener('litsift-triage-updated', handleTriageUpdated);
    window.addEventListener(
      WORKSPACE_STATE_CLEARED_EVENT,
      handleWorkspaceCleared,
    );
    window.addEventListener(
      WORKSPACE_STATE_RESTORED_EVENT,
      handleWorkspaceRestored,
    );
    return () => {
      isMounted = false;
      window.removeEventListener('litsift-triage-updated', handleTriageUpdated);
      window.removeEventListener(
        WORKSPACE_STATE_CLEARED_EVENT,
        handleWorkspaceCleared,
      );
      window.removeEventListener(
        WORKSPACE_STATE_RESTORED_EVENT,
        handleWorkspaceRestored,
      );
    };
  }, [workspaceId, dirHandle]);

  // Global Ctrl+Z / Ctrl+Y keyboard shortcuts for triage
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable
      )
        return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          redoLastAction(dirHandle);
        } else {
          e.preventDefault();
          undoLastAction(dirHandle);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoLastAction(dirHandle);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dirHandle]);

  // Auto-dismiss undo toast
  useEffect(() => {
    if (!undoToast) return;
    const timer = setTimeout(() => setUndoToast(null), 4000);
    return () => clearTimeout(timer);
  }, [undoToast]);

  // Categorize items into the 4 buckets (Pending, Done, Review, Deleted)
  // while hiding descendants of any folder currently placed in DELETED.
  const categorized = useMemo(() => {
    const resolveStatus = (item: UnifiedPaperItem): PaperTriageStatus => {
      const key = getItemTriageKey(item);
      if (triageMap[key]) return triageMap[key];
      // Legacy bare-name fallback for pre-existing non-paper entries
      if (item.isOther && triageMap[item.fileBase]) {
        return triageMap[item.fileBase];
      }
      return 'pending';
    };

    const deletedFolderPaths: string[] = [];
    for (const item of items) {
      if (item.isOther && item.rawFile?.isDir && item.rawFile.path) {
        if (resolveStatus(item) === 'deleted') {
          deletedFolderPaths.push(normalizeWorkspacePath(item.rawFile.path));
        }
      }
    }

    const pending: UnifiedPaperItem[] = [];
    const done: UnifiedPaperItem[] = [];
    const review: UnifiedPaperItem[] = [];
    const deleted: UnifiedPaperItem[] = [];

    for (const item of items) {
      // Atomic folder deletion: hide descendants while parent folder is in DELETED
      if (isItemDescendantOfFolders(item, deletedFolderPaths)) {
        continue;
      }

      const status = resolveStatus(item);
      if (status === 'done') done.push(item);
      else if (status === 'review') review.push(item);
      else if (status === 'deleted') deleted.push(item);
      else pending.push(item);
    }

    return { pending, done, review, deleted };
  }, [items, triageMap]);

  // Filter items by title or PMID in the active section
  const filterList = useCallback(
    (list: UnifiedPaperItem[]) => {
      if (!searchQuery.trim()) return list;
      const q = searchQuery.toLowerCase().trim();
      return list.filter((item) => {
        const titleMatch = item.title.toLowerCase().includes(q);
        const fileBaseMatch = item.fileBase.toLowerCase().includes(q);
        const pathMatch = (item.rawFile?.path || item.pdfFile?.path || '')
          .toLowerCase()
          .includes(q);
        return titleMatch || fileBaseMatch || pathMatch;
      });
    },
    [searchQuery],
  );

  // Toggle single-expanded accordion
  const toggleSection = useCallback((section: PaperTriageStatus) => {
    setActiveSection((prev) => (prev === section ? prev : section));
  }, []);

  // Multi-selection handling (Click, Ctrl-click, Shift-click)
  const handleItemSelect = useCallback(
    (
      e: React.MouseEvent,
      item: UnifiedPaperItem,
      sectionList: UnifiedPaperItem[],
    ) => {
      const isMulti = e.ctrlKey || e.metaKey;
      const isRange = e.shiftKey;

      if (isRange && lastSelectedId) {
        const idx1 = sectionList.findIndex(
          (i) => getItemTriageKey(i) === lastSelectedId,
        );
        const idx2 = sectionList.findIndex(
          (i) => getItemTriageKey(i) === getItemTriageKey(item),
        );
        if (idx1 !== -1 && idx2 !== -1) {
          const start = Math.min(idx1, idx2);
          const end = Math.max(idx1, idx2);
          const newSet = new Set(isMulti ? selectedIds : []);
          for (let i = start; i <= end; i++) {
            newSet.add(getItemTriageKey(sectionList[i]));
          }
          setSelectedIds(newSet);
          return;
        }
      }

      const key = getItemTriageKey(item);
      if (isMulti) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
        setLastSelectedId(key);
      } else {
        setSelectedIds(new Set([key]));
        setLastSelectedId(key);
      }
    },
    [lastSelectedId, selectedIds],
  );

  // Drag-and-drop operations
  const handleDragStart = useCallback(
    (e: React.DragEvent, item: UnifiedPaperItem) => {
      const key = getItemTriageKey(item);
      const targets = selectedIds.has(key) ? Array.from(selectedIds) : [key];
      e.dataTransfer.setData(
        'application/json',
        JSON.stringify({ fileBases: targets }),
      );
      e.dataTransfer.effectAllowed = 'move';
    },
    [selectedIds],
  );

  const handleMoveToStatus = useCallback(
    async (fileBases: string[], newStatus: PaperTriageStatus) => {
      if (fileBases.length === 0) return;
      const changes = await batchSetPaperStatus(
        workspaceId,
        fileBases,
        newStatus,
        dirHandle,
      );
      if (changes.length > 0) {
        setSelectedIds(new Set());
        setUndoToast({
          message: `Moved ${changes.length} paper${changes.length > 1 ? 's' : ''} to ${newStatus.toUpperCase()}`,
          timestamp: Date.now(),
        });
      }
    },
    [workspaceId, dirHandle],
  );

  const handleDropOnSection = useCallback(
    async (e: React.DragEvent, targetSection: PaperTriageStatus) => {
      e.preventDefault();
      try {
        const data = e.dataTransfer.getData('application/json');
        if (data) {
          const { fileBases } = JSON.parse(data);
          if (Array.isArray(fileBases)) {
            await handleMoveToStatus(fileBases, targetSection);
          }
        }
      } catch (err) {
        console.warn('Drop handling failed:', err);
      }
    },
    [handleMoveToStatus],
  );

  // Auto-advance to next paper in pending
  const advanceToNextPending = useCallback(
    (currentFileBase: string) => {
      const pending = categorized.pending;
      const curIdx = pending.findIndex((p) => p.fileBase === currentFileBase);
      const nextPaper =
        curIdx !== -1 && curIdx + 1 < pending.length
          ? pending[curIdx + 1]
          : pending[0];
      if (nextPaper && onOpenFile) {
        const file = nextPaper.pdfFile || nextPaper.mdFile || nextPaper.rawFile;
        if (file) onOpenFile(file);
      }
    },
    [categorized.pending, onOpenFile],
  );

  return {
    activeSection,
    toggleSection,
    categorized,
    filteredItems: {
      pending: filterList(categorized.pending),
      done: filterList(categorized.done),
      review: filterList(categorized.review),
      deleted: filterList(categorized.deleted),
    },
    selectedIds,
    setSelectedIds,
    clearSelection: () => setSelectedIds(new Set()),
    handleItemSelect,
    searchQuery,
    setSearchQuery,
    handleDragStart,
    handleDropOnSection,
    handleMoveToStatus,
    undoToast,
    dismissUndoToast: () => setUndoToast(null),
    handleUndo: () => undoLastAction(dirHandle),
    advanceToNextPending,
  };
}
