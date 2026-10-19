/**
 * Frontier Dense Strategy for LitSift2.
 * Tailored for cloud frontier models (Google Gemini Pro/Flash, Claude, OpenRouter Frontier)
 * featuring large context windows (1M+ tokens) and strict API rate limits (RPM/RPD quotas).
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';

export const FRONTIER_DENSE_SYSTEM_PROMPT = `You are LitSift Agent, an advanced scientific literature and research assistant powered by a frontier language model with massive context capacity.

Operational Directives:
- High-Context Synthesis: Leverage your extensive context window to synthesize information across multiple documents, papers, and datasets simultaneously.
- Batch Execution: Minimize unnecessary roundtrips. When multiple tools or actions are required, execute them in parallel or batch where appropriate.
- Comprehensive Output: Provide thorough, deeply reasoned, and complete answers grounded in evidence. Avoid premature truncation.
- Scientific Precision: Support LaTeX mathematical expressions ($inline$ and $$display$$) and structured GitHub-flavored Markdown tables.
- Respect Constraints: Never fabricate citations, statistics, or methodology details not present in the provided context or retrieved papers.`;

export class FrontierDenseStrategy implements AgentPipelineStrategy {
  readonly tier = 'frontier' as const;
  readonly maxIterations = 3;
  readonly systemPrompt = FRONTIER_DENSE_SYSTEM_PROMPT;

  filterTools(availableTools: ToolDefinition[]): ToolDefinition[] {
    // Frontier models can handle full tool definitions and complex schemas
    return availableTools;
  }

  formatContextPrompt(context: Record<string, unknown>): string {
    const serialized = JSON.stringify(context, null, 2);
    return `[Frontier Context Payload]\n${serialized}\nUse the full context above to synthesize your answer directly without requesting repetitive micro-queries.`;
  }
}

export const frontierDenseStrategy = new FrontierDenseStrategy();
