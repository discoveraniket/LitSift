/**
 * Strategy Resolver Factory for LitSift2.
 * Resolves the appropriate pipeline strategy based on the active model configuration.
 */

import { AgentPipelineStrategy, ModelTier, ResolvedModelTarget } from '../../types/agent';
import { frontierDenseStrategy } from './FrontierDenseStrategy';
import { localIterativeStrategy } from './LocalIterativeStrategy';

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
 * Resolves the appropriate pipeline strategy for a resolved model target.
 */
export function getStrategyForTarget(target: ResolvedModelTarget): AgentPipelineStrategy {
  return getStrategyByTier(target.tier);
}
