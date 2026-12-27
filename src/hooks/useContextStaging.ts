/**
 * Hook for Managing Ambient Context Pointers & Staged Attachments.
 * Keeps Layer 2 & Layer 3 context state synchronized with active tab, grid, and model tier,
 * decoupled from UI widgets so Phase B prompt-bar chips bind cleanly onto this state.
 */

import { useState, useEffect, useCallback } from 'react';
import type { ResolvedModelTarget } from '../types/agent';
import type { ChatMessage, TimelineTurn } from '../types/chat';
import type {
  AmbientContextSnapshot,
  BuiltTurnContext,
  ContextAttachmentMode,
  ContextStagingOverride,
  ManualContextItem,
  StagedContextItem,
  TurnAttachmentRecord,
} from '../types/context';
import type { ToolExecutionContext } from '../agent/tools/registry';
import { EVENT_NAME as GRID_STATE_CHANGE_EVENT } from '../services/gridStateService';
import {
  readOrCreateWorkspaceManifest,
  scanWorkspaceFiles,
} from '../services/fileSystemService';
import { getPaperFileBase } from '../utils/paperReaderUtils';
import {
  collectAmbientSnapshot,
  computeStagedItems,
  estimateActivePaperAttachmentTokens,
  estimateWorkspaceFileTokens,
  isAutoAttachableTabFile,
} from '../services/context/contextSnapshotService';
import { assembleTurnContext } from '../services/context/contextAssembler';
import { ACTIVE_TAB_CHANGE_EVENT } from '../agent/tools/uiTools';

export interface UseContextStagingOptions {
  toolContext?: ToolExecutionContext;
  modelTarget: ResolvedModelTarget;
}

export function useContextStaging({
  toolContext,
  modelTarget,
}: UseContextStagingOptions) {
  const [snapshot, setSnapshot] = useState<AmbientContextSnapshot>({
    workspaceOpen: false,
  });
  const [overrides, setOverrides] = useState<
    Record<string, ContextStagingOverride>
  >({});
  const [manualItems, setManualItems] = useState<ManualContextItem[]>([]);
  const [availableItems, setAvailableItems] = useState<ManualContextItem[]>([]);
  const [paperTokenEstimate, setPaperTokenEstimate] = useState(0);
  const [fileTokenEstimateValue, setFileTokenEstimate] = useState(0);

  const refreshSnapshot = useCallback(async () => {
    const nextSnapshot = await collectAmbientSnapshot({
      workspaceDirHandle: toolContext?.workspaceDirHandle,
      workspaceId: toolContext?.workspaceId,
      activePaperContext: toolContext?.activePaperContext,
    });
    setSnapshot(nextSnapshot);

    const activePaperId = nextSnapshot.activePaper?.fileBase
      ? `paper:${nextSnapshot.activePaper.fileBase}`
      : undefined;
    const isPaperFull =
      modelTarget.tier === 'frontier' ||
      (activePaperId ? overrides[activePaperId]?.mode === 'full' : false);

    if (nextSnapshot.activePaper?.fileBase && isPaperFull) {
      const est = await estimateActivePaperAttachmentTokens(
        toolContext?.workspaceDirHandle,
        nextSnapshot.activePaper.fileBase,
        modelTarget.provider,
      );
      setPaperTokenEstimate(est);
    } else {
      setPaperTokenEstimate(0);
    }

    if (toolContext?.workspaceDirHandle) {
      try {
        const [manifest, scanned] = await Promise.all([
          readOrCreateWorkspaceManifest(toolContext.workspaceDirHandle),
          scanWorkspaceFiles(toolContext.workspaceDirHandle),
        ]);
        const candidates: ManualContextItem[] = [];
        for (const p of Object.values(manifest.papers || {})) {
          const base = p.pdfPath ? getPaperFileBase(p.pdfPath) : p.id;
          candidates.push({
            id: `paper:${base}`,
            kind: 'paper',
            label: p.title || base,
            fileBase: base,
            doi: p.doi,
          });
        }
        const attachableExts = new Set(['md', 'txt', 'csv', 'tsv']);
        for (const f of scanned) {
          if (
            f.kind !== 'file' ||
            !f.extension ||
            !attachableExts.has(f.extension)
          )
            continue;
          candidates.push({
            id: `file:${f.relativePath}`,
            kind: 'file',
            label: f.relativePath,
            filePath: f.relativePath,
          });
        }
        setAvailableItems(candidates);
      } catch {
        setAvailableItems([]);
      }
    } else {
      setAvailableItems([]);
    }
  }, [
    toolContext?.workspaceDirHandle,
    toolContext?.workspaceId,
    toolContext?.activePaperContext,
    modelTarget.tier,
    modelTarget.provider,
    overrides,
  ]);

  useEffect(() => {
    void refreshSnapshot();
  }, [refreshSnapshot]);

  useEffect(() => {
    const handleRefresh = () => {
      void refreshSnapshot();
    };
    window.addEventListener(GRID_STATE_CHANGE_EVENT, handleRefresh);
    window.addEventListener('litsift-workspace-file-changed', handleRefresh);
    window.addEventListener(ACTIVE_TAB_CHANGE_EVENT, handleRefresh);
    return () => {
      window.removeEventListener(GRID_STATE_CHANGE_EVENT, handleRefresh);
      window.removeEventListener(
        'litsift-workspace-file-changed',
        handleRefresh,
      );
      window.removeEventListener(ACTIVE_TAB_CHANGE_EVENT, handleRefresh);
    };
  }, [refreshSnapshot]);

  useEffect(() => {
    let cancelled = false;
    const computeEstimate = async () => {
      if (
        !snapshot.activePaper &&
        isAutoAttachableTabFile(snapshot.activeTab) &&
        snapshot.activeTab?.filePath
      ) {
        const est = await estimateWorkspaceFileTokens(
          toolContext?.workspaceDirHandle,
          snapshot.activeTab.filePath,
        );
        if (!cancelled) setFileTokenEstimate(est);
      } else if (!cancelled) {
        setFileTokenEstimate(0);
      }
    };
    void computeEstimate();
    return () => {
      cancelled = true;
    };
  }, [
    snapshot.activePaper,
    snapshot.activeTab,
    toolContext?.workspaceDirHandle,
  ]);

  const fileTokenEstimate = fileTokenEstimateValue;
  const stagedItems: StagedContextItem[] = computeStagedItems(
    snapshot,
    modelTarget,
    overrides,
    paperTokenEstimate,
    manualItems,
    fileTokenEstimate,
  );

  const setItemExcluded = useCallback(
    (itemId: string, excluded: boolean) => {
      if (manualItems.some((m) => m.id === itemId) && excluded) {
        setManualItems((prev) => prev.filter((m) => m.id !== itemId));
        return;
      }
      setOverrides((prev) => ({
        ...prev,
        [itemId]: { ...prev[itemId], excluded },
      }));
    },
    [manualItems],
  );

  const setItemMode = useCallback(
    (itemId: string, mode: ContextAttachmentMode) => {
      setOverrides((prev) => ({
        ...prev,
        [itemId]: {
          ...prev[itemId],
          mode,
          pinned: mode === 'full',
          excluded: false,
        },
      }));
    },
    [],
  );

  const addManualItem = useCallback(
    async (item: ManualContextItem) => {
      let estimatedTokens = item.estimatedTokens ?? 0;
      if (item.kind === 'paper' && item.fileBase && estimatedTokens === 0) {
        estimatedTokens = await estimateActivePaperAttachmentTokens(
          toolContext?.workspaceDirHandle,
          item.fileBase,
          modelTarget.provider,
        );
      }
      setOverrides((prev) => ({
        ...prev,
        [item.id]: { mode: 'full', pinned: true, excluded: false },
      }));
      // Treat auto-staged file ID (file:<path>) same as activePaperId to promote
      // existing item instead of adding a duplicate
      const activeId = snapshot.activePaper?.fileBase
        ? `paper:${snapshot.activePaper.fileBase}`
        : `file:${snapshot.activeTab?.filePath ?? ''}`;
      if (item.id !== activeId) {
        setManualItems((prev) =>
          prev.some((m) => m.id === item.id)
            ? prev
            : [...prev, { ...item, estimatedTokens }],
        );
      }
    },
    [
      toolContext?.workspaceDirHandle,
      modelTarget.provider,
      snapshot.activePaper?.fileBase,
      snapshot.activeTab?.filePath,
    ],
  );

  const resetOverrides = useCallback(() => {
    setOverrides({});
    setManualItems([]);
  }, []);

  const hasOverrides =
    Object.keys(overrides).length > 0 || manualItems.length > 0;

  const buildContextForTurn = useCallback(
    async (
      priorTurns: (ChatMessage | TimelineTurn)[],
    ): Promise<BuiltTurnContext> => {
      const freshSnapshot = await collectAmbientSnapshot({
        workspaceDirHandle: toolContext?.workspaceDirHandle,
        workspaceId: toolContext?.workspaceId,
        activePaperContext: toolContext?.activePaperContext,
      });

      const freshStaged = computeStagedItems(
        freshSnapshot,
        modelTarget,
        overrides,
        paperTokenEstimate,
        manualItems,
        fileTokenEstimate,
      );

      const priorRecords: TurnAttachmentRecord[] = [];
      for (const turn of priorTurns) {
        const recs = (turn as ChatMessage).attachedContextRecords;
        if (Array.isArray(recs)) {
          priorRecords.push(...recs);
        }
      }

      const userTurnCount = priorTurns.filter(
        (t) => t.kind === 'user' || t.role === 'user',
      ).length;

      return assembleTurnContext({
        snapshot: freshSnapshot,
        stagedItems: freshStaged,
        target: modelTarget,
        workspaceDirHandle: toolContext?.workspaceDirHandle,
        priorAttachmentRecords: priorRecords,
        currentTurnIndex: userTurnCount + 1,
      });
    },
    [
      toolContext?.workspaceDirHandle,
      toolContext?.workspaceId,
      toolContext?.activePaperContext,
      modelTarget,
      overrides,
      paperTokenEstimate,
      fileTokenEstimate,
      manualItems,
    ],
  );

  return {
    snapshot,
    stagedItems,
    availableItems,
    hasOverrides,
    setItemExcluded,
    setItemMode,
    addManualItem,
    resetOverrides,
    buildContextForTurn,
  };
}
