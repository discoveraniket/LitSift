/**
 * Strategy Resolver Factory for LitSift2.
 * Resolves the appropriate pipeline strategy based on the active model configuration.
 */

import { AgentPipelineStrategy, ModelTier } from '../../types/agent';
import { AIModelOption } from '../../types/chat';
import { frontierDenseStrategy } from './FrontierDenseStrategy';
import { localIterativeStrategy } from './LocalIterativeStrategy';
import { getAllAvailableModels } from '../../services/openAiCompatibleService';

/**
 * Returns the strategy singleton corresponding to a model tier.
 */
export function getStrategyByTier(tier: ModelTier): AgentPipelineStrategy {
  switch (tier) {
    case 'local':
      return localIterativeStrategy;
    case 'frontier':
    default:
      return frontierDenseStrategy;
  }
}

/**
 * Resolves the appropriate pipeline strategy for a given model ID or model option.
 */
export function getStrategyForModel(model?: string | AIModelOption): AgentPipelineStrategy {
  if (!model) {
    return frontierDenseStrategy;
  }

  // If already an AIModelOption object
  if (typeof model === 'object') {
    return getStrategyByTier(model.tier);
  }

  // Look up in available models catalog (including custom presets)
  const found = getAllAvailableModels().find((m) => m.id === model);
  if (found) {
    return getStrategyByTier(found.tier);
  }

  // Heuristic detection based on model string naming conventions
  const lower = model.toLowerCase();
  if (
    lower.includes('ollama') ||
    lower.includes('lmstudio') ||
    lower.includes('nemotron') ||
    lower.includes('local') ||
    lower.startsWith('llama') ||
    lower.startsWith('qwen') ||
    lower.startsWith('mistral') ||
    lower.startsWith('gemma') ||
    lower.startsWith('phi')
  ) {
    return localIterativeStrategy;
  }

  return frontierDenseStrategy;
}
