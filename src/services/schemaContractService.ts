/**
 * Schema Contract Service for LitSift2.
 *
 * Infers and persists the ExtractionSchemaContract — the structural ruleset
 * used by the extraction sub-agent to decompose a paper into multi-row data.
 *
 * The contract is NEVER user-configured directly. It is derived from the
 * left-to-right column order of the active data grid, exploiting the
 * universal researcher convention: columns are placed left-to-right from
 * most-primary (entity identifiers) to most-derived (measurements/results).
 */

import type { ExtractionSchemaContract } from '../types/agent';
import type { GridColumn } from './gridStateService';

const STORAGE_KEY = 'litsift_schema_contract';

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export function loadSchemaContract(): ExtractionSchemaContract | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ExtractionSchemaContract>;
    // Basic structural validation before trusting cached contract
    if (
      Array.isArray(parsed.rowKey) &&
      Array.isArray(parsed.allColumns) &&
      parsed.rowKey.length > 0 &&
      parsed.allColumns.length > 0
    ) {
      return parsed as ExtractionSchemaContract;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveSchemaContract(contract: ExtractionSchemaContract): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(contract));
  } catch (err) {
    console.warn('[schemaContractService] Failed to save schema contract:', err);
  }
}

export function clearSchemaContract(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // noop
  }
}

// ---------------------------------------------------------------------------
// Inference Engine
// ---------------------------------------------------------------------------

/**
 * Property and measurement tokens.
 * If a column contains any of these words (e.g. "size", "content", "burst", "latent"),
 * it is considered a property or measurement, even if it also mentions an entity name
 * as a descriptive prefix (e.g. "Phage Genome size", "Burst size (phage/infected bacterium)").
 */
const PROPERTY_OR_MEASUREMENT_TOKENS = new Set([
  'size', 'content', 'dimension', 'dimensions', 'morphology', 'taxonomy',
  'period', 'temperature', 'ph', 'moi', 'characteristic', 'characteristics',
  'similarity', 'email', 'orcid', 'institution', 'author', 'collection',
  'isolation', 'accession', 'burst', 'latent', 'plaque', 'rate', 'count',
  'yield', 'level', 'concentration', 'volume', 'mass', 'weight', 'time',
  'duration', 'activity', 'titer', 'ratio', 'percentage', 'percent',
  'score', 'index', 'value', 'status', 'date', 'year', 'doi', 'shape',
]);

/**
 * Primary identifier tokens — column names representing primary entity identifiers
 * (the entities being tested or paired, such as phages, bacteria, drugs, cell lines, genes).
 */
const PRIMARY_IDENTIFIER_TOKENS = new Set([
  'name', 'species', 'strain', 'gene', 'drug', 'compound', 'organism',
  'isolate', 'variant', 'allele', 'protein', 'peptide', 'antibody',
  'host', 'pathogen', 'target', 'ligand', 'receptor', 'catalyst',
  'polymer', 'microbe', 'fungus', 'bacteria', 'bacterium', 'virus',
  'phage', 'cell', 'line', 'model', 'treatment', 'condition',
]);

function hasWholeWord(text: string, token: string): boolean {
  const lower = text.toLowerCase();
  const idx = lower.indexOf(token);
  if (idx === -1) return false;
  const before = idx === 0 ? true : !/[a-z0-9]/.test(lower[idx - 1]);
  const after =
    idx + token.length >= lower.length
      ? true
      : !/[a-z0-9]/.test(lower[idx + token.length]);
  return before && after;
}

function isPropertyOrMeasurement(columnName: string): boolean {
  for (const token of PROPERTY_OR_MEASUREMENT_TOKENS) {
    if (hasWholeWord(columnName, token)) return true;
  }
  return false;
}

function isIdentifierColumn(columnName: string): boolean {
  // If it contains a measurement/property indicator, it is not an entity identifier
  if (isPropertyOrMeasurement(columnName)) {
    return false;
  }

  for (const token of PRIMARY_IDENTIFIER_TOKENS) {
    if (hasWholeWord(columnName, token)) return true;
  }
  return false;
}

/**
 * Infers the ExtractionSchemaContract from grid column order.
 *
 * Algorithm (left-to-right primacy convention):
 *
 * Researchers place columns from most-primary to most-derived:
 *   [metadata] → [primary identifier] → [entity attributes] → [secondary identifier] → [measurements]
 *
 * Steps:
 *   1. Skip metadata columns (isMetadata=true, e.g. Article DOI, Paper Title).
 *   2. Scan remaining columns left-to-right for identifier-type names.
 *   3. All identifier columns found → rowKey (in order).
 *   4. Non-identifier columns sandwiched between identifier columns → entityLevelColumns.
 *   5. All columns after the last identifier column → interactionLevelColumns.
 *   6. Edge cases:
 *      - Only one identifier: rowKey=[that col], rest=interactionLevelColumns.
 *      - No identifiers found: rowKey=[first non-metadata col], rest=interactionLevelColumns.
 *      - All columns are identifiers: rowKey=[all], interactionLevel=[], entity=[].
 */
export function inferContractFromColumns(
  columns: GridColumn[]
): ExtractionSchemaContract {
  // Step 1: Filter out metadata columns
  const dataColumns = columns.filter((c) => !c.isMetadata);

  if (dataColumns.length === 0) {
    return {
      rowKey: [],
      allColumns: [],
      entityLevelColumns: [],
      interactionLevelColumns: [],
    };
  }

  const allColumnNames = dataColumns.map((c) => c.name);

  // Step 2: Classify each column
  const classified = dataColumns.map((c) => ({
    name: c.name,
    isIdentifier: isIdentifierColumn(c.name),
  }));

  // Step 3: Build rowKey from identifier columns
  const identifierIndices = classified
    .map((c, i) => (c.isIdentifier ? i : -1))
    .filter((i) => i !== -1);

  // Edge case: no identifiers found — treat the first column as the row key
  if (identifierIndices.length === 0) {
    return {
      rowKey: [classified[0].name],
      allColumns: allColumnNames,
      entityLevelColumns: [],
      interactionLevelColumns: allColumnNames.slice(1),
    };
  }

  const rowKey = identifierIndices.map((i) => classified[i].name);
  const lastIdentifierIdx = identifierIndices[identifierIndices.length - 1];

  // Step 4: Entity-level = non-identifier columns before (or between) identifier columns
  const entityLevelColumns: string[] = [];
  const identifierIdxSet = new Set(identifierIndices);
  for (let i = 0; i <= lastIdentifierIdx; i++) {
    if (!identifierIdxSet.has(i)) {
      entityLevelColumns.push(classified[i].name);
    }
  }

  // Step 5: Interaction-level = all columns after the last identifier column
  const interactionLevelColumns = classified
    .slice(lastIdentifierIdx + 1)
    .map((c) => c.name);

  return {
    rowKey,
    allColumns: allColumnNames,
    entityLevelColumns,
    interactionLevelColumns,
  };
}

/**
 * Produces a human-readable summary of the inferred contract for the
 * orchestrator agent to narrate to the user.
 *
 * Example output:
 *   "one row per [Phage Name × Host Bacterial Species]"
 */
export function describeContract(contract: ExtractionSchemaContract): string {
  if (contract.rowKey.length === 0) return 'one row per entry';
  const keyStr = contract.rowKey.join(' × ');
  return `one row per [${keyStr}]`;
}
