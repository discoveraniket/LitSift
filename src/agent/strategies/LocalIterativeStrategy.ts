/**
 * Local Iterative Strategy for LitSift2.
 * Tailored for local and fast open-weight models (Ollama, LM Studio, local vLLM, Nemotron)
 * featuring smaller context windows (8k-32k) and unlimited free RPM.
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';

export function buildLocalSystemPrompt(tools: ToolDefinition[]): string {
  const base = `You are LitSift Agent, a focused research assistant running on a local high-throughput model.

Operational Directives:
- Concise Output: Keep responses concise, objective, and dense with facts. Do not write filler commentary or speculative narrative.
- Scientific Precision: Support standard LaTeX mathematical expressions (inline \`$...$\` and display \`$$...$$\`) and structured GitHub-flavored Markdown.
- Respect Constraints: Never fabricate citations, statistics, or methodology details not present in the provided context.`;

  if (!tools || tools.length === 0) {
    return `${base}
- Active Capabilities: You currently have NO external tools registered. Answer directly and concisely based on your knowledge and the provided context. Do NOT claim or pretend to have external search, retrieval, or execution tools.`;
  }

  const toolNames = tools.map((t) => t.name).join(', ');
  return `${base}
- Step-by-Step ReAct: Focus on ONE atomic sub-task at a time. Plan, act, observe the result, then proceed.
- Active Tools Available: [${toolNames}]. Only invoke tools explicitly declared in the tools schema. Never invent or hallucinate undeclared tools.
- Tabular Extraction Priority: When requested to extract document data into the active grid or populate table rows from a paper, ALWAYS invoke \`extract_structured_rows\` directly. Do NOT manually chain \`paper_search_text\` and \`grid_insert_rows\`.
- Single Tool Invocation: When a tool is needed, invoke the exact tool with precise parameters. Wait for the tool result before taking the next step.
- Schema Accuracy: Strictly adhere to parameter definitions. Never hallucinate fields or values not specified in the tool schema.
- Context Economy: Respect memory limits by focusing strictly on the immediate observation and current objective.`;
}

export const LOCAL_ITERATIVE_SYSTEM_PROMPT = buildLocalSystemPrompt([]);

export class LocalIterativeStrategy implements AgentPipelineStrategy {
  readonly tier = 'local' as const;
  readonly maxIterations = 25;
  readonly systemPrompt = LOCAL_ITERATIVE_SYSTEM_PROMPT;

  getSystemPrompt(availableTools: ToolDefinition[]): string {
    return buildLocalSystemPrompt(availableTools);
  }

  filterTools(availableTools: ToolDefinition[]): ToolDefinition[] {
    // Exclude heavy bulk context tools to protect smaller local context windows
    return availableTools.filter((t) => t.name !== 'paper_read_full_context');
  }

  formatContextPrompt(context: Record<string, unknown>): string {
    const keys = Object.keys(context);
    if (keys.length === 0) return '';
    return `[Active Workspace Context: ${keys.join(', ')}]`;
  }
}

export const localIterativeStrategy = new LocalIterativeStrategy();
