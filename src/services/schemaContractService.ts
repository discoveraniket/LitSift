/**
 * Schema Contract Service for litsift.
 *
 * Resolves the ExtractionSchemaContract directly from the active Data Grid:
 * honors user-configured `rowKeyColumnIds` + `rowGranularity` on `ActiveGridState`,
 * and falls back cleanly to left-to-right identifier inference when unset.
 */

import type { ExtractionSchemaContract } from '../types/agent';
import type {
  ActiveGridState,
  ExtractionGranularityMode,
  GridColumn,
} from './gridStateService';

/**
 * Property and measurement tokens.
 * If a column contains any of these words (e.g. "size", "content", "burst", "latent"),
 * it is considered a property or measurement rather than an entity identifier.
 */
const PROPERTY_OR_MEASUREMENT_TOKENS = new Set([
  'size',
  'content',
  'dimension',
  'dimensions',
  'morphology',
  'taxonomy',
  'period',
  'temperature',
  'ph',
  'moi',
  'characteristic',
  'characteristics',
  'similarity',
  'email',
  'orcid',
  'institution',
  'author',
  'collection',
  'isolation',
  'accession',
  'burst',
  'latent',
  'plaque',
  'rate',
  'count',
  'yield',
  'level',
  'concentration',
  'volume',
  'mass',
  'weight',
  'time',
  'duration',
  'activity',
  'titer',
  'ratio',
  'percentage',
  'percent',
  'score',
  'index',
  'value',
  'status',
  'date',
  'year',
  'doi',
  'shape',
]);

/**
 * Primary identifier tokens — column names representing primary entity identifiers
 * or distinguishing classification keys (e.g. species, host, type, lifestyle, lifecycle).
 */
const PRIMARY_IDENTIFIER_TOKENS = new Set([
  'name',
  'species',
  'strain',
  'gene',
  'drug',
  'compound',
  'organism',
  'isolate',
  'variant',
  'allele',
  'protein',
  'peptide',
  'antibody',
  'host',
  'pathogen',
  'target',
  'ligand',
  'receptor',
  'catalyst',
  'polymer',
  'microbe',
  'fungus',
  'bacteria',
  'bacterium',
  'virus',
  'phage',
  'cell',
  'line',
  'model',
  'treatment',
  'condition',
  'type',
  'lifestyle',
  'lifecycle',
  'class',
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
  if (isPropertyOrMeasurement(columnName)) {
    return false;
  }
  for (const token of PRIMARY_IDENTIFIER_TOKENS) {
    if (hasWholeWord(columnName, token)) return true;
  }
  return false;
}

function partitionColumnsAroundKeys(
  dataColumns: GridColumn[],
  keyColumnIds: Set<string>,
  granularityMode: ExtractionGranularityMode,
  isUserConfigured: boolean,
): ExtractionSchemaContract {
  if (dataColumns.length === 0) {
    return {
      rowKey: [],
      allColumns: [],
      entityLevelColumns: [],
      interactionLevelColumns: [],
      granularityMode,
      isUserConfigured,
    };
  }

  const allColumns = dataColumns.map((c) => c.name);
  const keyIndices = dataColumns
    .map((c, idx) => (keyColumnIds.has(c.id) ? idx : -1))
    .filter((idx) => idx !== -1);

  if (keyIndices.length === 0) {
    return {
      rowKey: [dataColumns[0].name],
      allColumns,
      entityLevelColumns: [],
      interactionLevelColumns: allColumns.slice(1),
      granularityMode,
      isUserConfigured: false,
    };
  }

  const rowKey = keyIndices.map((i) => dataColumns[i].name);
  const keyIdxSet = new Set(keyIndices);
  const lastKeyIdx = keyIndices[keyIndices.length - 1];

  const entityLevelColumns: string[] = [];
  for (let i = 0; i <= lastKeyIdx; i++) {
    if (!keyIdxSet.has(i)) {
      entityLevelColumns.push(dataColumns[i].name);
    }
  }

  const interactionLevelColumns = dataColumns
    .slice(lastKeyIdx + 1)
    .map((c) => c.name);

  return {
    rowKey,
    allColumns,
    entityLevelColumns,
    interactionLevelColumns,
    granularityMode,
    isUserConfigured,
  };
}

/**
 * Infers an ExtractionSchemaContract purely from column names and left-to-right order.
 */
export function inferContractFromColumns(
  columns: GridColumn[],
  granularityMode: ExtractionGranularityMode = 'per_combination',
): ExtractionSchemaContract {
  const dataColumns = columns.filter((c) => !c.isMetadata);
  const inferredIds = new Set(
    dataColumns.filter((c) => isIdentifierColumn(c.name)).map((c) => c.id),
  );
  return partitionColumnsAroundKeys(
    dataColumns,
    inferredIds,
    granularityMode,
    false,
  );
}

/**
 * Resolves the canonical ExtractionSchemaContract from ActiveGridState:
 * honors explicit user rowKeyColumnIds when valid, otherwise falls back to auto-inference.
 */
export function resolveSchemaContract(
  gridState: Pick<
    ActiveGridState,
    'columns' | 'rowKeyColumnIds' | 'rowGranularity'
  >,
): ExtractionSchemaContract {
  const dataColumns = gridState.columns.filter((c) => !c.isMetadata);
  const granularityMode: ExtractionGranularityMode =
    gridState.rowGranularity || 'per_combination';

  if (
    Array.isArray(gridState.rowKeyColumnIds) &&
    gridState.rowKeyColumnIds.length > 0
  ) {
    const selectedSet = new Set(gridState.rowKeyColumnIds);
    const validKeyIds = new Set(
      dataColumns.filter((c) => selectedSet.has(c.id)).map((c) => c.id),
    );
    if (validKeyIds.size > 0) {
      return partitionColumnsAroundKeys(
        dataColumns,
        validKeyIds,
        granularityMode,
        true,
      );
    }
  }

  return inferContractFromColumns(gridState.columns, granularityMode);
}

/**
 * Produces a concise human-readable summary of the active schema contract.
 */
export function describeContract(contract: ExtractionSchemaContract): string {
  if (contract.rowKey.length === 0) return 'one row per entry';
  const keyStr = contract.rowKey.join(' × ');
  if (contract.granularityMode === 'one_per_primary') {
    return `consolidated per [${contract.rowKey[0]}] (keys: ${keyStr})`;
  }
  return `one row per [${keyStr}]`;
}
