/**
 * Direct Hybrid Extraction Service
 * Executes `extract_structured_rows` directly for 1-click UI actions while
 * syncing orientation turns into the active Chat session (even when closed)
 * and updating the bottom StatusBar with live progress/completion feedback.
 */

import type { ToolExecutionContext } from '../agent/tools/registry';
import { loadActiveGridState } from './gridStateService';
import { DEFAULT_MODEL } from './geminiService';
import { setStatusBarMessage } from '../components/layout/StatusBar';
import type { ChatMessage, ChatSession, TimelineTurn } from '../types/chat';

const SESSIONS_STORAGE_KEY = 'litsift2_chat_sessions_v1';
const ACTIVE_SESSION_STORAGE_KEY = 'litsift2_active_session_id_v1';
const MODEL_STORAGE_KEY = 'litsift2_selected_model_v1';

export const CHAT_SESSIONS_UPDATED_EVENT = 'litsift-chat-sessions-updated';
export const CHAT_RUN_PROMPT_EVENT = 'litsift-chat-run-prompt';

export interface ActivePaperInfo {
  doi?: string;
  title?: string;
  fileBase: string;
}

export interface DirectExtractionResult {
  success: boolean;
  insertedCount: number;
  targetFile: string;
  error?: string;
}

export interface QuickExtractState {
  isExtracting: boolean;
  extractingLabel: string | null;
  extractError: string | null;
}

let currentExtractState: QuickExtractState = {
  isExtracting: false,
  extractingLabel: null,
  extractError: null,
};

let activeAbortController: AbortController | null = null;
let activeRunId = 0;
const extractListeners = new Set<(state: QuickExtractState) => void>();

function updateExtractState(next: Partial<QuickExtractState>): void {
  currentExtractState = { ...currentExtractState, ...next };
  for (const listener of extractListeners) {
    listener(currentExtractState);
  }
}

export function getQuickExtractState(): QuickExtractState {
  return currentExtractState;
}

export function subscribeToQuickExtractState(
  listener: (state: QuickExtractState) => void
): () => void {
  extractListeners.add(listener);
  return () => {
    extractListeners.delete(listener);
  };
}

export function clearQuickExtractError(): void {
  updateExtractState({ extractError: null });
}

/**
 * Cancels the currently running background extraction, if any.
 */
export function cancelDirectPaperExtraction(): void {
  if (!currentExtractState.isExtracting) return;
  const label = currentExtractState.extractingLabel;
  activeRunId += 1;

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  updateExtractState({
    isExtracting: false,
    extractingLabel: null,
    extractError: null,
  });

  appendOrientationTurnToActiveSession(
    `Stopped extraction${label ? ` for "${label}"` : ''}.`,
    'complete'
  );
  setStatusBarMessage('Extraction stopped', {
    kind: 'info',
    duration: 3000,
  });
}

/**
 * Appends a compact orientation message directly into the active Chat session
 * in localStorage and notifies mounted `useChat` hooks (works even if Chat is closed).
 */
export function appendOrientationTurnToActiveSession(
  content: string,
  status: 'complete' | 'error' = 'complete'
): void {
  if (typeof window === 'undefined') return;

  try {
    const rawSessions = localStorage.getItem(SESSIONS_STORAGE_KEY);
    let sessions: ChatSession[] = rawSessions ? (JSON.parse(rawSessions) as ChatSession[]) : [];
    if (!Array.isArray(sessions) || sessions.length === 0) {
      const id = `session-${Date.now()}`;
      sessions = [
        {
          id,
          title: 'New Session',
          createdAt: Date.now(),
          updatedAt: Date.now(),
          turns: [],
        },
      ];
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, id);
    }

    const activeId = localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) || sessions[0].id;
    const targetSession = sessions.find((s) => s.id === activeId) || sessions[0];

    const turn: ChatMessage = {
      id: `msg-agent-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'agent',
      role: 'assistant',
      content,
      timestamp: Date.now(),
      status,
    };

    const updatedSessions = sessions.map((s) =>
      s.id === targetSession.id
        ? {
            ...s,
            updatedAt: Date.now(),
            turns: [...(s.turns || []), turn as unknown as TimelineTurn],
          }
        : s
    );

    localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(updatedSessions));
    window.dispatchEvent(
      new CustomEvent(CHAT_SESSIONS_UPDATED_EVENT, {
        detail: { sessions: updatedSessions, activeSessionId: targetSession.id },
      })
    );
  } catch (err) {
    console.warn('Could not sync orientation turn to chat session:', err);
  }
}

/**
 * Opens the Chat sidebar and hands off a failed extraction to the main agent.
 */
export function handoffExtractionErrorToAgent(
  paper: ActivePaperInfo | null | undefined,
  errorMessage: string
): void {
  if (typeof window === 'undefined') return;

  window.dispatchEvent(
    new CustomEvent('litsift-workbench-navigate', {
      detail: { target: 'chat_sidebar' },
    })
  );

  const label = paper?.title || paper?.fileBase || 'the active paper';
  const prompt = `Direct data extraction failed for "${label}"${paper?.doi ? ` (DOI: ${paper.doi})` : ''}: ${errorMessage}. Please inspect the issue and complete the extraction.`;

  setTimeout(() => {
    window.dispatchEvent(
      new CustomEvent(CHAT_RUN_PROMPT_EVENT, {
        detail: { prompt },
      })
    );
  }, 80);
}

/**
 * Executes `extract_structured_rows` directly for the active paper,
 * updating StatusBar and syncing orientation into Chat.
 */
export async function runDirectPaperExtraction(params: {
  workspaceDirHandle?: FileSystemDirectoryHandle | null;
  paperContext?: ActivePaperInfo | null;
  onRefreshWorkspace?: () => Promise<void> | void;
}): Promise<DirectExtractionResult> {
  const { workspaceDirHandle, paperContext, onRefreshWorkspace } = params;
  const paperLabel = paperContext?.title || paperContext?.fileBase || 'active paper';
  const gridTitle = loadActiveGridState().title || 'Data Grid';

  if (currentExtractState.isExtracting) {
    return {
      success: false,
      insertedCount: 0,
      targetFile: gridTitle,
      error: 'An extraction is already running.',
    };
  }

  const runId = ++activeRunId;
  const controller = new AbortController();
  activeAbortController = controller;

  updateExtractState({
    isExtracting: true,
    extractingLabel: paperLabel,
    extractError: null,
  });

  setStatusBarMessage(`Extracting "${paperLabel}"...`, {
    kind: 'loading',
    duration: 0,
  });

  const selectedModel = localStorage.getItem(MODEL_STORAGE_KEY) || DEFAULT_MODEL;
  const context: ToolExecutionContext = {
    workspaceDirHandle,
    activePaperContext: paperContext || undefined,
    onRefreshWorkspace,
    selectedModel,
    model: selectedModel,
    signal: controller.signal,
  };

  try {
    const { extractStructuredRowsTool } = await import('../agent/tools/gridTools');
    const rawResult = await extractStructuredRowsTool.execute({ resetContract: false }, context);

    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, insertedCount: 0, targetFile: gridTitle };
    }

    const success = Boolean(rawResult?.success);
    const insertedCount = typeof rawResult?.insertedCount === 'number' ? rawResult.insertedCount : 0;
    const targetFile = loadActiveGridState().title || gridTitle;

    if (success) {
      updateExtractState({
        isExtracting: false,
        extractingLabel: null,
        extractError: null,
      });
      appendOrientationTurnToActiveSession(
        `Extracted ${insertedCount} row${insertedCount === 1 ? '' : 's'} from "${paperLabel}" into \`${targetFile}\` (status: \`done\`).`,
        'complete'
      );
      setStatusBarMessage(
        `Extracted ${insertedCount} row${insertedCount === 1 ? '' : 's'} into ${targetFile}`,
        {
          kind: 'success',
          duration: 4500,
          actionTarget: 'chat',
        }
      );
      return { success: true, insertedCount, targetFile };
    }

    const errMsg =
      (typeof rawResult?.errorSummary === 'string' && rawResult.errorSummary) ||
      (typeof rawResult?.error === 'string' && rawResult.error) ||
      'Extraction did not insert any rows.';

    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: errMsg,
    });
    appendOrientationTurnToActiveSession(
      `Direct extraction for "${paperLabel}" did not complete: ${errMsg}`,
      'error'
    );
    setStatusBarMessage(`Extraction failed · Check Agent panel`, {
      kind: 'error',
      duration: 6000,
      actionTarget: 'chat',
    });

    return { success: false, insertedCount: 0, targetFile, error: errMsg };
  } catch (err) {
    if (runId !== activeRunId || controller.signal.aborted) {
      return { success: false, insertedCount: 0, targetFile: gridTitle };
    }

    const errMsg = err instanceof Error ? err.message : String(err);
    updateExtractState({
      isExtracting: false,
      extractingLabel: null,
      extractError: errMsg,
    });
    appendOrientationTurnToActiveSession(
      `Direct extraction for "${paperLabel}" threw an error: ${errMsg}`,
      'error'
    );
    setStatusBarMessage(`Extraction error · Check Agent panel`, {
      kind: 'error',
      duration: 6000,
      actionTarget: 'chat',
    });
    return { success: false, insertedCount: 0, targetFile: gridTitle, error: errMsg };
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}
