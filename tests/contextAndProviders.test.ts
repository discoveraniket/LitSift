import { describe, expect, it } from 'vitest';
import {
  compactHistoryToBudget,
  computeSafeContextBudget,
  estimateTextTokens,
} from '../src/services/context/tokenBudget';
import { normalizeDoi } from '../src/services/doiMetadataService';
import {
  normalizeChatCompletionsUrl,
  parseOpenAiThinkingAndContent,
  parseProviderHttpError,
} from '../src/services/openAiCompatibleService';
import {
  computeStagedItems,
  isAutoAttachableTabFile,
} from '../src/services/context/contextSnapshotService';
import type { ResolvedModelTarget } from '../src/types/agent';

const localTarget: ResolvedModelTarget = {
  presetId: 'test',
  name: 'Test',
  modelId: 'test',
  provider: 'openai-compatible',
  dialect: 'ollama',
  tier: 'local',
  contextWindow: 10_000,
};

describe('context, provider, and metadata normalization', () => {
  it('estimates text and derives a bounded local context budget', () => {
    expect(estimateTextTokens('12345678')).toBe(2);
    const budget = computeSafeContextBudget(localTarget);
    expect(budget.contextWindow).toBe(10_000);
    expect(budget.maxHistoryTokens).toBe(2_500);
    expect(budget.maxAttachmentTokens).toBe(4_500);
  });

  it('compacts older history while preserving newest messages', () => {
    const history = [
      { role: 'user' as const, parts: [{ text: 'old '.repeat(100) }] },
      { role: 'model' as const, parts: [{ text: 'middle '.repeat(100) }] },
      { role: 'user' as const, parts: [{ text: 'new' }] },
    ];
    const result = compactHistoryToBudget(history, 20);
    expect(result.droppedTurns).toBeGreaterThan(0);
    expect(result.messages.at(-1)?.parts[0].text).toBe('new');
  });

  it('normalizes endpoints and parses reasoning tags', () => {
    expect(normalizeChatCompletionsUrl('http://localhost:11434/v1/')).toBe(
      'http://localhost:11434/v1/chat/completions',
    );
    expect(
      normalizeChatCompletionsUrl('http://localhost:11434/v1/chat/completions'),
    ).toContain('/chat/completions');
    expect(
      parseOpenAiThinkingAndContent('<think>reasoning</think>Answer'),
    ).toEqual({ thinking: 'reasoning', content: 'Answer' });
  });

  it('classifies provider errors and normalizes DOI values', () => {
    const error = parseProviderHttpError(
      429,
      'daily free-models-per-day limit',
      'openrouter',
    );
    expect(error.isRateLimit).toBe(true);
    expect(error.isDailyQuotaExhausted).toBe(true);
    expect(normalizeDoi('https://doi.org/10.1000/example.')).toBe(
      '10.1000/example',
    );
  });

  it('auto-stages standalone workspace files when no active paper is set', () => {
    expect(isAutoAttachableTabFile({ filePath: 'notes.md' })).toBe(true);
    expect(isAutoAttachableTabFile({ filePath: 'data.csv' })).toBe(true);
    expect(isAutoAttachableTabFile({ filePath: 'paper.pdf' })).toBe(false);
    expect(isAutoAttachableTabFile({})).toBe(false);

    const staged = computeStagedItems(
      {
        workspaceOpen: true,
        activeTab: {
          id: 'notes.md',
          title: 'notes.md',
          type: 'markdown',
          filePath: 'notes.md',
        },
        activePaper: null,
        activeGrid: null,
      },
      { ...localTarget, tier: 'frontier' },
      {},
      0,
      [],
      120,
    );

    expect(staged).toHaveLength(1);
    expect(staged[0]).toMatchObject({
      id: 'file:notes.md',
      kind: 'file',
      source: 'auto',
      mode: 'full',
      estimatedTokens: 120,
    });
  });

  it('does not double-stage a standalone file when activePaper is present or file is pinned', () => {
    const withPaper = computeStagedItems(
      {
        workspaceOpen: true,
        activeTab: {
          id: 'markdown/p1.md',
          title: 'p1.md',
          type: 'markdown',
          filePath: 'markdown/p1.md',
        },
        activePaper: {
          fileBase: 'p1',
          title: 'Paper One',
          formats: { hasPdf: true, hasMarkdown: true, hasLlmContext: false },
        },
        activeGrid: null,
      },
      localTarget,
    );
    expect(withPaper).toHaveLength(1);
    expect(withPaper[0].kind).toBe('paper');

    const withPinnedSameFile = computeStagedItems(
      {
        workspaceOpen: true,
        activeTab: {
          id: 'notes.md',
          title: 'notes.md',
          type: 'markdown',
          filePath: 'notes.md',
        },
        activePaper: null,
        activeGrid: null,
      },
      localTarget,
      {},
      0,
      [
        {
          id: 'file:notes.md',
          kind: 'file',
          label: 'notes.md',
          filePath: 'notes.md',
        },
      ],
    );
    expect(withPinnedSameFile).toHaveLength(1);
    expect(withPinnedSameFile[0].id).toBe('file:notes.md');
  });
});
