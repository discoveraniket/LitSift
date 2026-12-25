import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type {
  ChatMessage,
  ChatSession,
  TimelineTurn,
  ThinkingEffort,
} from '../types/chat';
import type { ResolvedModelTarget } from '../types/agent';
import type { BuiltTurnContext } from '../types/context';
import {
  ACTIVE_MODEL_CHANGE_EVENT,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
  getActiveModelTarget,
  getActivePresetId,
  getAllAvailableModels,
  resolveModelTargetByPresetId,
  setActivePresetId,
} from '../services/modelConfigService';
import { CHAT_SESSIONS_UPDATED_EVENT } from '../services/quickExtractService';
import {
  savePortableSection,
  WORKSPACE_STATE_CLEARED_EVENT,
  WORKSPACE_STATE_RESTORED_EVENT,
} from '../services/workspaceStateService';

const SESSIONS_STORAGE_KEY = 'litsift_chat_sessions_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'litsift_active_session_id_v1';

function createInitialSession(): ChatSession {
  return {
    id: `session-${Date.now()}`,
    title: 'New Session',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    turns: [],
  };
}

export function useChat() {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const saved = localStorage.getItem(SESSIONS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn('Failed to restore sessions:', e);
    }
    return [createInitialSession()];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY);
      if (saved && sessions.some((s) => s.id === saved)) return saved;
    } catch {
      // fallback
    }
    return sessions[0]?.id || `session-${Date.now()}`;
  });

  const activeSession =
    sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const messages: ChatMessage[] = (activeSession?.turns ||
    []) as unknown as ChatMessage[];

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    () => getActiveModelTarget().presetId,
  );
  const [configVersion, setConfigVersion] = useState(0);
  const lastRestoredSessionsRef = useRef<ChatSession[] | null>(null);

  useEffect(() => {
    if (lastRestoredSessionsRef.current === sessions) {
      lastRestoredSessionsRef.current = null;
      return;
    }
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, activeSessionId);
      void savePortableSection('chatSessions', sessions).catch((e: unknown) =>
        console.warn('Failed to persist workspace chat sessions:', e),
      );
      void savePortableSection('activeChatSessionId', activeSessionId).catch(
        (e: unknown) =>
          console.warn('Failed to persist active workspace chat session:', e),
      );
    } catch (e) {
      console.warn('Failed to persist sessions:', e);
    }
  }, [sessions, activeSessionId]);

  useEffect(() => {
    const handleWorkspaceRestore = (event: Event) => {
      const state = (
        event as CustomEvent<{
          chatSessions?: ChatSession[];
          activeChatSessionId?: string | null;
        }>
      ).detail;
      const nextSessions =
        Array.isArray(state?.chatSessions) && state.chatSessions.length > 0
          ? state.chatSessions
          : [createInitialSession()];
      const active = state?.activeChatSessionId;
      const nextActiveId =
        active && nextSessions.some((session) => session.id === active)
          ? active
          : nextSessions[0].id;
      lastRestoredSessionsRef.current = nextSessions;
      setSessions(nextSessions);
      setActiveSessionId(nextActiveId);
      setError(null);
      setIsLoading(false);
    };
    const handleWorkspaceClear = () => {
      const fresh = [createInitialSession()];
      lastRestoredSessionsRef.current = fresh;
      setSessions(fresh);
      setActiveSessionId(fresh[0].id);
      setError(null);
      setIsLoading(false);
    };
    window.addEventListener(
      WORKSPACE_STATE_RESTORED_EVENT,
      handleWorkspaceRestore,
    );
    window.addEventListener(
      WORKSPACE_STATE_CLEARED_EVENT,
      handleWorkspaceClear,
    );
    return () => {
      window.removeEventListener(
        WORKSPACE_STATE_RESTORED_EVENT,
        handleWorkspaceRestore,
      );
      window.removeEventListener(
        WORKSPACE_STATE_CLEARED_EVENT,
        handleWorkspaceClear,
      );
    };
  }, []);

  useEffect(() => {
    const syncActivePreset = () => {
      const target = getActiveModelTarget();
      setSelectedPresetId(target.presetId);
      setConfigVersion((v) => v + 1);
    };
    window.addEventListener(ACTIVE_MODEL_CHANGE_EVENT, syncActivePreset);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, syncActivePreset);
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, syncActivePreset);
    return () => {
      window.removeEventListener(ACTIVE_MODEL_CHANGE_EVENT, syncActivePreset);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, syncActivePreset);
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, syncActivePreset);
    };
  }, []);

  // configVersion intentionally invalidates this memo when provider settings change
  // without changing the selected preset ID.
  // biome-ignore lint/correctness/useExhaustiveDependencies: configVersion is an intentional external-config invalidation key.
  const selectedModelTarget: ResolvedModelTarget = useMemo(() => {
    const available = getAllAvailableModels();
    if (available.some((m) => m.id === selectedPresetId)) {
      return resolveModelTargetByPresetId(selectedPresetId);
    }
    return getActiveModelTarget();
  }, [selectedPresetId, configVersion]);

  // Sync sessions when updated externally (e.g. direct quick-extract orientation turns)
  useEffect(() => {
    const handleSessionsUpdated = (e: Event) => {
      const detail = (
        e as CustomEvent<{ sessions?: ChatSession[]; activeSessionId?: string }>
      ).detail;
      if (detail?.sessions && Array.isArray(detail.sessions)) {
        setSessions(detail.sessions);
        if (detail.activeSessionId) {
          setActiveSessionId(detail.activeSessionId);
        }
      }
    };
    window.addEventListener(CHAT_SESSIONS_UPDATED_EVENT, handleSessionsUpdated);
    return () =>
      window.removeEventListener(
        CHAT_SESSIONS_UPDATED_EVENT,
        handleSessionsUpdated,
      );
  }, []);

  const changeSelectedModel = useCallback(
    (presetId: string) => {
      if (getAllAvailableModels().some((m) => m.id === presetId)) {
        setSelectedPresetId(presetId);
        setActivePresetId(presetId);
      } else if (getActivePresetId() !== selectedPresetId) {
        setSelectedPresetId(getActiveModelTarget().presetId);
      }
    },
    [selectedPresetId],
  );

  const switchSession = useCallback(
    (id: string) => {
      if (sessions.some((s) => s.id === id)) {
        setActiveSessionId(id);
      }
    },
    [sessions],
  );

  const renameSession = useCallback((id: string, newTitle: string) => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, title: trimmed, updatedAt: Date.now() } : s,
      ),
    );
  }, []);

  const clearCurrentSession = useCallback(() => {
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId
          ? { ...s, turns: [], updatedAt: Date.now() }
          : s,
      ),
    );
    setError(null);
  }, [activeSessionId]);

  const sendAgentMessage = useCallback(
    async (
      content: string,
      agentExecutor: (
        userPrompt: string,
        currentMessages: (ChatMessage | TimelineTurn)[],
        modelTarget: ResolvedModelTarget,
        onUpdateAgentTurn: (
          updater: (prevTurn: ChatMessage) => ChatMessage,
        ) => void,
        thinkingEffort?: ThinkingEffort,
        turnContext?: BuiltTurnContext,
      ) => Promise<void>,
      thinkingEffort?: ThinkingEffort,
      buildTurnContext?: (
        priorTurns: (ChatMessage | TimelineTurn)[],
      ) => Promise<BuiltTurnContext>,
    ) => {
      const trimmed = content.trim();
      if (!trimmed || isLoading) return;

      const priorMessages = [...messages];
      const turnContext = buildTurnContext
        ? await buildTurnContext(priorMessages)
        : undefined;

      const userTurn: ChatMessage = {
        id: `msg-user-${Date.now()}`,
        kind: 'user',
        role: 'user',
        prompt: trimmed,
        content: trimmed,
        timestamp: Date.now(),
        contextPills: turnContext?.contextPills,
        attachedContextRecords: turnContext?.attachmentRecords,
        status: 'complete',
      };

      const agentPlaceholder: ChatMessage = {
        id: `msg-agent-${Date.now() + 1}`,
        kind: 'agent',
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        status: 'streaming',
      };

      const isFirstMessage = (activeSession?.turns.length || 0) === 0;
      const computedTitle =
        isFirstMessage && activeSession?.title === 'New Session'
          ? trimmed.slice(0, 36) + (trimmed.length > 36 ? '...' : '')
          : activeSession?.title || 'New Session';

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                title: computedTitle,
                updatedAt: Date.now(),
                turns: [
                  ...s.turns,
                  userTurn as unknown as TimelineTurn,
                  agentPlaceholder as unknown as TimelineTurn,
                ],
              }
            : s,
        ),
      );

      setIsLoading(true);
      setError(null);

      try {
        await agentExecutor(
          trimmed,
          [...priorMessages, userTurn],
          selectedModelTarget,
          (updater) => {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === activeSessionId
                  ? {
                      ...s,
                      turns: s.turns.map((t) =>
                        t.id === agentPlaceholder.id
                          ? (updater(
                              t as unknown as ChatMessage,
                            ) as unknown as TimelineTurn)
                          : t,
                      ),
                    }
                  : s,
              ),
            );
          },
          thinkingEffort,
          turnContext,
        );
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        setError(errMsg);
      } finally {
        setIsLoading(false);
      }
    },
    [
      activeSession?.title,
      activeSession?.turns.length,
      activeSessionId,
      isLoading,
      messages,
      selectedModelTarget,
    ],
  );

  const deleteMessage = useCallback(
    (id: string) => {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? { ...s, turns: s.turns.filter((t) => t.id !== id) }
            : s,
        ),
      );
    },
    [activeSessionId],
  );

  const deleteSession = useCallback(
    (id: string) => {
      const remaining = sessions.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh = createInitialSession();
        setSessions([fresh]);
        setActiveSessionId(fresh.id);
      } else {
        setSessions(remaining);
        if (activeSessionId === id) {
          setActiveSessionId(remaining[0].id);
        }
      }
    },
    [sessions, activeSessionId],
  );

  const newChat = useCallback(() => {
    const newSession = createInitialSession();
    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setError(null);
    setIsLoading(false);
  }, []);

  return {
    sessions,
    activeSessionId,
    activeSession,
    sessionTitle: activeSession?.title || 'New Session',
    messages,
    isLoading,
    error,
    selectedPresetId,
    selectedModelTarget,
    setSelectedModel: changeSelectedModel,
    switchSession,
    renameSession,
    clearCurrentSession,
    sendAgentMessage,
    deleteMessage,
    deleteSession,
    newChat,
  };
}
