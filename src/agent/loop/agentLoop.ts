/**
 * Multi-Turn ReAct Agent Loop for litsift.
 * Coordinates iterative tool execution and inference with telemetry logging
 * across multi-provider backends (Google Gemini and OpenAI-compatible endpoints)
 * using the Strategy Pattern.
 */

import type {
  AgentLoopEvent,
  ToolCallInvocation,
  AgentPipelineStrategy,
  ResolvedModelTarget,
} from '../../types/agent';
import type {
  ToolStep,
  PerformanceMetrics,
  ThinkingSegment,
  ThinkingEffort,
} from '../../types/chat';
import {
  getRegisteredToolDefinitions,
  executeToolCall,
  type ToolExecutionContext,
  filterToolsBySuites,
  type ToolSuiteId,
} from '../tools/registry';
import {
  sendGeminiWithTools,
  type GeminiContentMessage,
  type GeminiContentPart,
} from '../../services/geminiService';
import {
  sendOpenAiCompatibleWithTools,
  type OpenAiMessage,
} from '../../services/openAiCompatibleService';
import { resolveActiveGenMs } from '../../utils/performanceMetrics';
import { getStrategyForTarget } from '../strategies';
import { agentLogger } from '../telemetry/logger';

import type { BuiltTurnContext } from '../../types/context';
import {
  compactHistoryToBudget,
  computeSafeContextBudget,
  pruneWorkingLoopMessages,
} from '../../services/context/tokenBudget';

export interface RunAgentLoopOptions {
  modelTarget: ResolvedModelTarget;
  turnContext?: BuiltTurnContext;
  signal?: AbortSignal;
  maxIterations?: number;
  systemInstruction?: string;
  strategy?: AgentPipelineStrategy;
  context?: ToolExecutionContext;
  thinkingEffort?: ThinkingEffort;
  onEvent: (event: AgentLoopEvent) => void;
}

export interface AgentLoopResult {
  finalContent: string;
  thinking?: string;
  thinkingSegments?: ThinkingSegment[];
  toolSteps: ToolStep[];
  followUpChips?: string[];
  finishReason: 'completed' | 'max_iterations' | 'blocked' | 'aborted';
  metrics?: PerformanceMetrics;
}

function serializeThinkingSegments(segments: ThinkingSegment[]): string {
  return segments
    .map((seg) => {
      const body = seg.text.trim();
      if (seg.label && body) return `[${seg.label}]\n${body}`;
      if (seg.label) return `[${seg.label}]`;
      return body;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');
}

function mapToolToBadge(name: string): string {
  return `tool:${name}`;
}

function mapToolToIcon(name: string): ToolStep['iconType'] {
  if (name.includes('search') || name.includes('query')) return 'search';
  if (name.includes('read') || name.includes('doc') || name.includes('file'))
    return 'code';
  if (name.includes('terminal') || name.includes('shell')) return 'terminal';
  return 'tool';
}

/**
 * Converts internal GeminiContentMessage transcript to OpenAI-compatible messages.
 */
export function convertTranscriptToOpenAiMessages(
  messages: GeminiContentMessage[],
): OpenAiMessage[] {
  const openAiMessages: OpenAiMessage[] = [];

  for (const m of messages) {
    if (m.role === 'model') {
      const text = m.parts
        .map((p) => p.text)
        .filter(Boolean)
        .join('\n');

      const toolCalls = m.parts
        .filter((p) => p.functionCall)
        .map((p, idx) => ({
          id:
            (p.functionCall?.id as string) ||
            `call-${p.functionCall?.name || 'tool'}-${idx}`,
          type: 'function' as const,
          function: {
            name: p.functionCall?.name || 'unknown',
            arguments: JSON.stringify(p.functionCall?.args || {}),
          },
        }));

      openAiMessages.push({
        role: 'assistant',
        content: text || (toolCalls.length > 0 ? null : ''),
        tool_calls: toolCalls.length > 0 ? toolCalls : undefined,
      });
    } else {
      // Role is user: could be user input text or tool execution responses
      const functionResponses = m.parts.filter((p) => p.functionResponse);

      if (functionResponses.length > 0) {
        for (const fr of functionResponses) {
          const resp = fr.functionResponse;
          if (!resp) continue;
          openAiMessages.push({
            role: 'tool',
            tool_call_id: (resp.id as string) || `call-${resp.name}`,
            name: resp.name,
            content:
              typeof resp.response === 'string'
                ? resp.response
                : JSON.stringify(resp.response),
          });
        }
      } else {
        const text = m.parts
          .map((p) => p.text)
          .filter(Boolean)
          .join('\n');

        openAiMessages.push({
          role: 'user',
          content: text,
        });
      }
    }
  }

  return openAiMessages;
}

/**
 * Execute the multi-turn ReAct loop via strategy-directed provider dispatching.
 */
export async function runAgentLoop(
  history: GeminiContentMessage[],
  userPrompt: string,
  options: RunAgentLoopOptions,
): Promise<AgentLoopResult> {
  const { modelTarget, turnContext } = options;
  const strategy = options.strategy || getStrategyForTarget(modelTarget);
  const budget = computeSafeContextBudget(modelTarget);
  const maxIterations = options.maxIterations ?? strategy.maxIterations;
  const allToolDefinitions = getRegisteredToolDefinitions();
  const currentExposedTools = [...strategy.filterTools(allToolDefinitions)];
  // Layer 1: Immutable system instruction (never mutated mid-loop so KV/prefix caches remain valid)
  const currentSystemInstruction =
    options.systemInstruction ||
    (strategy.getSystemPrompt
      ? strategy.getSystemPrompt(currentExposedTools)
      : strategy.systemPrompt);

  const followUpChips: string[] = [];
  const toolSteps: ToolStep[] = [];

  // Layer 4: Budget-aware history compaction
  const compactedHistory = compactHistoryToBudget(
    history,
    budget.maxHistoryTokens,
  );

  // Layer 2 & 3: Build current user turn parts (PDF inlineData first for Gemini prefix stability, then attachments + ambient pointers + user prompt)
  const userTurnParts: GeminiContentPart[] = [];
  if (
    modelTarget.provider === 'gemini' &&
    turnContext?.attachmentPdfParts.length
  ) {
    for (const pdfPart of turnContext.attachmentPdfParts) {
      userTurnParts.push({
        inlineData: {
          mimeType: pdfPart.mimeType,
          data: pdfPart.base64,
        },
      });
    }
  }
  const textSections: string[] = [];
  if (turnContext?.ambientText) {
    textSections.push(turnContext.ambientText);
  }
  if (turnContext?.attachmentTextBlocks.length) {
    textSections.push(...turnContext.attachmentTextBlocks);
  }
  textSections.push(userPrompt);
  userTurnParts.push({ text: textSections.join('\n\n') });

  const conversationMessages: GeminiContentMessage[] = [
    ...compactedHistory.messages,
    { role: 'user', parts: userTurnParts },
  ];

  let accumulatedContent = '';
  const thinkingSegments: ThinkingSegment[] = [];

  const snapshotThinking = (pendingMainText?: string): ThinkingSegment[] => {
    const copy = thinkingSegments.map((s) => ({ ...s }));
    if (pendingMainText) {
      copy.push({ source: 'main', text: pendingMainText });
    }
    return copy;
  };

  agentLogger.info('agentLoop', 'Initiating Agent Loop', {
    presetId: modelTarget.presetId,
    model: modelTarget.modelId,
    provider: modelTarget.provider,
    dialect: modelTarget.dialect,
    tier: strategy.tier,
    maxIterations,
    toolsExposedCount: currentExposedTools.length,
  });

  const loopStartTime = performance.now();
  let firstTokenTimeMs: number | undefined;
  let cumulativeOutputTokens = 0;
  let cumulativeActiveGenMs = 0;
  let cumulativeReasoningTokens = 0;
  let latestContextTokens: number | undefined;
  let latestCachedTokens: number | undefined;
  let latestMetrics: PerformanceMetrics | undefined;

  const computeAggregatedMetrics = (): PerformanceMetrics => {
    const overallTotalTimeMs = Math.round(performance.now() - loopStartTime);
    const ttftMs =
      firstTokenTimeMs ?? latestMetrics?.ttftMs ?? overallTotalTimeMs;
    const activeGenSec =
      cumulativeActiveGenMs > 50
        ? cumulativeActiveGenMs / 1000
        : overallTotalTimeMs / 1000;
    const tokensPerSec =
      cumulativeOutputTokens > 0 && activeGenSec > 0.05
        ? Math.round((cumulativeOutputTokens / activeGenSec) * 10) / 10
        : latestMetrics?.tokensPerSec;

    return {
      ttftMs,
      totalTimeMs: overallTotalTimeMs,
      tokensPerSec,
      activeGenMs: cumulativeActiveGenMs,
      reasoningTokens:
        cumulativeReasoningTokens > 0 ? cumulativeReasoningTokens : undefined,
      contextTokens: latestContextTokens ?? latestMetrics?.contextTokens,
      cachedTokens: latestCachedTokens ?? latestMetrics?.cachedTokens,
      outputTokens:
        cumulativeOutputTokens > 0
          ? cumulativeOutputTokens
          : latestMetrics?.outputTokens,
      totalTokens: latestContextTokens
        ? latestContextTokens + cumulativeOutputTokens
        : latestMetrics?.totalTokens,
    };
  };

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    if (options.signal?.aborted) {
      agentLogger.info('agentLoop', 'Loop halted mid-flight by user.');
      const finalMetrics = computeAggregatedMetrics();
      options.onEvent({
        type: 'complete',
        finishReason: 'aborted',
        metrics: finalMetrics,
      });
      return {
        finalContent: accumulatedContent,
        thinking: serializeThinkingSegments(thinkingSegments),
        thinkingSegments,
        toolSteps,
        followUpChips,
        finishReason: 'aborted',
        metrics: finalMetrics,
      };
    }

    agentLogger.info(
      'agentLoop',
      `Starting loop iteration ${iteration}/${maxIterations}`,
    );

    options.onEvent({
      type: 'step_start',
      stepIndex: iteration,
      maxSteps: maxIterations,
    });

    let stepResponse: {
      content: string;
      thinking?: string;
      toolCalls?: Array<{
        id: string;
        name: string;
        args: Record<string, unknown>;
      }>;
      rawModelParts?: GeminiContentPart[];
      metrics?: PerformanceMetrics;
    };

    let lastDispatchedContentLength = 0;
    let isFirstContentChunkOfStep = true;

    const handleStreamChunk = (
      _delta: string,
      streamState: {
        thinking?: string;
        content: string;
        metrics?: PerformanceMetrics;
      },
    ) => {
      if (streamState.metrics) {
        latestMetrics = streamState.metrics;
        if (
          firstTokenTimeMs === undefined &&
          streamState.metrics.ttftMs !== undefined
        ) {
          firstTokenTimeMs = streamState.metrics.ttftMs;
        }
        if (streamState.metrics.cachedTokens !== undefined) {
          latestCachedTokens = streamState.metrics.cachedTokens;
        }
      }

      if (streamState.thinking) {
        const snapshot = snapshotThinking(streamState.thinking);
        options.onEvent({
          type: 'thinking',
          thinking: serializeThinkingSegments(snapshot),
          segments: snapshot,
        });
      }

      if (streamState.content.length > lastDispatchedContentLength) {
        let contentDelta = streamState.content.slice(
          lastDispatchedContentLength,
        );
        lastDispatchedContentLength = streamState.content.length;

        if (isFirstContentChunkOfStep && accumulatedContent.trim().length > 0) {
          contentDelta = `\n\n${contentDelta}`;
          isFirstContentChunkOfStep = false;
        }
        options.onEvent({ type: 'message_chunk', text: contentDelta });
      }
    };

    try {
      const workingMessages = pruneWorkingLoopMessages(
        conversationMessages,
        budget.maxLoopWorkingTokens,
      );
      if (modelTarget.provider === 'gemini') {
        stepResponse = await sendGeminiWithTools({
          messages: workingMessages,
          tools: currentExposedTools,
          systemInstruction: currentSystemInstruction,
          apiKey: modelTarget.apiKey,
          model: modelTarget.modelId,
          signal: options.signal,
          thinkingEffort: options.thinkingEffort,
          onChunk: handleStreamChunk,
        });
      } else {
        const openAiMessages =
          convertTranscriptToOpenAiMessages(workingMessages);
        const result = await sendOpenAiCompatibleWithTools({
          target: modelTarget,
          messages: openAiMessages,
          tools: currentExposedTools,
          systemInstruction: currentSystemInstruction,
          signal: options.signal,
          thinkingEffort: options.thinkingEffort,
          onChunk: handleStreamChunk,
        });

        stepResponse = {
          content: result.content,
          thinking: result.thinking,
          toolCalls: result.toolCalls,
          metrics: result.metrics,
        };
      }
    } catch (err: unknown) {
      if (
        options.signal?.aborted ||
        (err instanceof Error &&
          (err.name === 'AbortError' ||
            err.message.toLowerCase().includes('abort')))
      ) {
        agentLogger.info(
          'agentLoop',
          `Iteration ${iteration} stream aborted by user.`,
        );
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({
          type: 'complete',
          finishReason: 'aborted',
          metrics: finalMetrics,
        });
        return {
          finalContent: accumulatedContent,
          thinking: serializeThinkingSegments(thinkingSegments),
          thinkingSegments,
          toolSteps,
          followUpChips,
          finishReason: 'aborted',
          metrics: finalMetrics,
        };
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      agentLogger.error(
        'agentLoop',
        `Iteration ${iteration} failed: ${errMsg}`,
      );
      options.onEvent({ type: 'error', error: errMsg });
      return {
        finalContent: accumulatedContent,
        thinking: serializeThinkingSegments(thinkingSegments),
        thinkingSegments,
        toolSteps,
        followUpChips,
        finishReason: 'blocked',
      };
    }

    if (stepResponse.metrics) {
      latestMetrics = stepResponse.metrics;
      if (
        firstTokenTimeMs === undefined &&
        stepResponse.metrics.ttftMs !== undefined
      ) {
        firstTokenTimeMs = stepResponse.metrics.ttftMs;
      }
      if (stepResponse.metrics.outputTokens) {
        cumulativeOutputTokens += stepResponse.metrics.outputTokens;
      }
      if (stepResponse.metrics.contextTokens !== undefined) {
        latestContextTokens = stepResponse.metrics.contextTokens;
      }
      if (stepResponse.metrics.cachedTokens !== undefined) {
        latestCachedTokens = stepResponse.metrics.cachedTokens;
      }
      if (stepResponse.metrics.reasoningTokens) {
        cumulativeReasoningTokens += stepResponse.metrics.reasoningTokens;
      }
      const stepGenMs =
        stepResponse.metrics.activeGenMs ??
        (stepResponse.metrics.totalTimeMs &&
        stepResponse.metrics.ttftMs !== undefined
          ? Math.max(
              0,
              stepResponse.metrics.totalTimeMs - stepResponse.metrics.ttftMs,
            )
          : stepResponse.metrics.totalTimeMs || 0);
      cumulativeActiveGenMs += stepGenMs;
    }

    // Flush any remaining content that wasn't dispatched during chunk streaming
    if (stepResponse.content.length > lastDispatchedContentLength) {
      let remaining = stepResponse.content.slice(lastDispatchedContentLength);
      if (isFirstContentChunkOfStep && accumulatedContent.trim().length > 0) {
        remaining = `\n\n${remaining}`;
      }
      options.onEvent({ type: 'message_chunk', text: remaining });
    }

    if (stepResponse.thinking) {
      thinkingSegments.push({ source: 'main', text: stepResponse.thinking });
      const snapshot = snapshotThinking();
      options.onEvent({
        type: 'thinking',
        thinking: serializeThinkingSegments(snapshot),
        segments: snapshot,
      });
    }

    if (stepResponse.content) {
      accumulatedContent =
        (accumulatedContent ? `${accumulatedContent}\n\n` : '') +
        stepResponse.content;
    }

    // If the model did not call any tools, the response is final
    if (!stepResponse.toolCalls || stepResponse.toolCalls.length === 0) {
      agentLogger.info(
        'agentLoop',
        `Iteration ${iteration} concluded with no tool calls. Loop complete.`,
      );
      const finalMetrics = computeAggregatedMetrics();
      options.onEvent({
        type: 'complete',
        finishReason: 'completed',
        metrics: finalMetrics,
      });
      return {
        finalContent: accumulatedContent,
        thinking: serializeThinkingSegments(thinkingSegments),
        thinkingSegments,
        toolSteps,
        followUpChips,
        finishReason: 'completed',
        metrics: finalMetrics,
      };
    }

    // Append model output with function calls to transcript
    const modelPartsToAppend: GeminiContentPart[] =
      stepResponse.rawModelParts && stepResponse.rawModelParts.length > 0
        ? stepResponse.rawModelParts
        : [
            ...(stepResponse.content ? [{ text: stepResponse.content }] : []),
            ...stepResponse.toolCalls.map((tc) => ({
              functionCall: {
                id: tc.id,
                name: tc.name,
                args: tc.args,
              },
            })),
          ];

    conversationMessages.push({
      role: 'model',
      parts: modelPartsToAppend,
    });

    // Execute each tool call and collect results
    const functionResponseParts: GeminiContentPart[] = [];

    for (const toolCall of stepResponse.toolCalls) {
      if (options.signal?.aborted) {
        agentLogger.info(
          'agentLoop',
          'Halting tool execution chain mid-flight due to abort.',
        );
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({
          type: 'complete',
          finishReason: 'aborted',
          metrics: finalMetrics,
        });
        return {
          finalContent: accumulatedContent,
          thinking: serializeThinkingSegments(thinkingSegments),
          thinkingSegments,
          toolSteps,
          followUpChips,
          finishReason: 'aborted',
          metrics: finalMetrics,
        };
      }

      agentLogger.tool(
        'agentLoop',
        `Executing tool: ${toolCall.name}`,
        toolCall.args,
      );

      const toolStep: ToolStep = {
        id: toolCall.id,
        label: mapToolToBadge(toolCall.name),
        iconType: mapToolToIcon(toolCall.name),
        status: 'running',
        command: JSON.stringify(toolCall.args),
      };

      toolSteps.push(toolStep);
      options.onEvent({
        type: 'tool_call',
        toolStep,
        invocation: toolCall as ToolCallInvocation,
      });

      let activeSubAgentSegment: ThinkingSegment | null = null;
      const startTime = performance.now();
      const execResult = await executeToolCall(
        toolCall.id,
        toolCall.name,
        toolCall.args,
        {
          ...options.context,
          modelTarget,
          signal: options.signal,
          onThinking: (chunk: string, meta?: { label?: string }) => {
            if (!activeSubAgentSegment) {
              activeSubAgentSegment = {
                source: 'subagent',
                label: meta?.label || `Sub-agent · ${toolCall.name}`,
                text: '',
              };
              thinkingSegments.push(activeSubAgentSegment);
            } else if (meta?.label) {
              activeSubAgentSegment.label = meta.label;
            }
            if (chunk) {
              activeSubAgentSegment.text += chunk;
            }
            const snapshot = snapshotThinking();
            options.onEvent({
              type: 'thinking',
              thinking: serializeThinkingSegments(snapshot),
              segments: snapshot,
            });
          },
        },
      );
      const elapsed = Math.round(performance.now() - startTime);

      // Roll up sub-agent/tool sideband telemetry into the turn's aggregated performance
      if (execResult.metrics) {
        const m = execResult.metrics;
        if (m.outputTokens) {
          cumulativeOutputTokens += m.outputTokens;
        }
        if (
          m.contextTokens &&
          (!latestContextTokens || m.contextTokens > latestContextTokens)
        ) {
          latestContextTokens = m.contextTokens;
        }
        if (m.cachedTokens) {
          latestCachedTokens = (latestCachedTokens || 0) + m.cachedTokens;
        }
        if (m.reasoningTokens) {
          cumulativeReasoningTokens += m.reasoningTokens;
        }
        cumulativeActiveGenMs += resolveActiveGenMs(m, elapsed);
      }

      toolStep.status = execResult.success ? 'completed' : 'error';
      toolStep.durationText = `${elapsed}ms`;
      toolStep.output = JSON.stringify(execResult.result);

      agentLogger.tool(
        'agentLoop',
        `Tool finished: ${toolCall.name} in ${elapsed}ms`,
        execResult.result,
      );

      options.onEvent({
        type: 'tool_result',
        toolStep,
        result: execResult,
      });

      functionResponseParts.push({
        functionResponse: {
          id: toolCall.id,
          name: toolCall.name,
          response: execResult.result,
        },
      });

      // Dynamic Tool Discovery: Unbind/expose requested tool suites for subsequent iterations
      if (toolCall.name === 'load_tool_suite' && execResult.success) {
        const resData = execResult.result as { loadedSuites?: ToolSuiteId[] };
        const loadedSuites = resData.loadedSuites || [];
        if (loadedSuites.length > 0) {
          const unlockedTools = filterToolsBySuites(
            loadedSuites,
            allToolDefinitions,
          );
          const existingNames = new Set(currentExposedTools.map((t) => t.name));
          let newlyAddedCount = 0;
          for (const nt of unlockedTools) {
            if (!existingNames.has(nt.name)) {
              currentExposedTools.push(nt);
              existingNames.add(nt.name);
              newlyAddedCount++;
            }
          }
          agentLogger.info(
            'agentLoop',
            `Unlocked tool suites [${loadedSuites.join(', ')}]. Added ${newlyAddedCount} tools. Total exposed: ${currentExposedTools.length}`,
          );
        }
      }

      if (options.signal?.aborted) {
        agentLogger.info(
          'agentLoop',
          'Tool finished but abort requested; stopping execution chain.',
        );
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({
          type: 'complete',
          finishReason: 'aborted',
          metrics: finalMetrics,
        });
        return {
          finalContent: accumulatedContent,
          thinking: serializeThinkingSegments(thinkingSegments),
          thinkingSegments,
          toolSteps,
          followUpChips,
          finishReason: 'aborted',
          metrics: finalMetrics,
        };
      }
    }

    // Feed tool results back into the conversation for the next model iteration
    conversationMessages.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  const finalMetrics = computeAggregatedMetrics();
  options.onEvent({
    type: 'complete',
    finishReason: 'max_iterations',
    metrics: finalMetrics,
  });
  return {
    finalContent: accumulatedContent,
    thinking: serializeThinkingSegments(thinkingSegments),
    thinkingSegments,
    toolSteps,
    followUpChips,
    finishReason: 'max_iterations',
    metrics: finalMetrics,
  };
}
