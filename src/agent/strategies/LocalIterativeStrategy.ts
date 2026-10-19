/**
 * Local Iterative Strategy for LitSift2.
 * Tailored for local and fast open-weight models (Ollama, LM Studio, local vLLM)
 * featuring smaller context windows (8k-32k) and unlimited free RPM.
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';

export const LOCAL_ITERATIVE_SYSTEM_PROMPT = `You are LitSift Agent, a focused research assistant running on a local high-throughput model.

Operational Directives:
- Step-by-Step ReAct: Focus on ONE atomic sub-task at a time. Plan, act, observe the result, then proceed.
- Concise Output: Keep responses concise, objective, and dense with facts. Do not write filler commentary or speculative narrative.
- Single Tool Invocation: When a tool is needed, invoke the exact tool with precise parameters. Wait for the tool result before taking the next step.
- Schema Accuracy: Strictly adhere to parameter definitions. Never hallucinate fields or values not specified in the tool schema.
- Context Economy: Respect memory limits by focusing strictly on the immediate observation and current objective.`;

export class LocalIterativeStrategy implements AgentPipelineStrategy {
  readonly tier = 'local' as const;
  readonly maxIterations = 25;
  readonly systemPrompt = LOCAL_ITERATIVE_SYSTEM_PROMPT;

  filterTools(availableTools: ToolDefinition[]): ToolDefinition[] {
    // Return lean available tools for local model comprehension
    return availableTools;
  }

  formatContextPrompt(context: Record<string, unknown>): string {
    const keys = Object.keys(context);
    if (keys.length === 0) return '';
    return `[Active Workspace Context: ${keys.join(', ')}]`;
  }
}

export const localIterativeStrategy = new LocalIterativeStrategy();
