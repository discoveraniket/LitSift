/**
 * Multi-Turn ReAct Agent Loop for LitSift2.
 * Coordinates iterative tool execution and inference with telemetry logging.
 */

import {
  AgentLoopEvent,
  ToolCallInvocation,
} from '../../types/agent';
import { ToolStep } from '../../types/chat';
import {
  TOOL_DEFINITIONS,
  executeToolCall,
  ToolExecutionContext,
} from '../tools/registry';
import {
  sendGeminiWithTools,
  GeminiContentMessage,
} from '../../services/geminiService';
import { agentLogger } from '../telemetry/logger';

export interface RunAgentLoopOptions {
  apiKey?: string;
  model?: string;
  signal?: AbortSignal;
  maxIterations?: number;
  systemInstruction?: string;
  context?: ToolExecutionContext;
  onEvent: (event: AgentLoopEvent) => void;
}

export interface AgentLoopResult {
  finalContent: string;
  thinking?: string;
  toolSteps: ToolStep[];
  followUpChips?: string[];
  finishReason: 'completed' | 'max_iterations' | 'blocked' | 'aborted';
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
 * Execute the iterative ReAct loop.
 */
export async function runAgentLoop(
  history: GeminiContentMessage[],
  userPrompt: string,
  options: RunAgentLoopOptions
): Promise<AgentLoopResult> {
  const maxIterations = options.maxIterations || 5;
  const followUpChips: string[] = [];
  const toolSteps: ToolStep[] = [];

  const conversationMessages: GeminiContentMessage[] = [
    ...history,
    { role: 'user', parts: [{ text: userPrompt }] },
  ];

  let accumulatedContent = '';
  let accumulatedThinking = '';

  for (let iteration = 1; iteration <= maxIterations; iteration++) {
    if (options.signal?.aborted) {
      options.onEvent({ type: 'error', error: 'Agent execution aborted by user.' });
      return {
        finalContent: accumulatedContent,
        thinking: accumulatedThinking,
        toolSteps,
        followUpChips,
        finishReason: 'aborted',
      };
    }

    agentLogger.info('agentLoop', `Starting loop iteration ${iteration}/${maxIterations}`);

    options.onEvent({
      type: 'step_start',
      stepIndex: iteration,
      maxSteps: maxIterations,
    });

    let stepResponse;
    try {
      stepResponse = await sendGeminiWithTools({
        messages: conversationMessages,
        tools: TOOL_DEFINITIONS,
        systemInstruction: options.systemInstruction,
        apiKey: options.apiKey,
        model: options.model,
        signal: options.signal,
      });
    } catch (err: unknown) {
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

    if (stepResponse.thinking) {
      accumulatedThinking += (accumulatedThinking ? '\n' : '') + stepResponse.thinking;
      options.onEvent({ type: 'thinking', thinking: accumulatedThinking });
    }

    if (stepResponse.content) {
      accumulatedContent += (accumulatedContent ? '\n' : '') + stepResponse.content;
      options.onEvent({ type: 'message_chunk', text: stepResponse.content });
    }

    // If the model did not call any tools, the response is final
    if (!stepResponse.toolCalls || stepResponse.toolCalls.length === 0) {
      agentLogger.info('agentLoop', `Iteration ${iteration} concluded with no tool calls. Loop complete.`);
      options.onEvent({ type: 'complete', finishReason: 'completed' });
      return {
        finalContent: accumulatedContent,
        thinking: accumulatedThinking,
        toolSteps,
        followUpChips,
        finishReason: 'completed',
      };
    }

    // Append model output with function calls to transcript, preserving exact thought_signatures
    const modelPartsToAppend = stepResponse.rawModelParts && stepResponse.rawModelParts.length > 0
      ? stepResponse.rawModelParts
      : [
          ...(stepResponse.content ? [{ text: stepResponse.content }] : []),
          ...stepResponse.toolCalls.map((tc) => ({
            functionCall: {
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
    const functionResponseParts = [];

    for (const toolCall of stepResponse.toolCalls) {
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

      const startTime = performance.now();
      const execResult = await executeToolCall(
        toolCall.id,
        toolCall.name,
        toolCall.args,
        options.context
      );
      const elapsed = Math.round(performance.now() - startTime);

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
          name: toolCall.name,
          response: execResult.result,
        },
      });
    }

    // Feed tool results back into the conversation for the next model iteration
    conversationMessages.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  options.onEvent({ type: 'complete', finishReason: 'max_iterations' });
  return {
    finalContent: accumulatedContent,
    thinking: accumulatedThinking,
    toolSteps,
    followUpChips,
    finishReason: 'max_iterations',
  };
}
