/**
 * Frontier Dense Strategy for LitSift2.
 * Tailored for cloud frontier models (Google Gemini Pro/Flash, Claude, OpenRouter Frontier)
 * featuring large context windows (1M+ tokens) and strict API rate limits (RPM/RPD quotas).
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';
import { buildFrontierDenseSystemPrompt, FRONTIER_DENSE_BASELINE_PROMPT } from '../../prompts';

export class FrontierDenseStrategy implements AgentPipelineStrategy {
  readonly tier = 'frontier' as const;
  readonly maxIterations = 20;
  readonly systemPrompt = FRONTIER_DENSE_BASELINE_PROMPT;

  getSystemPrompt(availableTools: ToolDefinition[]): string {
    return buildFrontierDenseSystemPrompt({ tools: availableTools });
  }

  filterTools(availableTools: ToolDefinition[]): ToolDefinition[] {
    // Frontier models have all domain tools exposed upfront; exclude meta-tooling to prevent wasted discovery turns
    return availableTools.filter((t) => t.name !== 'load_tool_suite');
  }

  formatContextPrompt(context: Record<string, unknown>): string {
    const serialized = JSON.stringify(context, null, 2);
    return `[Frontier Context Payload]\n${serialized}\nUse the full context above to synthesize your answer directly without requesting repetitive micro-queries.`;
  }
}

export const frontierDenseStrategy = new FrontierDenseStrategy();
