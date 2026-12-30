/**
 * Extraction Sub-Agent for litsift.
 *
 * Performs a focused single-pass extraction to produce multi-row structured data
 * from a research paper using the active Schema Contract. Handles:
 *   - Prompt construction from the schema contract + optional orchestrator guidance
 *   - Single JSON-output LLM call (no tool use; mechanical-only retries for 429s / JSON syntax)
 *   - Deterministic per-row validation (quarantining failing rows without dropping valid siblings)
 *   - Insertion of validated rows with provenance hygiene
 *   - Lossless reporting of outcome status and rejected diagnostics back to the Main Agent
 *
 * Provider-agnostic: works with Gemini and any OpenAI-compatible endpoint.
 */

import type {
  ExtractionOutcomeStatus,
  ExtractionSchemaContract,
  ResolvedModelTarget,
} from '../types/agent';
import type { PerformanceMetrics } from '../types/chat';
import { callLlmForJson } from './extractionSubAgent/llmClient';
import { agentLogger } from './telemetry/logger';
import type { ExtractionDocumentSource } from './adapters/documentIngestionAdapter';
import {
  normalizeDoi,
  type ResolvedDoiMetadata,
} from '../services/doiMetadataService';
import { parseRateLimitDelay, sleepWithSignal } from '../utils/rateLimitUtils';
import { buildStructuredExtractionPrompt } from '../prompts';
import {
  computeSafeContextBudget,
  estimateTextTokens,
  formatTokensShort,
} from '../services/context/tokenBudget';
import { aggregatePerformanceMetrics } from '../utils/performanceMetrics';
import type {
  ExtractionSubAgentResult,
  ParsedExtractionPayload,
} from './extractionSubAgent/types';
import { parseExtractionPayload } from './extractionSubAgent/jsonParser';

export type {
  ExtractionSubAgentResult,
  ParsedExtractionPayload,
  ValidationResult,
} from './extractionSubAgent/types';
export {
  parseExtractionPayload,
  repairMalformedJson,
} from './extractionSubAgent/jsonParser';

import { validateExtractedRows } from './extractionSubAgent/validator';
export { validateExtractedRows } from './extractionSubAgent/validator';

import { insertValidatedRows } from './extractionSubAgent/gridInsertion';

// ---------------------------------------------------------------------------
// Main Entry Point
// ---------------------------------------------------------------------------

export async function runExtractionSubAgent(options: {
  documentSource?: ExtractionDocumentSource;
  paperText?: string;
  paperDoi: string;
  paperTitle: string;
  paperFileBase?: string;
  contract: ExtractionSchemaContract;
  resolvedMetadata?: ResolvedDoiMetadata | null;
  unresolvedMetadataColumns?: string[];
  frontMatterHint?: string;
  guidance?: string;
  target: ResolvedModelTarget;
  signal?: AbortSignal;
  onThinking?: (delta: string, meta?: { label?: string }) => void;
}): Promise<ExtractionSubAgentResult> {
  const {
    paperDoi,
    paperTitle,
    paperFileBase,
    contract,
    resolvedMetadata,
    unresolvedMetadataColumns,
    frontMatterHint,
    guidance,
  } = options;

  const docSource: ExtractionDocumentSource = options.documentSource || {
    kind: 'text',
    text: options.paperText || '',
    sourceDescription: 'legacy paperText parameter',
  };

  const rowKeyDescription =
    contract.rowKey.length > 0
      ? contract.rowKey.join(' × ')
      : 'single entity per row';

  agentLogger.info('extractionSubAgent', 'Starting extraction', {
    rowKey: contract.rowKey,
    allColumns: contract.allColumns.length,
    paperDoi,
    sourceKind: docSource.kind,
    presetId: options.target.presetId,
    model: options.target.modelId,
    dialect: options.target.dialect,
    hasGuidance: Boolean(guidance?.trim()),
  });

  const subAgentLabel = `Extraction Sub-agent · ${options.target.name} (${options.target.dialect})`;
  const emitThinking = (delta: string) => {
    options.onThinking?.(delta, { label: subAgentLabel });
  };
  emitThinking('');

  const attemptMetrics: PerformanceMetrics[] = [];
  const MAX_RATE_LIMIT_RETRIES = 2;
  const MAX_SYNTAX_RETRIES = 1;
  let rateLimitRetries = 0;
  let syntacticRetries = 0;
  let priorSyntaxError: string | undefined;
  let attemptCount = 0;
  let budgetChecked = false;

  const buildFailedResult = (
    errorSummary: string,
  ): ExtractionSubAgentResult => ({
    success: false,
    status: 'failed',
    insertedCount: 0,
    skippedCount: 0,
    insertedRowKeys: [],
    rejectedCandidates: [],
    syntacticRetries,
    rateLimitRetries,
    contract,
    rowKeyDescription,
    metrics: aggregatePerformanceMetrics(attemptMetrics),
    errorSummary,
  });

  while (true) {
    if (options.signal?.aborted) {
      return buildFailedResult('Extraction aborted by user.');
    }

    const prompt = buildStructuredExtractionPrompt({
      contract,
      documentSource: docSource,
      paperDoi,
      unresolvedMetadataColumns,
      frontMatterHint,
      priorSyntaxError,
      guidance,
    });

    if (
      !budgetChecked &&
      docSource.kind === 'text' &&
      options.target.contextWindow !== undefined
    ) {
      budgetChecked = true;
      const budget = computeSafeContextBudget(options.target);
      const estPromptTokens = estimateTextTokens(prompt);
      if (estPromptTokens > budget.maxExtractionInputTokens) {
        const msg =
          `Paper text (~${formatTokensShort(estPromptTokens)} tokens) may exceed the safe extraction budget ` +
          `(${formatTokensShort(budget.maxExtractionInputTokens)} tokens for ${options.target.name}, ` +
          `context window ${formatTokensShort(budget.contextWindow)}). Proceeding anyway.`;
        agentLogger.warn('extractionSubAgent', msg);
        emitThinking(`\n\n[Warning: ${msg}]\n\n`);
      }
    }

    attemptCount++;
    agentLogger.info('extractionSubAgent', `LLM call attempt ${attemptCount}`);

    let rawContent: string;
    let finishReason: string | undefined;
    try {
      const llmResult = await callLlmForJson(prompt, {
        target: options.target,
        pdfBase64:
          docSource.kind === 'pdf_base64' ? docSource.base64 : undefined,
        signal: options.signal,
        onThinking: emitThinking,
      });
      rawContent = llmResult.content;
      finishReason = llmResult.finishReason;
      if (llmResult.metrics) {
        attemptMetrics.push(llmResult.metrics);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      agentLogger.error('extractionSubAgent', `LLM call failed: ${msg}`);

      // Mechanical rate-limit backoff (independent counter, up to 2 attempts)
      const rateInfo = parseRateLimitDelay(msg, rateLimitRetries, {
        minCooldownMs: 60000,
      });
      if (rateInfo.isRateLimit && rateLimitRetries < MAX_RATE_LIMIT_RETRIES) {
        const delayMs = Math.max(60000, rateInfo.retryAfterMs || 60000);
        const delaySec = Math.round(delayMs / 1000);
        emitThinking(
          `\n\n[Rate limit encountered (429). Waiting ${delaySec}s for quota window to reset before retrying extraction...]\n\n`,
        );
        agentLogger.warn(
          'extractionSubAgent',
          `Rate limit hit. Waiting ${delaySec}s cooldown before retry ${rateLimitRetries + 1}/${MAX_RATE_LIMIT_RETRIES}...`,
        );
        try {
          await sleepWithSignal(delayMs, options.signal);
          rateLimitRetries++;
          continue;
        } catch {
          return buildFailedResult(
            'Extraction aborted during rate limit pause.',
          );
        }
      }

      return buildFailedResult(`LLM call failed: ${msg}`);
    }

    const isBlocked =
      finishReason === 'SAFETY' ||
      finishReason === 'RECITATION' ||
      finishReason === 'content_filter';
    if (isBlocked) {
      const msg = `Extraction response was blocked by provider safety/content filter (finishReason: "${finishReason}").`;
      agentLogger.warn('extractionSubAgent', msg);
      return buildFailedResult(msg);
    }

    const isTokenLimit =
      finishReason === 'MAX_TOKENS' || finishReason === 'length';
    if (isTokenLimit) {
      const msg = `Extraction generation halted by provider at max output tokens (finishReason: "${finishReason}") before closing JSON.`;
      agentLogger.warn('extractionSubAgent', msg);
      if (syntacticRetries < MAX_SYNTAX_RETRIES) {
        priorSyntaxError =
          'Response was truncated at max output tokens. Keep values concise and close the JSON object completely.';
        syntacticRetries++;
        continue;
      }
      return buildFailedResult(msg);
    }

    let parsedPayload: ParsedExtractionPayload;
    try {
      parsedPayload = parseExtractionPayload(rawContent);
    } catch (parseErr: unknown) {
      const msg = `JSON syntax error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`;
      agentLogger.warn('extractionSubAgent', msg);
      if (syntacticRetries < MAX_SYNTAX_RETRIES) {
        priorSyntaxError = msg;
        syntacticRetries++;
        continue;
      }
      return buildFailedResult(msg);
    }

    // Single-pass per-row validation: partition valid rows from quarantined diagnostics (no semantic retries)
    const { valid, rejected } = validateExtractedRows(
      parsedPayload.rows,
      contract,
    );

    const insertOutcome =
      valid.length > 0
        ? insertValidatedRows(
            valid,
            paperDoi,
            paperTitle,
            paperFileBase,
            resolvedMetadata,
            unresolvedMetadataColumns,
            parsedPayload.paperMeta,
            parsedPayload.paperMetaEvidence,
            contract.rowKey,
          )
        : {
            insertedCount: 0,
            skippedCount: 0,
            insertedRowKeys: [] as Array<Record<string, string>>,
            extractedDoi: normalizeDoi(paperDoi) || undefined,
          };

    let status: ExtractionOutcomeStatus;
    let errorSummary: string | undefined;
    if (valid.length > 0 && rejected.length === 0) {
      status = 'clean';
    } else if (valid.length > 0 && rejected.length > 0) {
      status = 'partial';
      errorSummary = `${rejected.length} extracted candidate row(s) were quarantined due to schema/rowKey validation rules.`;
    } else if (rejected.length > 0) {
      status = 'blocked_by_schema';
      errorSummary = `All ${rejected.length} extracted candidate row(s) were blocked by schema validation (0 inserted).`;
    } else {
      status = 'empty';
      errorSummary =
        'Extraction returned 0 observation rows matching the schema.';
    }

    agentLogger.info('extractionSubAgent', 'Extraction complete', {
      status,
      insertedCount: insertOutcome.insertedCount,
      skippedCount: insertOutcome.skippedCount,
      rejectedCount: rejected.length,
      syntacticRetries,
      rateLimitRetries,
      extractedDoi: insertOutcome.extractedDoi,
    });

    return {
      success: true,
      status,
      insertedCount: insertOutcome.insertedCount,
      skippedCount: insertOutcome.skippedCount,
      insertedRowKeys: insertOutcome.insertedRowKeys,
      rejectedCandidates: rejected,
      syntacticRetries,
      rateLimitRetries,
      contract,
      rowKeyDescription,
      extractedDoi: insertOutcome.extractedDoi,
      extractedPaperMeta: parsedPayload.paperMeta,
      metrics: aggregatePerformanceMetrics(attemptMetrics),
      errorSummary,
    };
  }
}

/**
 * Lightweight single-call LLM extraction for unresolved paper-level metadata
 * (Corresponding Author, Author Email, Author Institution, Author ORCID, etc.)
 * used when backfilling existing grid rows without re-extracting scientific data.
 */
export async function extractPaperMetaOnly(options: {
  documentSource: ExtractionDocumentSource;
  frontMatterHint?: string;
  unresolvedMetadataColumns: string[];
  target: ResolvedModelTarget;
  signal?: AbortSignal;
}): Promise<{
  paperMeta: Record<string, string>;
  paperMetaEvidence: Record<string, string>;
}> {
  if (options.unresolvedMetadataColumns.length === 0) {
    return { paperMeta: {}, paperMetaEvidence: {} };
  }

  let excerpt = options.frontMatterHint?.trim() || '';
  if (!excerpt && options.documentSource.kind === 'text') {
    const raw = options.documentSource.text;
    if (raw.length > 5500) {
      excerpt = `${raw.slice(0, 4000).trim()}\n\n[...]\n\n${raw.slice(-1500).trim()}`;
    } else {
      excerpt = raw;
    }
  }

  const docPart =
    options.documentSource.kind === 'pdf_base64'
      ? '[The document PDF is attached. Inspect the front matter, correspondence footnotes, and end-of-article author notes.]'
      : `Front Matter & Author Notes Excerpt:\n${excerpt}`;

  const prompt = `Extract only these paper-level bibliographic metadata columns: ${options.unresolvedMetadataColumns.join(' | ')}

Rules:
- Output ONLY a valid JSON object — no markdown fences or commentary.
- Set any field not found in the paper to "Not reported".
- For every populated field, include a supporting verbatim quote in "_paperMetaEvidence".

Output format:
{
  "_paperMeta": { "<column name>": "<value or Not reported>" },
  "_paperMetaEvidence": { "<column name>": "<verbatim quote>" }
}

${docPart}`;

  const result = await callLlmForJson(prompt, {
    target: options.target,
    pdfBase64:
      options.documentSource.kind === 'pdf_base64'
        ? options.documentSource.base64
        : undefined,
    signal: options.signal,
  });

  const parsed = parseExtractionPayload(result.content);
  return {
    paperMeta: parsed.paperMeta,
    paperMetaEvidence: parsed.paperMetaEvidence,
  };
}
