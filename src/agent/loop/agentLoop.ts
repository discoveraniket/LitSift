/**
 * Multi-Turn ReAct Agent Loop for LitSift2.
 * Coordinates iterative tool execution and inference with telemetry logging
 * across multi-provider backends (Google Gemini and OpenAI-compatible endpoints)
 * using the Strategy Pattern.
 */

import {
  AgentLoopEvent,
  ToolCallInvocation,
  AgentPipelineStrategy,
  ModelProviderType,
} from '../../types/agent';
import { ToolStep, PerformanceMetrics, ThinkingEffort } from '../../types/chat';
import {
  getRegisteredToolDefinitions,
  executeToolCall,
  ToolExecutionContext,
  filterToolsBySuites,
  ToolSuiteId,
} from '../tools/registry';
import {
  sendGeminiWithTools,
  GeminiContentMessage,
  GeminiContentPart,
} from '../../services/geminiService';
import {
  sendOpenAiCompatibleWithTools,
  OpenAiMessage,
  getLocalEndpointUrl,
  resolveApiKeyForEndpoint,
  getAllAvailableModels,
} from '../../services/openAiCompatibleService';
import { getStrategyForModel } from '../strategies';
import { agentLogger } from '../telemetry/logger';

export interface RunAgentLoopOptions {
  apiKey?: string;
  endpointUrl?: string;
  model?: string;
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
  toolSteps: ToolStep[];
  followUpChips?: string[];
  finishReason: 'completed' | 'max_iterations' | 'blocked' | 'aborted';
  metrics?: PerformanceMetrics;
}

function mapToolToBadge(name: string): string {
  return `tool:${name}`;
}

function mapToolToIcon(name: string): ToolStep['iconType'] {
  if (name.includes('search') || name.includes('query')) return 'search';
  if (name.includes('read') || name.includes('doc') || name.includes('file')) return 'code';
  if (name.includes('terminal') || name.includes('shell')) return 'terminal';
  return 'tool';
}

/**
 * Resolves the provider API protocol for a given model or endpoint.
 */
export function resolveProviderForModel(modelId?: string, endpointUrl?: string): ModelProviderType {
  const found = getAllAvailableModels().find((m) => m.id === modelId);
  if (found) {
    return found.provider;
  }
  if (endpointUrl && endpointUrl.trim().length > 0) {
    return 'openai-compatible';
  }
  const lower = (modelId || '').toLowerCase();
  if (
    lower.includes('ollama') ||
    lower.includes('lmstudio') ||
    lower.includes('openrouter') ||
    lower.includes('openai') ||
    lower.includes('nemotron') ||
    lower.includes('local')
  ) {
    return 'openai-compatible';
  }
  return 'gemini';
}

/**
 * Converts internal GeminiContentMessage transcript to OpenAI-compatible messages.
 */
export function convertTranscriptToOpenAiMessages(
  messages: GeminiContentMessage[]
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
          id: (p.functionCall?.id as string) || `call-${p.functionCall?.name || 'tool'}-${idx}`,
          type: 'function' as const,
          function: {
            name: p.functionCall!.name,
            arguments: JSON.stringify(p.functionCall!.args || {}),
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
          const resp = fr.functionResponse!;
          openAiMessages.push({
            role: 'tool',
            tool_call_id: (resp.id as string) || `call-${resp.name}`,
            name: resp.name,
            content: typeof resp.response === 'string' ? resp.response : JSON.stringify(resp.response),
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
  options: RunAgentLoopOptions
): Promise<AgentLoopResult> {
  const strategy = options.strategy || getStrategyForModel(options.model);
  const maxIterations = options.maxIterations ?? strategy.maxIterations;
  const allToolDefinitions = getRegisteredToolDefinitions();
  const currentExposedTools = [...strategy.filterTools(allToolDefinitions)];
  let currentSystemInstruction =
    options.systemInstruction ||
    (strategy.getSystemPrompt ? strategy.getSystemPrompt(currentExposedTools) : strategy.systemPrompt);

  const modelOption = getAllAvailableModels().find((m) => m.id === options.model);
  const endpointUrl = options.endpointUrl || modelOption?.endpointUrl;
  const provider = resolveProviderForModel(options.model, endpointUrl);

  const followUpChips: string[] = [];
  const toolSteps: ToolStep[] = [];

  const conversationMessages: GeminiContentMessage[] = [
    ...history,
    { role: 'user', parts: [{ text: userPrompt }] },
  ];

  let accumulatedContent = '';
  let accumulatedThinking = '';

  agentLogger.info('agentLoop', 'Initiating Agent Loop', {
    model: options.model,
    provider,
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
    const ttftMs = firstTokenTimeMs ?? latestMetrics?.ttftMs ?? overallTotalTimeMs;
    const activeGenSec = cumulativeActiveGenMs > 50 ? cumulativeActiveGenMs / 1000 : overallTotalTimeMs / 1000;
    const tokensPerSec =
      cumulativeOutputTokens > 0 && activeGenSec > 0.05
        ? Math.round((cumulativeOutputTokens / activeGenSec) * 10) / 10
        : latestMetrics?.tokensPerSec;

    return {
      ttftMs,
      totalTimeMs: overallTotalTimeMs,
      tokensPerSec,
      activeGenMs: cumulativeActiveGenMs,
      reasoningTokens: cumulativeReasoningTokens > 0 ? cumulativeReasoningTokens : undefined,
      contextTokens: latestContextTokens ?? latestMetrics?.contextTokens,
      cachedTokens: latestCachedTokens ?? latestMetrics?.cachedTokens,
      outputTokens: cumulativeOutputTokens > 0 ? cumulativeOutputTokens : latestMetrics?.outputTokens,
      totalTokens: latestContextTokens ? latestContextTokens + cumulativeOutputTokens : latestMetrics?.totalTokens,
    };
  };

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    if (options.signal?.aborted) {
      agentLogger.info('agentLoop', `Loop halted mid-flight by user.`);
      const finalMetrics = computeAggregatedMetrics();
      options.onEvent({ type: 'complete', finishReason: 'aborted', metrics: finalMetrics });
      return {
        finalContent: accumulatedContent,
        thinking: accumulatedThinking,
        toolSteps,
        followUpChips,
        finishReason: 'aborted',
        metrics: finalMetrics,
      };
    }

    agentLogger.info('agentLoop', `Starting loop iteration ${iteration}/${maxIterations}`);

    options.onEvent({
      type: 'step_start',
      stepIndex: iteration,
      maxSteps: maxIterations,
    });

    let stepResponse: {
      content: string;
      thinking?: string;
      toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }>;
      rawModelParts?: GeminiContentPart[];
      metrics?: PerformanceMetrics;
    };

    let lastDispatchedContentLength = 0;
    let isFirstContentChunkOfStep = true;

    const handleStreamChunk = (
      _delta: string,
      streamState: { thinking?: string; content: string; metrics?: PerformanceMetrics }
    ) => {
      if (streamState.metrics) {
        latestMetrics = streamState.metrics;
        if (firstTokenTimeMs === undefined && streamState.metrics.ttftMs !== undefined) {
          firstTokenTimeMs = streamState.metrics.ttftMs;
        }
        if (streamState.metrics.cachedTokens !== undefined) {
          latestCachedTokens = streamState.metrics.cachedTokens;
        }
      }

      if (streamState.thinking) {
        const fullThinking = accumulatedThinking
          ? `${accumulatedThinking}\n${streamState.thinking}`
          : streamState.thinking;
        options.onEvent({ type: 'thinking', thinking: fullThinking });
      }

      if (streamState.content.length > lastDispatchedContentLength) {
        let contentDelta = streamState.content.slice(lastDispatchedContentLength);
        lastDispatchedContentLength = streamState.content.length;

        if (isFirstContentChunkOfStep && accumulatedContent.trim().length > 0) {
          contentDelta = '\n\n' + contentDelta;
          isFirstContentChunkOfStep = false;
        }
        options.onEvent({ type: 'message_chunk', text: contentDelta });
      }
    };

    try {
      if (provider === 'gemini') {
        stepResponse = await sendGeminiWithTools({
          messages: conversationMessages,
          tools: currentExposedTools,
          systemInstruction: currentSystemInstruction,
          apiKey: options.apiKey,
          model: options.model,
          signal: options.signal,
          thinkingEffort: options.thinkingEffort,
          onChunk: handleStreamChunk,
        });
      } else {
        const effectiveEndpointUrl = endpointUrl || getLocalEndpointUrl();
        const openAiMessages = convertTranscriptToOpenAiMessages(conversationMessages);
        const result = await sendOpenAiCompatibleWithTools({
          messages: openAiMessages,
          tools: currentExposedTools,
          systemInstruction: currentSystemInstruction,
          apiKey: options.apiKey || resolveApiKeyForEndpoint(effectiveEndpointUrl),
          endpointUrl: effectiveEndpointUrl,
          model: options.model,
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
        (err instanceof Error && (err.name === 'AbortError' || err.message.toLowerCase().includes('abort')))
      ) {
        agentLogger.info('agentLoop', `Iteration ${iteration} stream aborted by user.`);
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({ type: 'complete', finishReason: 'aborted', metrics: finalMetrics });
        return {
          finalContent: accumulatedContent,
          thinking: accumulatedThinking,
          toolSteps,
          followUpChips,
          finishReason: 'aborted',
          metrics: finalMetrics,
        };
      }

      const errMsg = err instanceof Error ? err.message : String(err);
      agentLogger.error('agentLoop', `Iteration ${iteration} failed: ${errMsg}`);
      options.onEvent({ type: 'error', error: errMsg });
      return {
        finalContent: accumulatedContent,
        thinking: accumulatedThinking,
        toolSteps,
        followUpChips,
        finishReason: 'blocked',
      };
    }

    if (stepResponse.metrics) {
      latestMetrics = stepResponse.metrics;
      if (firstTokenTimeMs === undefined && stepResponse.metrics.ttftMs !== undefined) {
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
      const stepGenMs = stepResponse.metrics.activeGenMs ?? (
        stepResponse.metrics.totalTimeMs && stepResponse.metrics.ttftMs !== undefined
          ? Math.max(0, stepResponse.metrics.totalTimeMs - stepResponse.metrics.ttftMs)
          : stepResponse.metrics.totalTimeMs || 0
      );
      cumulativeActiveGenMs += stepGenMs;
    }

    // Flush any remaining content that wasn't dispatched during chunk streaming
    if (stepResponse.content.length > lastDispatchedContentLength) {
      let remaining = stepResponse.content.slice(lastDispatchedContentLength);
      if (isFirstContentChunkOfStep && accumulatedContent.trim().length > 0) {
        remaining = '\n\n' + remaining;
      }
      options.onEvent({ type: 'message_chunk', text: remaining });
    }

    if (stepResponse.thinking) {
      accumulatedThinking = (accumulatedThinking ? `${accumulatedThinking}\n` : '') + stepResponse.thinking;
      options.onEvent({ type: 'thinking', thinking: accumulatedThinking });
    }

    if (stepResponse.content) {
      accumulatedContent = (accumulatedContent ? `${accumulatedContent}\n\n` : '') + stepResponse.content;
    }

    // If the model did not call any tools, the response is final
    if (!stepResponse.toolCalls || stepResponse.toolCalls.length === 0) {
      agentLogger.info('agentLoop', `Iteration ${iteration} concluded with no tool calls. Loop complete.`);
      const finalMetrics = computeAggregatedMetrics();
      options.onEvent({ type: 'complete', finishReason: 'completed', metrics: finalMetrics });
      return {
        finalContent: accumulatedContent,
        thinking: accumulatedThinking,
        toolSteps,
        followUpChips,
        finishReason: 'completed',
        metrics: finalMetrics,
      };
    }

    // Append model output with function calls to transcript
    const modelPartsToAppend: GeminiContentPart[] = stepResponse.rawModelParts && stepResponse.rawModelParts.length > 0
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
        agentLogger.info('agentLoop', 'Halting tool execution chain mid-flight due to abort.');
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({ type: 'complete', finishReason: 'aborted', metrics: finalMetrics });
        return {
          finalContent: accumulatedContent,
          thinking: accumulatedThinking,
          toolSteps,
          followUpChips,
          finishReason: 'aborted',
          metrics: finalMetrics,
        };
      }

      agentLogger.tool('agentLoop', `Executing tool: ${toolCall.name}`, toolCall.args);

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

      let subAgentThinkingStarted = false;
      const startTime = performance.now();
      const execResult = await executeToolCall(
        toolCall.id,
        toolCall.name,
        toolCall.args,
        {
          ...options.context,
          model: options.model,
          apiKey: options.apiKey,
          endpointUrl: options.endpointUrl,
          signal: options.signal,
          onThinking: (chunk: string) => {
            if (!subAgentThinkingStarted) {
              subAgentThinkingStarted = true;
              accumulatedThinking += (accumulatedThinking ? '\n\n' : '') + ':::subagent\n';
            }
            accumulatedThinking += chunk;
            options.onEvent({ type: 'thinking', thinking: accumulatedThinking });
          },
        }
      );
      if (subAgentThinkingStarted) {
        accumulatedThinking += '\n:::\n';
        options.onEvent({ type: 'thinking', thinking: accumulatedThinking });
      }
      const elapsed = Math.round(performance.now() - startTime);

      // Roll up sub-agent execution metrics into the turn's aggregated performance
      if (execResult.result && typeof execResult.result === 'object') {
        const resObj = execResult.result as Record<string, unknown>;
        if (resObj.metrics && typeof resObj.metrics === 'object') {
          const m = resObj.metrics as PerformanceMetrics;
          if (m.outputTokens) {
            cumulativeOutputTokens += m.outputTokens;
          }
          if (m.contextTokens && (!latestContextTokens || m.contextTokens > latestContextTokens)) {
            latestContextTokens = m.contextTokens;
          }
          if (m.cachedTokens) {
            latestCachedTokens = (latestCachedTokens || 0) + m.cachedTokens;
          }
          if (m.reasoningTokens) {
            cumulativeReasoningTokens += m.reasoningTokens;
          }
          const subGenMs = m.activeGenMs ?? (
            m.totalTimeMs && m.ttftMs !== undefined
              ? Math.max(0, m.totalTimeMs - m.ttftMs)
              : m.totalTimeMs || elapsed
          );
          cumulativeActiveGenMs += subGenMs;
        }
      }

      toolStep.status = execResult.success ? 'completed' : 'error';
      toolStep.durationText = `${elapsed}ms`;
      toolStep.output = JSON.stringify(execResult.result);

      agentLogger.tool('agentLoop', `Tool finished: ${toolCall.name} in ${elapsed}ms`, execResult.result);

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
          const unlockedTools = filterToolsBySuites(loadedSuites, allToolDefinitions);
          const existingNames = new Set(currentExposedTools.map((t) => t.name));
          let newlyAddedCount = 0;
          for (const nt of unlockedTools) {
            if (!existingNames.has(nt.name)) {
              currentExposedTools.push(nt);
              existingNames.add(nt.name);
              newlyAddedCount++;
            }
          }
          if (strategy.getSystemPrompt) {
            currentSystemInstruction = strategy.getSystemPrompt(currentExposedTools);
          }
          agentLogger.info(
            'agentLoop',
            `Unlocked tool suites [${loadedSuites.join(', ')}]. Added ${newlyAddedCount} tools. Total exposed: ${currentExposedTools.length}`
          );
        }
      }

      if (options.signal?.aborted) {
        agentLogger.info('agentLoop', 'Tool finished but abort requested; stopping execution chain.');
        const finalMetrics = computeAggregatedMetrics();
        options.onEvent({ type: 'complete', finishReason: 'aborted', metrics: finalMetrics });
        return {
          finalContent: accumulatedContent,
          thinking: accumulatedThinking,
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
  options.onEvent({ type: 'complete', finishReason: 'max_iterations', metrics: finalMetrics });
  return {
    finalContent: accumulatedContent,
    thinking: accumulatedThinking,
    toolSteps,
    followUpChips,
    finishReason: 'max_iterations',
    metrics: finalMetrics,
  };
}
