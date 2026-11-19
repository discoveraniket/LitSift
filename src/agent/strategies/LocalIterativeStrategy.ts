/**
 * Local Iterative Strategy for LitSift2.
 * Tailored for local and fast open-weight models (Ollama, LM Studio, local vLLM, Nemotron, OpenRouter)
 * featuring smaller context windows (8k-32k) and unlimited or generous RPM.
 */

import { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';
import { getStoredMetaToolingEnabled } from '../../services/modelConfigService';
import { LOAD_TOOL_SUITE_TOOL } from '../tools/registry';
import { buildLocalIterativeSystemPrompt, LOCAL_ITERATIVE_BASELINE_PROMPT } from '../../prompts';

export class LocalIterativeStrategy implements AgentPipelineStrategy {
  readonly tier = 'local' as const;
  readonly maxIterations = 25;
  readonly systemPrompt = LOCAL_ITERATIVE_BASELINE_PROMPT;

  getSystemPrompt(availableTools: ToolDefinition[]): string {
    return buildLocalIterativeSystemPrompt({ tools: availableTools });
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
