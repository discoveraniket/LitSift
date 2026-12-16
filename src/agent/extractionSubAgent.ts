/**
 * Extraction Sub-Agent for LitSift2.
 *
 * Performs a single focused LLM call to extract multi-row structured data
 * from a research paper using the active Schema Contract. Handles:
 *   - Prompt construction from the schema contract (no domain-specific text)
 *   - Single JSON-output LLM call (no tool use in this sub-agent)
 *   - Deterministic validation of extracted rows
 *   - Up to 2 targeted retries on validation failure (appends errors to prompt)
 *   - Insertion of validated rows via the grid state service
 *
 * Provider-agnostic: works with Gemini and any OpenAI-compatible endpoint.
 */

import type { ExtractionSchemaContract, ResolvedModelTarget } from '../types/agent';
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
  insertedCount: number;
  skippedCount: number;
  retries: number;
  contract: ExtractionSchemaContract;
  rowKeyDescription: string;
  extractedDoi?: string;
  extractedPaperMeta?: Record<string, string>;
  metrics?: PerformanceMetrics;
  errorSummary?: string;
}

// ---------------------------------------------------------------------------
// Deterministic Validator
// ---------------------------------------------------------------------------

interface ValidationResult {
  valid: RawExtractedRow[];
  errors: string[];
}

function validateExtractedRows(
  raw: unknown,
  contract: ExtractionSchemaContract
): ValidationResult {
  const errors: string[] = [];
  const valid: RawExtractedRow[] = [];

  if (!Array.isArray(raw)) {
    errors.push('Output is not a JSON array. The entire response must be a JSON array of row objects.');
    return { valid, errors };
  }

  raw.forEach((item: unknown, idx: number) => {
    const rowLabel = `Row ${idx + 1}`;

    if (!item || typeof item !== 'object') {
      errors.push(`${rowLabel}: Not an object.`);
      return;
    }

    const row = item as Record<string, unknown>;

    // 1. data object must exist
    if (!row.data || typeof row.data !== 'object' || Array.isArray(row.data)) {
      errors.push(`${rowLabel}: Missing or invalid "data" object.`);
      return;
    }

    const data = row.data as Record<string, unknown>;

    // 2. _evidence must be present and non-empty
    const rawEvidence = row._evidence;
    const evidence = rawEvidence && typeof rawEvidence === 'object' && !Array.isArray(rawEvidence)
      ? Object.fromEntries(Object.entries(rawEvidence).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : '']))
      : {};
    if (!Object.keys(evidence).length) {
      errors.push(
        `${rowLabel}: Missing cell-level "_evidence" object. Provide quotes keyed by column name.`
      );
      // Don't return — continue validating other fields
    }

    // Helper to distinguish genuine scientific data from absent/unreported markers
    const isMeaningfulData = (v: unknown): boolean => {
      if (v === null || v === undefined) return false;
      const str = String(v).trim().toLowerCase();
      return (
        str !== '' &&
        str !== 'not reported' &&
        str !== 'not tested' &&
        str !== 'not specified' &&
        str !== 'not available' &&
        str !== 'n/a' &&
        str !== 'none'
      );
    };

    // 3. All rowKey columns must have actual identifying data (noise gate 1)
    const missingKeys = contract.rowKey.filter(
      (k) => !isMeaningfulData(data[k])
    );
    if (missingKeys.length > 0) {
      errors.push(
        `${rowLabel}: Row-key column(s) [${missingKeys.join(', ')}] are empty or not reported. Only rows with actual entity identity data should be extracted.`
      );
      return;
    }

    // 4. At least one interaction-level column must have actual reported data (noise gate 2)
    // Skip this check if there are no interaction-level columns defined
    if (contract.interactionLevelColumns.length > 0) {
      const hasInteractionData = contract.interactionLevelColumns.some(
        (k) => isMeaningfulData(data[k])
      );
      if (!hasInteractionData) {
        errors.push(
          `${rowLabel}: No interaction-level data present (all of [${contract.interactionLevelColumns.join(', ')}] are empty or not reported). This row is likely noise.`
        );
        return;
      }
    }

    // 5. All expected columns must be present as keys
    const missingCols = contract.allColumns.filter(
      (col) => !(col in data)
    );
    if (missingCols.length > 0) {
      errors.push(
        `${rowLabel}: Missing column key(s) [${missingCols.join(', ')}] in "data". Use "Not reported" for values not found in the document.`
      );
      return;
    }

    // Row passed all gates
    const rawItem = item as Record<string, unknown>;
    const rawDoi = typeof rawItem._doi === 'string' ? rawItem._doi.trim() : undefined;
    valid.push({
      data: Object.fromEntries(
        Object.entries(data).map(([k, v]) => [k, v !== null && v !== undefined ? String(v) : ''])
      ),
      _evidence: evidence,
      _doi: rawDoi,
    });
  });

  return { valid, errors };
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
  }
): Promise<{ content: string; finishReason?: string; metrics?: PerformanceMetrics }> {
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
  const handleChunk = (
    _delta: string,
    parsed: { thinking?: string }
  ) => {
    if (parsed.thinking && parsed.thinking.length > lastDispatchedThinkingLength) {
      const delta = parsed.thinking.slice(lastDispatchedThinkingLength);
      lastDispatchedThinkingLength = parsed.thinking.length;
      options.onThinking?.(delta);
    }
  };

  if (target.provider === 'gemini') {
    const result = await sendGeminiWithTools({
      messages: [userMessage],
      tools: [],  // No tools — pure generation
      systemInstruction: 'You are a structured data extraction engine. Output only valid JSON.',
      apiKey: target.apiKey,
      model: target.modelId,
      signal: options.signal,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      onChunk: handleChunk,
    });
    return { content: result.content, finishReason: result.finishReason, metrics: result.metrics };
  } else {
    const result = await sendOpenAiCompatibleWithTools({
      target,
      messages: [
        {
          role: 'system' as const,
          content: 'You are a structured data extraction engine. Output only valid JSON.',
        },
        {
          role: 'user' as const,
          content: prompt,
        },
      ],
      tools: [],  // No tools — pure generation
      systemInstruction: undefined,
      signal: options.signal,
      responseFormat: { type: 'json_object' },
      onChunk: handleChunk,
    });
    return { content: result.content, finishReason: result.finishReason, metrics: result.metrics };
  }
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
      .map(([k, v]) => [k, String(v).trim()])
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
      const parsedObj = parseJsonWithRepairFallback(cleaned.slice(objStart, objEnd + 1));
      if (parsedObj && typeof parsedObj === 'object' && !Array.isArray(parsedObj)) {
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
  paperMetaEvidence: Record<string, string> = {}
): { insertedCount: number; skippedCount: number; extractedDoi?: string } {
  const state = loadActiveGridState();
  const columns = [...state.columns];

  // Resolve DOI column
  const doiCol = columns.find(
    (c) => c.type === 'doi' || c.name.toLowerCase().includes('doi') || c.id === 'doi'
  );

  // Determine canonical DOI: prefer explicitly passed paperDoi, fallback to discovered DOI from rows
  let canonicalDoi = normalizeDoi(paperDoi);
  if (!canonicalDoi) {
    for (const r of rows) {
      if (r._doi) {
        const cleaned = normalizeDoi(r._doi);
        if (cleaned && cleaned.includes('/')) {
          canonicalDoi = cleaned;
          break;
        }
      }
      // Also check if model placed DOI in any column named DOI
      for (const [colName, val] of Object.entries(r.data)) {
        if (colName.toLowerCase().includes('doi')) {
          const cleaned = normalizeDoi(val);
          if (cleaned && cleaned.includes('/')) {
            canonicalDoi = cleaned;
            break;
          }
        }
      }
      if (canonicalDoi) break;
    }
  }

  const newRows: GridRow[] = [];
  let skippedCount = 0;

  for (let i = 0; i < rows.length; i++) {
    const extracted = rows[i];
    const rowId = `row_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
    const row: GridRow = { id: rowId };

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
      applyMetadataToRow(row, columns, resolvedMetadata);
    }

    // Attach paper-level LLM fallback metadata (_paperMeta) for unresolved metadata columns
    const metaLookup = new Map<string, { val: string; quote?: string }>();
    for (const [k, v] of Object.entries(paperMeta)) {
      const evKey = Object.keys(paperMetaEvidence).find((ek) => ek.trim().toLowerCase() === k.trim().toLowerCase());
      metaLookup.set(k.trim().toLowerCase(), {
        val: v,
        quote: evKey ? paperMetaEvidence[evKey] : undefined,
      });
    }

    if (unresolvedMetadataColumns && unresolvedMetadataColumns.length > 0) {
      for (const metaColName of unresolvedMetadataColumns) {
        const col = columns.find((c) => c.name.trim().toLowerCase() === metaColName.trim().toLowerCase());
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
      if (!row[col.id]) continue;
      if (!col.isMetadata) {
        const quote = extracted._evidence[col.name];
        rowProvenance[col.id] = {
          ...baseAnchor,
          quote: quote ? { exact: quote } : undefined,
          cellValue: String(row[col.id]),
          columnName: col.name,
        };
      } else {
        const metaMatched = metaLookup.get(col.name.trim().toLowerCase());
        const cellText = String(row[col.id]).trim();
        if (metaMatched?.quote && cellText.toLowerCase() !== 'not reported') {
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
      if (doiCol && canonicalDoi && existing[doiCol.id] !== canonicalDoi) return false;
      return columns.every((col) => {
        if (col.isMetadata) return true;
        return String(existing[col.id] || '').trim() === String(row[col.id] || '').trim();
      });
    });

    if (isDuplicate) {
      skippedCount++;
      continue;
    }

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
        })
      );
    }
  }

  return { insertedCount: newRows.length, skippedCount, extractedDoi: canonicalDoi || undefined };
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
  target: ResolvedModelTarget;
  signal?: AbortSignal;
  onThinking?: (delta: string) => void;
}): Promise<ExtractionSubAgentResult> {
  const {
    paperDoi,
    paperTitle,
    paperFileBase,
    contract,
    resolvedMetadata,
    unresolvedMetadataColumns,
    frontMatterHint,
  } = options;

  const docSource: ExtractionDocumentSource =
    options.documentSource || {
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
  });

  options.onThinking?.(`\n[Dispatching extraction sub-agent using ${options.target.name} (${options.target.dialect})]`);

  const accumulatedMetrics: PerformanceMetrics = {
    outputTokens: 0,
    contextTokens: 0,
    totalTokens: 0,
    totalTimeMs: 0,
    activeGenMs: 0,
    reasoningTokens: 0,
    cachedTokens: 0,
  };

  const updateAccumulatedMetrics = (stepMetrics?: PerformanceMetrics) => {
    if (!stepMetrics) return;
    accumulatedMetrics.outputTokens = (accumulatedMetrics.outputTokens || 0) + (stepMetrics.outputTokens || 0);
    accumulatedMetrics.contextTokens = Math.max(accumulatedMetrics.contextTokens || 0, stepMetrics.contextTokens || 0);
    accumulatedMetrics.totalTimeMs = (accumulatedMetrics.totalTimeMs || 0) + (stepMetrics.totalTimeMs || 0);
    accumulatedMetrics.cachedTokens = (accumulatedMetrics.cachedTokens || 0) + (stepMetrics.cachedTokens || 0);
    accumulatedMetrics.reasoningTokens = (accumulatedMetrics.reasoningTokens || 0) + (stepMetrics.reasoningTokens || 0);
    const activeMs = stepMetrics.activeGenMs ?? (
      stepMetrics.totalTimeMs && stepMetrics.ttftMs !== undefined
        ? Math.max(0, stepMetrics.totalTimeMs - stepMetrics.ttftMs)
        : stepMetrics.totalTimeMs || 0
    );
    accumulatedMetrics.activeGenMs = (accumulatedMetrics.activeGenMs || 0) + activeMs;
    const activeSec = (accumulatedMetrics.activeGenMs || 0) / 1000;
    if (activeSec > 0.05 && accumulatedMetrics.outputTokens) {
      accumulatedMetrics.tokensPerSec = Math.round((accumulatedMetrics.outputTokens / activeSec) * 10) / 10;
    }
    accumulatedMetrics.totalTokens = (accumulatedMetrics.contextTokens || 0) + (accumulatedMetrics.outputTokens || 0);
  };

  const MAX_RETRIES = 2;
  let retries = 0;
  let priorErrors: string[] = [];

  while (retries <= MAX_RETRIES) {
    if (options.signal?.aborted) {
      return {
        success: false,
        insertedCount: 0,
        skippedCount: 0,
        retries,
        contract,
        rowKeyDescription,
        metrics: accumulatedMetrics,
        errorSummary: 'Extraction aborted by user.',
      };
    }

    const priorErrorsForPrompt = retries > 0 ? priorErrors : undefined;
    const prompt = buildStructuredExtractionPrompt({
      contract,
      documentSource: docSource,
      paperDoi,
      unresolvedMetadataColumns,
      frontMatterHint,
      priorErrors: priorErrorsForPrompt,
    });

    if (retries === 0 && docSource.kind === 'text') {
      const budget = computeSafeContextBudget(options.target);
      const estPromptTokens = estimateTextTokens(prompt);
      if (estPromptTokens > budget.maxExtractionInputTokens) {
        const msg =
          `Paper text (~${formatTokensShort(estPromptTokens)} tokens) exceeds the safe extraction budget ` +
          `(${formatTokensShort(budget.maxExtractionInputTokens)} tokens for ${options.target.name}, ` +
          `context window ${formatTokensShort(budget.contextWindow)}). ` +
          `Switch to a larger-window or Frontier model (e.g., Gemini 3.1 Flash Lite) to extract this paper.`;
        agentLogger.error('extractionSubAgent', msg);
        return {
          success: false,
          insertedCount: 0,
          skippedCount: 0,
          retries: 0,
          contract,
          rowKeyDescription,
          metrics: accumulatedMetrics,
          errorSummary: msg,
        };
      }
    }

    agentLogger.info('extractionSubAgent', `LLM call attempt ${retries + 1}/${MAX_RETRIES + 1}`);

    let rawContent: string;
    let finishReason: string | undefined;
    try {
      const llmResult = await callLlmForJson(prompt, {
        target: options.target,
        pdfBase64: docSource.kind === 'pdf_base64' ? docSource.base64 : undefined,
        signal: options.signal,
        onThinking: options.onThinking,
      });
      rawContent = llmResult.content;
      finishReason = llmResult.finishReason;
      updateAccumulatedMetrics(llmResult.metrics);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      agentLogger.error('extractionSubAgent', `LLM call failed: ${msg}`);

      // If rate limited, sleep and retry without failing immediately
      // Enforce at least 60 seconds cooldown to allow rolling 1-minute token/request quotas to clear
      const rateInfo = parseRateLimitDelay(msg, retries, { minCooldownMs: 60000 });
      if (rateInfo.isRateLimit && retries < MAX_RETRIES) {
        const delayMs = Math.max(60000, rateInfo.retryAfterMs || 60000);
        const delaySec = Math.round(delayMs / 1000);
        options.onThinking?.(`\n[Rate limit encountered (429). Waiting ${delaySec}s for quota window to reset before retrying extraction...]`);
        agentLogger.warn('extractionSubAgent', `Rate limit hit. Waiting full ${delaySec}s cooldown before retry ${retries + 1}/${MAX_RETRIES}...`);
        try {
          await sleepWithSignal(delayMs, options.signal);
          retries++;
          continue;
        } catch {
          return {
            success: false,
            insertedCount: 0,
            skippedCount: 0,
            retries,
            contract,
            rowKeyDescription,
            metrics: accumulatedMetrics,
            errorSummary: 'Extraction aborted during rate limit pause.',
          };
        }
      }

      return {
        success: false,
        insertedCount: 0,
        skippedCount: 0,
        retries,
        contract,
        rowKeyDescription,
        metrics: accumulatedMetrics,
        errorSummary: `LLM call failed: ${msg}`,
      };
    }

    // Direct check of model finish reason from provider
    const isTokenLimit = finishReason === 'MAX_TOKENS' || finishReason === 'length';
    if (isTokenLimit) {
      const msg = `Extraction generation halted by provider: maximum output token limit reached (finishReason: "${finishReason}"). The response was cut off before closing the JSON structure.`;
      agentLogger.warn('extractionSubAgent', msg);
      priorErrors = [
        msg,
        'CRITICAL: Your previous generation exceeded the token limit and was cut off. Output strictly the JSON array, keep descriptive cell values concise, and omit any commentary so all rows fit within the output limit.',
      ];
      retries++;
      continue;
    }

    const isBlocked = finishReason === 'SAFETY' || finishReason === 'RECITATION' || finishReason === 'content_filter';
    if (isBlocked) {
      const msg = `Extraction response was blocked by provider safety/content filter (finishReason: "${finishReason}").`;
      agentLogger.warn('extractionSubAgent', msg);
      priorErrors = [msg];
      retries++;
      continue;
    }

    // Parse JSON (supports wrapper object { _paperMeta, rows } and bare array [...])
    let parsedPayload: ParsedExtractionPayload;
    try {
      parsedPayload = parseExtractionPayload(rawContent);
    } catch (parseErr: unknown) {
      const msg = `JSON syntax error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`;
      agentLogger.warn('extractionSubAgent', msg);
      priorErrors = [
        msg,
        unresolvedMetadataColumns && unresolvedMetadataColumns.length > 0
          ? 'The entire response must be a valid JSON object containing "_paperMeta" and "rows".'
          : 'The entire response must be a valid JSON object containing "rows".',
      ];
      retries++;
      continue;
    }

    // Validate
    const { valid, errors } = validateExtractedRows(parsedPayload.rows, contract);

    if (errors.length > 0) {
      agentLogger.warn('extractionSubAgent', `Validation errors on attempt ${retries + 1}`, { errors });
      priorErrors = errors;
      retries++;
      continue;
    }

    // Insert validated rows
    const { insertedCount, skippedCount, extractedDoi } = insertValidatedRows(
      valid,
      paperDoi,
      paperTitle,
      paperFileBase,
      resolvedMetadata,
      unresolvedMetadataColumns,
      parsedPayload.paperMeta,
      parsedPayload.paperMetaEvidence
    );

    agentLogger.info('extractionSubAgent', 'Extraction complete', {
      insertedCount,
      skippedCount,
      retries,
      extractedDoi,
    });

    return {
      success: true,
      insertedCount,
      skippedCount,
      retries,
      contract,
      rowKeyDescription,
      extractedDoi,
      extractedPaperMeta: parsedPayload.paperMeta,
      metrics: accumulatedMetrics,
    };
  }

  // All retries exhausted
  return {
    success: false,
    insertedCount: 0,
    skippedCount: 0,
    retries,
    contract,
    rowKeyDescription,
    metrics: accumulatedMetrics,
    errorSummary: `Extraction failed after ${MAX_RETRIES} retries. Last errors:\n${priorErrors.join('\n')}`,
  };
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
}): Promise<{ paperMeta: Record<string, string>; paperMetaEvidence: Record<string, string> }> {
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
    pdfBase64: options.documentSource.kind === 'pdf_base64' ? options.documentSource.base64 : undefined,
    signal: options.signal,
  });

  const parsed = parseExtractionPayload(result.content);
  return {
    paperMeta: parsed.paperMeta,
    paperMetaEvidence: parsed.paperMetaEvidence,
  };
}
