/**
 * Agent Hook for litsift.
 * Coordinates execution of the multi-turn ReAct agent loop
 * against the workspace and tool registry.
 */

import { useState, useCallback, useRef } from 'react';
import type { TimelineTurn, ChatMessage, ThinkingEffort } from '../types/chat';
import { runAgentLoop } from '../agent/loop/agentLoop';
import type { GeminiContentMessage } from '../services/geminiService';
import type { ToolExecutionContext } from '../agent/tools/registry';
import { getStoredThinkingEffort } from '../services/modelConfigService';
import type { ResolvedModelTarget } from '../types/agent';
import type { BuiltTurnContext } from '../types/context';

export interface UseAgentOptions {
  context?: ToolExecutionContext;
  systemInstruction?: string;
  thinkingEffort?: ThinkingEffort;
}

export function useAgent(options: UseAgentOptions = {}) {
  const [isAgentExecuting, setIsAgentExecuting] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const abortExecution = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const executeAgentTurn = useCallback(
    async (
      userPrompt: string,
      currentMessages: (ChatMessage | TimelineTurn)[],
      modelTarget: ResolvedModelTarget,
      onUpdateAgentTurn: (
        updater: (prevTurn: ChatMessage) => ChatMessage,
      ) => void,
      thinkingEffort?: ThinkingEffort,
      turnContext?: BuiltTurnContext,
    ) => {
      setIsAgentExecuting(true);
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const history: GeminiContentMessage[] = currentMessages
          .filter(
            (m) => (m.role === 'user' || m.role === 'assistant') && m.content,
          )
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'model',
            parts: [{ text: m.content || m.prompt || '' }],
          }));

        await runAgentLoop(history, userPrompt, {
          modelTarget,
          turnContext,
          signal: controller.signal,
          thinkingEffort:
            thinkingEffort ??
            optionsRef.current.thinkingEffort ??
            getStoredThinkingEffort(),
          systemInstruction: optionsRef.current.systemInstruction,
          context: optionsRef.current.context,
          onEvent: (event) => {
            switch (event.type) {
              case 'thinking':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  thinking: event.thinking,
                  reasoning: {
                    ...(t.reasoning || { thinking: event.thinking }),
                    thinking: event.thinking,
                    segments: event.segments,
                  },
                }));
                break;

              case 'message_chunk':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  content: (t.content || '') + event.text,
                }));
                break;

              case 'tool_call':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  toolSteps: [...(t.toolSteps || []), event.toolStep],
                }));
                break;

              case 'tool_result':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  toolSteps: (t.toolSteps || []).map((step) =>
                    step.id === event.toolStep.id ? event.toolStep : step,
                  ),
                }));
                break;

              case 'follow_ups':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  followUpChips: event.chips,
                }));
                break;

              case 'complete':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  status: 'complete',
                  metrics: event.metrics || t.metrics,
                }));
                break;

              case 'error':
                onUpdateAgentTurn((t) => ({
                  ...t,
                  status: 'error',
                  error: event.error,
                }));
                break;
            }
          },
        });
      } finally {
        setIsAgentExecuting(false);
        abortControllerRef.current = null;
      }
    },
    [options.context, options.systemInstruction],
  );

  return {
    isAgentExecuting,
    executeAgentTurn,
    abortExecution,
  };
}
