import { useState, useEffect, useCallback } from 'react';
import { agentDiffService, type AgentDiffState } from '../services/agentDiffService';

export function useAgentDiff() {
  const [diffState, setDiffState] = useState<AgentDiffState | null>(() =>
    agentDiffService.getDiffState()
  );

  useEffect(() => {
    return agentDiffService.subscribe((diff) => {
      setDiffState(diff ? { ...diff } : null);
    });
  }, []);

  const acceptDiff = useCallback(() => {
    agentDiffService.accept();
  }, []);

  const rejectDiff = useCallback(() => {
    agentDiffService.reject();
  }, []);

  const dismissDiff = useCallback(() => {
    agentDiffService.dismiss();
  }, []);

  return {
    diffState,
    hasAgentChanges: Boolean(diffState && diffState.hasChanges),
    acceptDiff,
    rejectDiff,
    dismissDiff,
  };
}
