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
  RejectedRowDiagnostic,
  RejectionReasonCategory,
  ResolvedModelTarget,
} from '../types/agent';
import type { PerformanceMetrics } from '../types/chat';
import type { GridRow } from '../services/gridStateService';
import {
  loadActiveGridState,
  saveActiveGridState,
} from '../services/gridStateService';
import type { ProvenanceAnchor } from '../services/provenanceService';
import {
  sendGeminiWithTools,
  type GeminiContentMessage,
  type GeminiContentPart,
} from '../services/geminiService';
import { sendOpenAiCompatibleWithTools } from '../services/openAiCompatibleService';
import { agentLogger } from './telemetry/logger';
import type { ExtractionDocumentSource } from './adapters/documentIngestionAdapter';
import {
  applyMetadataToRow,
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
import { isMeaningfulCellValue } from '../utils/gridOperations';
import { aggregatePerformanceMetrics } from '../utils/performanceMetrics';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface RawExtractedRow {
  data: Record<string, string>;
  _evidence: Record<string, string>;
  _doi?: string;
}

export interface ExtractionSubAgentResult {
  success: boolean;
  status: ExtractionOutcomeStatus;
  insertedCount: number;
  skippedCount: number;
  insertedRowKeys: Array<Record<string, string>>;
  rejectedCandidates: RejectedRowDiagnostic[];
  syntacticRetries: number;
  rateLimitRetries: number;
  contract: ExtractionSchemaContract;
  rowKeyDescription: string;
  extractedDoi?: string;
  extractedPaperMeta?: Record<string, string>;
  metrics?: PerformanceMetrics;
  errorSummary?: string;
}

// ---------------------------------------------------------------------------
// Deterministic Per-Row Validator
// ---------------------------------------------------------------------------

export interface ValidationResult {
  valid: RawExtractedRow[];
  rejected: RejectedRowDiagnostic[];
}

function buildEntityPreview(
  data: Record<string, unknown>,
  contract: ExtractionSchemaContract,
): Record<string, string> {
  const preview: Record<string, string> = {};
  for (const key of contract.rowKey) {
    if (isMeaningfulCellValue(data[key])) {
      preview[key] = String(data[key]).trim();
    }
  }
  if (Object.keys(preview).length > 0) return preview;

  for (const col of contract.allColumns) {
    if (isMeaningfulCellValue(data[col])) {
      preview[col] = String(data[col]).trim();
      return preview;
    }
  }
  return preview;
}

function createRejectedDiagnostic(
  rowIndex: number,
  entityPreview: Record<string, string>,
  reasonCategory: RejectionReasonCategory,
  missingFields: string[],
  message: string,
): RejectedRowDiagnostic {
  return {
    rowIndex,
    entityPreview,
    reasonCategory,
    missingFields,
    message,
  };
}

export function validateExtractedRows(
  raw: unknown,
  contract: ExtractionSchemaContract,
): ValidationResult {
  const valid: RawExtractedRow[] = [];
  const rejected: RejectedRowDiagnostic[] = [];

  if (!Array.isArray(raw)) {
    rejected.push(
      createRejectedDiagnostic(
        0,
        {},
        'invalid_shape',
        [],
        'Extraction payload "rows" is not a JSON array.',
      ),
    );
    return { valid, rejected };
  }

  raw.forEach((item: unknown, idx: number) => {
    const rowNumber = idx + 1;
    const rowLabel = `Row ${rowNumber}`;

    if (!item || typeof item !== 'object') {
      rejected.push(
        createRejectedDiagnostic(
          rowNumber,
          {},
          'invalid_shape',
          [],
          `${rowLabel}: Not an object.`,
        ),
      );
      return;
    }

    const row = item as Record<string, unknown>;

    if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
      rejected.push(
        createRejectedDiagnostic(
          rowNumber,
          {},
          'invalid_shape',
          [],
          `${rowLabel}: Missing or invalid "data" object.`,
        ),
      );
      return;
    }

    const data = row.data as Record<string, unknown>;
    const entityPreview = buildEntityPreview(data, contract);

    const rawEvidence = row._evidence;
    const evidence =
      rawEvidence &&
      typeof rawEvidence === 'object' &&
      !Array.isArray(rawEvidence)
        ? Object.fromEntries(
            Object.entries(rawEvidence).map(([key, value]) => [
              key,
              typeof value === 'string' ? value.trim() : '',
            ]),
          )
        : {};
    if (!Object.keys(evidence).length) {
      agentLogger.warn(
        'extractionSubAgent',
        `${rowLabel}: Empty "_evidence" object.`,
      );
    }

    const missingKeys = contract.rowKey.filter(
      (k) => !isMeaningfulCellValue(data[k]),
    );
    if (missingKeys.length > 0) {
      rejected.push(
        createRejectedDiagnostic(
          rowNumber,
          entityPreview,
          'row_key_missing',
          missingKeys,
          `${rowLabel}: Row-key column(s) [${missingKeys.join(', ')}] are empty or not reported.`,
        ),
      );
      return;
    }

    if (contract.interactionLevelColumns.length > 0) {
      const hasInteractionData = contract.interactionLevelColumns.some((k) =>
        isMeaningfulCellValue(data[k]),
      );
      if (!hasInteractionData) {
        rejected.push(
          createRejectedDiagnostic(
            rowNumber,
            entityPreview,
            'no_measurement_data',
            contract.interactionLevelColumns,
            `${rowLabel}: No interaction-level measurement data present across [${contract.interactionLevelColumns.join(', ')}].`,
          ),
        );
        return;
      }
    }

    const missingCols = contract.allColumns.filter((col) => !(col in data));
    if (missingCols.length > 0) {
      rejected.push(
        createRejectedDiagnostic(
          rowNumber,
          entityPreview,
          'missing_columns',
          missingCols,
          `${rowLabel}: Missing column key(s) [${missingCols.join(', ')}] in "data".`,
        ),
      );
      return;
    }

    const rawItem = item as Record<string, unknown>;
    const rawDoi =
      typeof rawItem._doi === 'string' ? rawItem._doi.trim() : undefined;
    valid.push({
      data: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [
          k,
          v !== null && v !== undefined ? String(v) : '',
        ]),
      ),
      _evidence: evidence,
      _doi: rawDoi,
    });
  });

  return { valid, rejected };
}

// ---------------------------------------------------------------------------
// Single LLM Call (no tools, pure JSON output)
// ---------------------------------------------------------------------------

async function callLlmForJson(
  prompt: string,
  options: {
    target: ResolvedModelTarget;
    pdfBase64?: string;
    signal?: AbortSignal;
    onThinking?: (delta: string) => void;
  },
): Promise<{
  content: string;
  finishReason?: string;
  metrics?: PerformanceMetrics;
}> {
  const { target } = options;

  const parts: GeminiContentPart[] = [];
  if (options.pdfBase64 && target.provider === 'gemini') {
    parts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: options.pdfBase64,
      },
    });
  }
  parts.push({ text: prompt });

  const userMessage: GeminiContentMessage = {
    role: 'user',
    parts,
  };

  let lastDispatchedThinkingLength = 0;
  const handleChunk = (_delta: string, parsed: { thinking?: string }) => {
    if (
      parsed.thinking &&
      parsed.thinking.length > lastDispatchedThinkingLength
    ) {
      const delta = parsed.thinking.slice(lastDispatchedThinkingLength);
      lastDispatchedThinkingLength = parsed.thinking.length;
      options.onThinking?.(delta);
    }
  };

  if (target.provider === 'gemini') {
    const result = await sendGeminiWithTools({
      messages: [userMessage],
      tools: [], // No tools — pure generation
      systemInstruction:
        'You are a structured data extraction engine. Output only valid JSON.',
      apiKey: target.apiKey,
      model: target.modelId,
      signal: options.signal,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      onChunk: handleChunk,
    });
    return {
      content: result.content,
      finishReason: result.finishReason,
      metrics: result.metrics,
    };
  }
    const result = await sendOpenAiCompatibleWithTools({
      target,
      messages: [
        {
          role: 'system' as const,
          content:
            'You are a structured data extraction engine. Output only valid JSON.',
        },
        {
          role: 'user' as const,
          content: prompt,
        },
      ],
      tools: [], // No tools — pure generation
      systemInstruction: undefined,
      signal: options.signal,
      responseFormat: { type: 'json_object' },
      onChunk: handleChunk,
    });
    return {
      content: result.content,
      finishReason: result.finishReason,
      metrics: result.metrics,
    };
}

// ---------------------------------------------------------------------------
// JSON Parser (strips markdown fences if model adds them)
// ---------------------------------------------------------------------------

export interface ParsedExtractionPayload {
  rows: unknown;
  paperMeta: Record<string, string>;
  paperMetaEvidence: Record<string, string>;
}

function normalizeStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, unknown>)
      .filter(([, v]) => v !== null && v !== undefined)
      .map(([k, v]) => [k, String(v).trim()]),
  );
}

/**
 * Last-resort repair for malformed JSON emitted by local/quantized models:
 * escapes invalid backslash escapes inside strings, escapes literal newlines
 * inside strings, and removes trailing commas before '}' or ']'.
 */
export function repairMalformedJson(raw: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (!inString) {
      if (ch === '"') inString = true;
      out += ch;
      continue;
    }
    if (ch === '\\') {
      const next = raw[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }
      const isSimpleEscape =
        next === '"' ||
        next === '\\' ||
        next === '/' ||
        next === 'b' ||
        next === 'f' ||
        next === 'n' ||
        next === 'r' ||
        next === 't';
      const isValidUnicode =
        next === 'u' && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 2, i + 6));
      if (isSimpleEscape || isValidUnicode) {
        out += ch + next;
        i++;
      } else {
        out += '\\\\';
      }
      continue;
    }
    if (ch === '"') {
      inString = false;
    } else if (ch === '\n' || ch === '\r') {
      out += ch === '\n' ? '\\n' : '\\r';
      continue;
    }
    out += ch;
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

function parseJsonWithRepairFallback(snippet: string): unknown {
  try {
    return JSON.parse(snippet);
  } catch {
    return JSON.parse(repairMalformedJson(snippet));
  }
}

/**
 * Parses either a wrapper object `{ _paperMeta, _paperMetaEvidence, rows: [...] }`
 * or a legacy bare JSON array `[...]`, falling back to defensive JSON repair on syntax errors.
 */
export function parseExtractionPayload(raw: string): ParsedExtractionPayload {
  let cleaned = raw.trim();

  // Strip ```json ... ``` or ``` ... ``` fences
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)(?:```|$)/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');

  // Wrapper object form: `{ "rows": [...] }` or `{ "_paperMeta": ..., "rows": [...] }`
  if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
    const objEnd = cleaned.lastIndexOf('}');
    if (objEnd > objStart) {
      const parsedObj = parseJsonWithRepairFallback(
        cleaned.slice(objStart, objEnd + 1),
      );
      if (
        parsedObj &&
        typeof parsedObj === 'object' &&
        !Array.isArray(parsedObj)
      ) {
        const rec = parsedObj as Record<string, unknown>;
        return {
          rows: Array.isArray(rec.rows) ? rec.rows : parsedObj,
          paperMeta: normalizeStringRecord(rec._paperMeta),
          paperMetaEvidence: normalizeStringRecord(rec._paperMetaEvidence),
        };
      }
      return { rows: parsedObj, paperMeta: {}, paperMetaEvidence: {} };
    }
  }

  // Bare array form: `[ ... ]`
  if (arrStart !== -1) {
    const arrEnd = cleaned.lastIndexOf(']');
    if (arrEnd > arrStart) {
      cleaned = cleaned.slice(arrStart, arrEnd + 1);
    }
  }

  return {
    rows: parseJsonWithRepairFallback(cleaned),
    paperMeta: {},
    paperMetaEvidence: {},
  };
}

// ---------------------------------------------------------------------------
// Grid Insertion
// ---------------------------------------------------------------------------

function insertValidatedRows(
  rows: RawExtractedRow[],
  paperDoi: string,
  paperTitle: string,
  paperFileBase?: string,
  resolvedMetadata?: ResolvedDoiMetadata | null,
  unresolvedMetadataColumns?: string[],
  paperMeta: Record<string, string> = {},
  paperMetaEvidence: Record<string, string> = {},
  rowKeyCols: string[] = [],
): {
  insertedCount: number;
  skippedCount: number;
  insertedRowKeys: Array<Record<string, string>>;
  extractedDoi?: string;
} {
  const state = loadActiveGridState();
  const columns = [...state.columns];

  // Resolve DOI column
  const doiCol = columns.find(
    (c) =>
      c.type === 'doi' ||
      c.name.toLowerCase().includes('doi') ||
      c.id === 'doi',
  );

  // Determine canonical DOI: prefer explicitly passed paperDoi, fallback to discovered DOI from rows
  let canonicalDoi = normalizeDoi(paperDoi);
  if (!canonicalDoi) {
    for (const r of rows) {
      if (r._doi) {
        const cleaned = normalizeDoi(r._doi);
        if (cleaned?.includes('/')) {
          canonicalDoi = cleaned;
          break;
        }
      }
      // Also check if model placed DOI in any column named DOI
      for (const [colName, val] of Object.entries(r.data)) {
        if (colName.toLowerCase().includes('doi')) {
          const cleaned = normalizeDoi(val);
          if (cleaned?.includes('/')) {
            canonicalDoi = cleaned;
            break;
          }
        }
      }
      if (canonicalDoi) break;
    }
  }

  const newRows: GridRow[] = [];
  const insertedRowKeys: Array<Record<string, string>> = [];
  let skippedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const extracted = rows[i];
    const rowId = `row_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
    let row: GridRow = { id: rowId };

    // Initialize all columns with empty string
    for (const col of columns) {
      row[col.id] = '';
    }

    // Set DOI value on row if DOI column exists
    if (doiCol && canonicalDoi) {
      row[doiCol.id] = canonicalDoi;
    }

    // Fill programmatic metadata (Paper Title, Author, Email, Institution, ORCID, Journal, Year, etc.)
    if (resolvedMetadata) {
      row = applyMetadataToRow(row, columns, resolvedMetadata).updatedRow;
    }

    // Attach paper-level LLM fallback metadata (_paperMeta) for unresolved metadata columns
    const metaLookup = new Map<string, { val: string; quote?: string }>();
    for (const [k, v] of Object.entries(paperMeta)) {
      const evKey = Object.keys(paperMetaEvidence).find(
        (ek) => ek.trim().toLowerCase() === k.trim().toLowerCase(),
      );
      metaLookup.set(k.trim().toLowerCase(), {
        val: v,
        quote: evKey ? paperMetaEvidence[evKey] : undefined,
      });
    }

    if (unresolvedMetadataColumns && unresolvedMetadataColumns.length > 0) {
      for (const metaColName of unresolvedMetadataColumns) {
        const col = columns.find(
          (c) =>
            c.name.trim().toLowerCase() === metaColName.trim().toLowerCase(),
        );
        if (!col) continue;
        if (String(row[col.id] ?? '').trim()) continue;
        const matched = metaLookup.get(col.name.trim().toLowerCase());
        row[col.id] = matched?.val?.trim() || 'Not reported';
      }
    }

    // Fill extracted data by matching column names
    for (const col of columns) {
      const value = extracted.data[col.name];
      if (value !== undefined) {
        row[col.id] = value;
      }
    }

    // Ensure DOI column is not overwritten with empty if canonicalDoi is resolved
    if (doiCol && canonicalDoi && !row[doiCol.id]) {
      row[doiCol.id] = canonicalDoi;
    }

    // Attach provenance anchor (_evidence and _paperMetaEvidence → quote)
    const baseAnchor: ProvenanceAnchor = {
      doi: canonicalDoi || undefined,
      fileBase: paperFileBase || undefined,
    };

    const rowProvenance: Record<string, ProvenanceAnchor> = {};
    for (const col of columns) {
      const cellVal = row[col.id];
      if (!isMeaningfulCellValue(cellVal)) continue;

      if (!col.isMetadata) {
        const quote = extracted._evidence[col.name]?.trim();
        if (!quote) continue;
        rowProvenance[col.id] = {
          ...baseAnchor,
          quote: { exact: quote },
          cellValue: String(cellVal),
          columnName: col.name,
        };
      } else {
        const metaMatched = metaLookup.get(col.name.trim().toLowerCase());
        const cellText = String(cellVal).trim();
        if (metaMatched?.quote) {
          rowProvenance[col.id] = {
            ...baseAnchor,
            quote: { exact: metaMatched.quote },
            cellValue: cellText,
            columnName: col.name,
          };
        }
      }
    }
    row._provenance = rowProvenance;

    // Idempotency check: skip if identical row already exists
    const isDuplicate = state.rows.some((existing) => {
      if (doiCol && canonicalDoi && existing[doiCol.id] !== canonicalDoi)
        return false;
      return columns.every((col) => {
        if (col.isMetadata) return true;
        return (
          String(existing[col.id] || '').trim() ===
          String(row[col.id] || '').trim()
        );
      });
    });

    if (isDuplicate) {
      skippedCount++;
      continue;
    }

    const rowKeyTuple: Record<string, string> = {};
    for (const keyCol of rowKeyCols) {
      if (extracted.data[keyCol] !== undefined) {
        rowKeyTuple[keyCol] = extracted.data[keyCol];
      }
    }
    insertedRowKeys.push(rowKeyTuple);
    newRows.push(row);
  }

  if (newRows.length > 0) {
    const newState = {
      ...state,
      rows: [...state.rows, ...newRows],
    };
    saveActiveGridState(newState, {
      description: `Agent: Extract ${newRows.length} row(s) from "${paperTitle || canonicalDoi}"`,
      source: 'agent',
      affected: { rowIds: newRows.map((r) => r.id as string) },
    });

    // Reveal data grid
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('litsift-workbench-navigate', {
          detail: { target: 'bottom_data_grid' },
        }),
      );
    }
  }

  return {
    insertedCount: newRows.length,
    skippedCount,
    insertedRowKeys,
    extractedDoi: canonicalDoi || undefined,
  };
}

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
