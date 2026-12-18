/**
 * Local Iterative Strategy for litsift.
 * Tailored for local and fast open-weight models (Ollama, LM Studio, local vLLM, Nemotron, OpenRouter)
 * featuring smaller context windows (8k-32k) and unlimited or generous RPM.
 */

import type { AgentPipelineStrategy, ToolDefinition } from '../../types/agent';
import { getStoredMetaToolingEnabled } from '../../services/modelConfigService';
import { LOCAL_CORE_TOOL_NAMES } from '../tools/metaTools';
import {
  buildLocalIterativeSystemPrompt,
  LOCAL_ITERATIVE_BASELINE_PROMPT,
} from '../../prompts';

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
      // Option B: Fixed lightweight read-only core + load_tool_suite (write/admin tools load on-demand)
      const coreSet = new Set(LOCAL_CORE_TOOL_NAMES);
      return availableTools.filter((t) => coreSet.has(t.name));
    }

    // Direct exposure mode (minus heavy full context tool)
    return availableTools.filter(
      (t) =>
        t.name !== 'paper_read_full_context' && t.name !== 'load_tool_suite',
    );
  }
}

export const localIterativeStrategy = new LocalIterativeStrategy();
