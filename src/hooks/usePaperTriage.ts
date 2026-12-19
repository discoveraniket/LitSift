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
      }>;
      if (custom.detail?.workspaceId === workspaceId) {
        setTriageMap((prev) => {
          const next = { ...prev };
          for (const change of custom.detail.changes || []) {
            next[change.fileBase] = change.newStatus;
          }
          return next;
        });
      }
    };

    window.addEventListener('litsift-triage-updated', handleTriageUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('litsift-triage-updated', handleTriageUpdated);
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
  const categorized = useMemo(() => {
    const pending: UnifiedPaperItem[] = [];
    const done: UnifiedPaperItem[] = [];
    const review: UnifiedPaperItem[] = [];
    const deleted: UnifiedPaperItem[] = [];

    for (const item of items) {
      const status = triageMap[item.fileBase] || 'pending';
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
          (i) => i.fileBase === lastSelectedId,
        );
        const idx2 = sectionList.findIndex((i) => i.fileBase === item.fileBase);
        if (idx1 !== -1 && idx2 !== -1) {
          const start = Math.min(idx1, idx2);
          const end = Math.max(idx1, idx2);
          const newSet = new Set(isMulti ? selectedIds : []);
          for (let i = start; i <= end; i++) {
            newSet.add(sectionList[i].fileBase);
          }
          setSelectedIds(newSet);
          return;
        }
      }

      if (isMulti) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(item.fileBase)) next.delete(item.fileBase);
          else next.add(item.fileBase);
          return next;
        });
        setLastSelectedId(item.fileBase);
      } else {
        setSelectedIds(new Set([item.fileBase]));
        setLastSelectedId(item.fileBase);
      }
    },
    [lastSelectedId, selectedIds],
  );

  // Drag-and-drop operations
  const handleDragStart = useCallback(
    (e: React.DragEvent, item: UnifiedPaperItem) => {
      const targets = selectedIds.has(item.fileBase)
        ? Array.from(selectedIds)
        : [item.fileBase];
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
