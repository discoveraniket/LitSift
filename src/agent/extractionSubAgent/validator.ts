import type {
  ExtractionSchemaContract,
  RejectedRowDiagnostic,
  RejectionReasonCategory,
} from '../../types/agent';
import type { RawExtractedRow, ValidationResult } from './types';
import { isMeaningfulCellValue } from '../../utils/gridOperations';
import { agentLogger } from '../telemetry/logger';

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

  for (const [idx, item] of raw.entries()) {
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
      continue;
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
      continue;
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
      continue;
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
        continue;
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
      continue;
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
  }

  return { valid, rejected };
}
