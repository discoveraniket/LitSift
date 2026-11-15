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

import type { ExtractionSchemaContract } from '../types/agent';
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
import {
  sendOpenAiCompatibleWithTools,
  getLocalEndpointUrl,
  resolveApiKeyForEndpoint,
} from '../services/openAiCompatibleService';
import { resolveProviderForModel } from './loop/agentLoop';
import { agentLogger } from './telemetry/logger';
import type { ExtractionDocumentSource } from './adapters/documentIngestionAdapter';
import { normalizeDoi } from '../services/doiMetadataService';
import { parseRateLimitDelay, sleepWithSignal } from '../utils/rateLimitUtils';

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
  metrics?: PerformanceMetrics;
  errorSummary?: string;
}

// ---------------------------------------------------------------------------
// Prompt Builder
// ---------------------------------------------------------------------------

/**
 * Builds a generalized, domain-agnostic extraction prompt from the schema
 * contract. No examples, no domain keywords, no micro-instructions.
 * The contract carries all structural intent.
 */
function buildExtractionPrompt(
  contract: ExtractionSchemaContract,
  documentSource: ExtractionDocumentSource,
  paperDoi?: string,
  priorErrors?: string[]
): string {
  const rowKeyStr = contract.rowKey.join(' + ');
  const allColsStr = contract.allColumns.join(' | ');

  const errorBlock =
    priorErrors && priorErrors.length > 0
      ? `\nThe previous output had validation errors. Fix only the failing rows and re-output the complete JSON array.\n\nErrors:\n${priorErrors.join('\n')}\n`
      : '';

  const docContext =
    documentSource.kind === 'pdf_base64'
      ? 'Document:\n[The complete document is provided as the attached PDF file. Extract data directly from the PDF pages.]'
      : `Document:\n${documentSource.text}`;

  const doiInstruction = !paperDoi
    ? '- Locate the document\'s canonical DOI (e.g. 10.xxxx/yyyy) from the front matter, header, or footer, and include it as "_doi": "<canonical DOI>" on each row object.\n'
    : '';

  return `You are a structured data extraction engine.

Extract rows from the document that match the schema. Output ONLY a valid JSON array — no markdown fences, no commentary, no explanation.
${errorBlock}
Schema:
- Columns (in order): ${allColsStr}
- A unique row is identified by: ${rowKeyStr}
${doiInstruction}- Only extract rows for entities that have actual reported or measured data in the document. Entities that are merely mentioned, cited, or compared do not produce rows.
- Values not found in the document must be an empty string "". Never omit a column key.
- _evidence must be an object keyed by exact column name. For each non-empty data value, provide a verbatim document quote that supports that specific cell. Empty values do not need evidence. Do not paraphrase or invent quotes.

Output format — a JSON array, one object per unique ${rowKeyStr} combination with actual data:
[
  {
    ${!paperDoi ? '"_doi": "<canonical DOI or empty string>",\n    ' : ''}"data": { "<column name>": "<extracted value or empty string>" },
    "_evidence": { "<column name>": "<verbatim quote supporting that cell>" }
  }
]

${docContext}`;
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

    // 3. All rowKey columns must be non-empty (noise gate 1)
    const missingKeys = contract.rowKey.filter(
      (k) => !data[k] || String(data[k]).trim() === ''
    );
    if (missingKeys.length > 0) {
      errors.push(
        `${rowLabel}: Row-key column(s) [${missingKeys.join(', ')}] are empty. Only rows with actual data should be extracted.`
      );
      return;
    }

    // 4. At least one interaction-level column must be non-empty (noise gate 2)
    // Skip this check if there are no interaction-level columns defined
    if (contract.interactionLevelColumns.length > 0) {
      const hasInteractionData = contract.interactionLevelColumns.some(
        (k) => data[k] && String(data[k]).trim() !== ''
      );
      if (!hasInteractionData) {
        errors.push(
          `${rowLabel}: No interaction-level data present (all of [${contract.interactionLevelColumns.join(', ')}] are empty). This row is likely noise.`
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
        `${rowLabel}: Missing column key(s) [${missingCols.join(', ')}] in "data". Use empty string "" for unknown values.`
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
    pdfBase64?: string;
    apiKey?: string;
    endpointUrl?: string;
    model?: string;
    signal?: AbortSignal;
    onThinking?: (delta: string) => void;
  }
): Promise<{ content: string; metrics?: PerformanceMetrics }> {
  const provider = resolveProviderForModel(options.model, options.endpointUrl);

  const parts: GeminiContentPart[] = [];
  if (options.pdfBase64 && provider === 'gemini') {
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

  if (provider === 'gemini') {
    const result = await sendGeminiWithTools({
      messages: [userMessage],
      tools: [],  // No tools — pure generation
      systemInstruction: 'You are a structured data extraction engine. Output only valid JSON.',
      apiKey: options.apiKey,
      model: options.model,
      signal: options.signal,
      onChunk: handleChunk,
    });
    return { content: result.content, metrics: result.metrics };
  } else {
    const effectiveEndpointUrl = options.endpointUrl || getLocalEndpointUrl();
    const result = await sendOpenAiCompatibleWithTools({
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
      apiKey: options.apiKey || resolveApiKeyForEndpoint(effectiveEndpointUrl),
      endpointUrl: effectiveEndpointUrl,
      model: options.model,
      signal: options.signal,
      onChunk: handleChunk,
    });
    return { content: result.content, metrics: result.metrics };
  }
}

// ---------------------------------------------------------------------------
// JSON Parser (strips markdown fences if model adds them)
// ---------------------------------------------------------------------------

function parseJsonArray(raw: string): unknown {
  let cleaned = raw.trim();

  // Strip ```json ... ``` or ``` ... ``` fences
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Find the first [ ... ] array in the response
  const startIdx = cleaned.indexOf('[');
  const endIdx = cleaned.lastIndexOf(']');
  if (startIdx !== -1 && endIdx > startIdx) {
    cleaned = cleaned.slice(startIdx, endIdx + 1);
  }

  return JSON.parse(cleaned);
}

// ---------------------------------------------------------------------------
// Grid Insertion
// ---------------------------------------------------------------------------

function insertValidatedRows(
  rows: RawExtractedRow[],
  paperDoi: string,
  paperTitle: string,
  paperFileBase?: string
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

    // Attach provenance anchor (_evidence → quote)
    const baseAnchor: ProvenanceAnchor = {
      doi: canonicalDoi || undefined,
      fileBase: paperFileBase || undefined,
    };

    const rowProvenance: Record<string, ProvenanceAnchor> = {};
    for (const col of columns) {
      if (!col.isMetadata && row[col.id]) {
        const quote = extracted._evidence[col.name];
        rowProvenance[col.id] = {
          ...baseAnchor,
          quote: quote ? { exact: quote } : undefined,
          cellValue: String(row[col.id]),
          columnName: col.name,
        };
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
  apiKey?: string;
  endpointUrl?: string;
  model?: string;
  signal?: AbortSignal;
  onThinking?: (delta: string) => void;
}): Promise<ExtractionSubAgentResult> {
  const { paperDoi, paperTitle, paperFileBase, contract } = options;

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
    model: options.model,
  });

  if (options.model) {
    options.onThinking?.(`\n[Dispatching extraction sub-agent using model: ${options.model}]`);
  }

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

    const prompt = buildExtractionPrompt(
      contract,
      docSource,
      paperDoi,
      retries > 0 ? priorErrors : undefined
    );

    agentLogger.info('extractionSubAgent', `LLM call attempt ${retries + 1}/${MAX_RETRIES + 1}`);

    let rawContent: string;
    try {
      const llmResult = await callLlmForJson(prompt, {
        pdfBase64: docSource.kind === 'pdf_base64' ? docSource.base64 : undefined,
        apiKey: options.apiKey,
        endpointUrl: options.endpointUrl,
        model: options.model,
        signal: options.signal,
        onThinking: options.onThinking,
      });
      rawContent = llmResult.content;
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

    // Parse JSON
    let parsed: unknown;
    try {
      parsed = parseJsonArray(rawContent);
    } catch (parseErr: unknown) {
      const msg = `JSON parse error: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`;
      agentLogger.warn('extractionSubAgent', msg);
      priorErrors = [msg, 'The entire response must be a valid JSON array starting with [ and ending with ].'];
      retries++;
      continue;
    }

    // Validate
    const { valid, errors } = validateExtractedRows(parsed, contract);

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
      paperFileBase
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
