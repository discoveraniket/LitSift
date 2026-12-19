import { describe, expect, it } from 'vitest';
import {
  buildRejectedSummary,
  extractStructuredRowsTool,
  GRID_TOOLS,
} from '../src/agent/tools/gridTools';
import {
  buildRejectedSummary as buildSummaryFromExtractionModule,
  extractStructuredRowsTool as extractionToolFromModule,
} from '../src/agent/tools/structuredExtractionTool';
import type {
  RejectedRowDiagnostic,
  RejectionReasonCategory,
} from '../src/types/agent';

function diagnostic(
  rowIndex: number,
  reasonCategory: RejectionReasonCategory,
): RejectedRowDiagnostic {
  return {
    rowIndex,
    entityPreview: {},
    reasonCategory,
    missingFields: [],
    message: `Rejected row ${rowIndex}`,
  };
}

describe('structured extraction tool', () => {
  it('returns no summary when there are no rejected rows', () => {
    expect(buildRejectedSummary([])).toBeUndefined();
  });

  it('counts rejection categories and caps diagnostic samples', () => {
    const rejected = [
      diagnostic(1, 'row_key_missing'),
      diagnostic(2, 'missing_columns'),
    ];

    expect(buildRejectedSummary(rejected, 1)).toEqual({
      totalRejected: 2,
      byCategory: {
        row_key_missing: 1,
        no_measurement_data: 0,
        missing_columns: 1,
        invalid_shape: 0,
      },
      samples: [rejected[0]],
      truncated: true,
    });
  });

  it('keeps the extraction tool available through the grid tool exports', () => {
    expect(buildRejectedSummary).toBe(buildSummaryFromExtractionModule);
    expect(extractStructuredRowsTool).toBe(extractionToolFromModule);
    expect(GRID_TOOLS).toContain(extractStructuredRowsTool);
    expect(extractStructuredRowsTool.definition.name).toBe(
      'extract_structured_rows',
    );
  });
});
