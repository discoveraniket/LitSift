/**
 * Local Iterative Strategy for LitSift2.
 * Tailored for local and fast open-weight models (Ollama, LM Studio, local vLLM, Nemotron, OpenRouter)
 * featuring smaller context windows (8k-32k) and unlimited or generous RPM.
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';
import { getStoredMetaToolingEnabled } from '../../services/modelConfigService';
import { LOAD_TOOL_SUITE_TOOL } from '../tools/registry';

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

  const hasMetaTool = tools.some((t) => t.name === 'load_tool_suite');
  const domainTools = tools.filter((t) => t.name !== 'load_tool_suite');

  let toolDirectives = '';

  if (hasMetaTool && domainTools.length === 0) {
    toolDirectives = `
- Dynamic Tool Discovery: You have access to on-demand tool suites to preserve your context window:
  * \`workspace\`: Inspect, read, create, write, rename, and manage files in the research workspace directory.
  * \`paper\`: Inspect paper metadata, read sections, search full text, and check triage status.
  * \`grid\`: Extract document data into tables, insert/update/merge rows and columns, and query grid schema.
  * \`ui\`: Switch tabs and navigate workbench panels.
- On-Demand Loading: When a user query requires reading papers, manipulating workspace files, or extracting data into the table, FIRST invoke \`load_tool_suite\` with the required suites (e.g. \`load_tool_suite({ suites: ["paper", "grid"] })\`). The tools will unlock immediately in the next step.
- Conversational Turns: For greetings, general literature questions, scientific concepts, or LaTeX explanations, respond directly without invoking any tools.`;
  } else {
    const toolNames = tools.map((t) => t.name).join(', ');
    toolDirectives = `
- Step-by-Step ReAct: Focus on ONE atomic sub-task at a time. Plan, act, observe the result, then proceed.
- Active Tools Available: [${toolNames}]. Only invoke tools explicitly declared in the tools schema. Never invent or hallucinate undeclared tools.
- Tabular Extraction Priority: When requested to extract document data into the active grid or populate table rows from a paper, ALWAYS invoke \`extract_structured_rows\` directly. When extracting multiple papers or all pending papers in the workspace, invoke batch mode via \`extract_structured_rows({ allPending: true })\` or \`extract_structured_rows({ paperIds: [...] })\`. Do NOT manually chain \`paper_search_text\` and \`grid_insert_rows\`.
- Minimal Extraction Confirmation: After \`extract_structured_rows\` completes, keep your final conversational response extremely concise (1-2 sentences stating the number of rows inserted and paper triage status). Never re-render the extracted rows or print markdown tables of the extracted data in the chat panel, as the rows are already dynamically populated into the user's interactive Data Grid.
- Single Tool Invocation: When a tool is needed, invoke the exact tool with precise parameters. Wait for the tool result before taking the next step.
- Schema Accuracy: Strictly adhere to parameter definitions. Never hallucinate fields or values not specified in the tool schema.
- Context Economy: Respect memory limits by focusing strictly on the immediate observation and current objective.`;
  }

  return `${base}${toolDirectives}`;
}

export const LOCAL_ITERATIVE_SYSTEM_PROMPT = buildLocalSystemPrompt([LOAD_TOOL_SUITE_TOOL.definition]);

export class LocalIterativeStrategy implements AgentPipelineStrategy {
  readonly tier = 'local' as const;
  readonly maxIterations = 25;
  readonly systemPrompt = LOCAL_ITERATIVE_SYSTEM_PROMPT;

  getSystemPrompt(availableTools: ToolDefinition[]): string {
    return buildLocalSystemPrompt(availableTools);
  }

  filterTools(availableTools: ToolDefinition[]): ToolDefinition[] {
    const isMetaToolingActive = getStoredMetaToolingEnabled();

    if (isMetaToolingActive) {
      // Initially expose only the load_tool_suite meta-tool
      const meta = availableTools.find((t) => t.name === 'load_tool_suite');
      return meta ? [meta] : [LOAD_TOOL_SUITE_TOOL.definition];
    }

    // Direct exposure mode (minus heavy full context tool)
    return availableTools.filter(
      (t) => t.name !== 'paper_read_full_context' && t.name !== 'load_tool_suite'
    );
  }

  formatContextPrompt(context: Record<string, unknown>): string {
    const keys = Object.keys(context);
    if (keys.length === 0) return '';
    return `[Active Workspace Context: ${keys.join(', ')}]`;
  }
}

export const localIterativeStrategy = new LocalIterativeStrategy();
