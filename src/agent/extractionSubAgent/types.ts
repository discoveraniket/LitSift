import type {
  ExtractionOutcomeStatus,
  ExtractionSchemaContract,
  RejectedRowDiagnostic,
} from '../../types/agent';
import type { PerformanceMetrics } from '../../types/chat';

/**
 * Raw, unvalidated output from the extraction LLM call.
 * Internal-only type; not re-exported publicly.
 */
export interface RawExtractedRow {
  data: Record<string, string>;
  _evidence: Record<string, string>;
  _doi?: string;
}

/**
 * Outcome returned from the Extraction Sub-Agent run.
 * Public export.
 */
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

/**
 * Result of deterministic per-row validation.
 * Public export.
 */
export interface ValidationResult {
  valid: RawExtractedRow[];
  rejected: RejectedRowDiagnostic[];
}

/**
 * Parsed JSON payload from an extraction run.
 * Public export.
 */
export interface ParsedExtractionPayload {
  rows: unknown;
  paperMeta: Record<string, string>;
  paperMetaEvidence: Record<string, string>;
}
