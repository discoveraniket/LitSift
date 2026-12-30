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

export type {
  ExtractionSubAgentResult,
  ParsedExtractionPayload,
  ValidationResult,
} from './extractionSubAgent/types';
export {
  parseExtractionPayload,
  repairMalformedJson,
} from './extractionSubAgent/jsonParser';
export { validateExtractedRows } from './extractionSubAgent/validator';
export { extractPaperMetaOnly } from './extractionSubAgent/paperMeta';
export { runExtractionSubAgent } from './extractionSubAgent/runner';
