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
  StagedContextItem,
  TurnAttachmentRecord,
} from '../types/context';
import type { ToolExecutionContext } from '../agent/tools/registry';
import { EVENT_NAME as GRID_STATE_CHANGE_EVENT } from '../services/gridStateService';
import {
  collectAmbientSnapshot,
  computeStagedItems,
  estimateActivePaperAttachmentTokens,
} from '../services/context/contextSnapshotService';
import { assembleTurnContext } from '../services/context/contextAssembler';

export interface UseContextStagingOptions {
  toolContext?: ToolExecutionContext;
  modelTarget: ResolvedModelTarget;
}

export function useContextStaging({ toolContext, modelTarget }: UseContextStagingOptions) {
  const [snapshot, setSnapshot] = useState<AmbientContextSnapshot>({ workspaceOpen: false });
  const [overrides, setOverrides] = useState<Record<string, ContextStagingOverride>>({});
  const [paperTokenEstimate, setPaperTokenEstimate] = useState(0);

  const refreshSnapshot = useCallback(async () => {
    const nextSnapshot = await collectAmbientSnapshot({
      workspaceDirHandle: toolContext?.workspaceDirHandle,
      workspaceId: toolContext?.workspaceId,
      activePaperContext: toolContext?.activePaperContext,
    });
    setSnapshot(nextSnapshot);

    if (nextSnapshot.activePaper?.fileBase && modelTarget.tier === 'frontier') {
      const est = await estimateActivePaperAttachmentTokens(
        toolContext?.workspaceDirHandle,
        nextSnapshot.activePaper.fileBase,
        modelTarget.provider
      );
      setPaperTokenEstimate(est);
    } else {
      setPaperTokenEstimate(0);
    }
  }, [
    toolContext?.workspaceDirHandle,
    toolContext?.workspaceId,
    toolContext?.activePaperContext,
    modelTarget.tier,
    modelTarget.provider,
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
    return () => {
      window.removeEventListener(GRID_STATE_CHANGE_EVENT, handleRefresh);
      window.removeEventListener('litsift-workspace-file-changed', handleRefresh);
    };
  }, [refreshSnapshot]);

  const stagedItems: StagedContextItem[] = computeStagedItems(
    snapshot,
    modelTarget,
    overrides,
    paperTokenEstimate
  );

  const setItemExcluded = useCallback((itemId: string, excluded: boolean) => {
    setOverrides((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], excluded },
    }));
  }, []);

  const setItemMode = useCallback((itemId: string, mode: ContextAttachmentMode) => {
    setOverrides((prev) => ({
      ...prev,
      [itemId]: { ...prev[itemId], mode, pinned: mode === 'full', excluded: false },
    }));
  }, []);

  const resetOverrides = useCallback(() => {
    setOverrides({});
  }, []);

  const buildContextForTurn = useCallback(
    async (priorTurns: (ChatMessage | TimelineTurn)[]): Promise<BuiltTurnContext> => {
      const freshSnapshot = await collectAmbientSnapshot({
        workspaceDirHandle: toolContext?.workspaceDirHandle,
        workspaceId: toolContext?.workspaceId,
        activePaperContext: toolContext?.activePaperContext,
      });

      const freshStaged = computeStagedItems(
        freshSnapshot,
        modelTarget,
        overrides,
        paperTokenEstimate
      );

      const priorRecords: TurnAttachmentRecord[] = [];
      for (const turn of priorTurns) {
        const recs = (turn as ChatMessage).attachedContextRecords;
        if (Array.isArray(recs)) {
          priorRecords.push(...recs);
        }
      }

      const userTurnCount = priorTurns.filter((t) => t.kind === 'user' || t.role === 'user').length;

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
    ]
  );

  return {
    snapshot,
    stagedItems,
    setItemExcluded,
    setItemMode,
    resetOverrides,
    buildContextForTurn,
  };
}
