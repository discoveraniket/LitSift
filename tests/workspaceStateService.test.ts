import { describe, expect, it } from 'vitest';
import {
  isPortableState,
  reconcileGridWithCsv,
  type PortableWorkspaceState,
} from '../src/services/workspaceStateService';
import type { ActiveGridState } from '../src/services/gridStateService';

const originalGrid: ActiveGridState = {
  title: 'results.csv',
  filePath: 'results.csv',
  columns: [
    { id: 'old_title', name: 'Title', type: 'text' },
    { id: 'old_result', name: 'Result', type: 'text' },
  ],
  rows: [
    {
      id: 'row-a',
      old_title: 'Paper A',
      old_result: 'Positive',
      _provenance: {
        old_result: {
          fileBase: 'paper-a',
          columnName: 'Result',
          quote: { exact: 'The treatment increased survival.' },
          pageNumber: 4,
        },
      },
    },
    { id: 'row-b', old_title: 'Paper B', old_result: 'Negative' },
  ],
};

describe('portable workspace state', () => {
  it('validates supported state and rejects malformed or unsupported state', () => {
    const valid: PortableWorkspaceState = {
      version: 1,
      migratedAt: 123,
      grid: originalGrid,
      triage: {},
      chatSessions: [],
      activeChatSessionId: null,
      workbenchLayout: null,
      workspaceSession: null,
      readerFormat: null,
      settings: {},
    };

    expect(isPortableState(valid)).toBe(true);
    expect(isPortableState({ ...valid, version: 2 })).toBe(false);
    expect(
      isPortableState({ ...valid, grid: { columns: [], rows: null } }),
    ).toBe(false);
    expect(isPortableState(null)).toBe(false);
  });

  it('uses CSV values and maps matching provenance by column name', () => {
    const restored = reconcileGridWithCsv(
      originalGrid,
      'Title,Result\nPaper A,Positive\nPaper B,Negative\nPaper C,Unknown',
      'results.csv',
    );

    expect(restored.rows).toHaveLength(3);
    expect(restored.rows[0].id).not.toBe('row-a');
    expect(restored.rows[0]._provenance?.col_1_Result).toEqual(
      originalGrid.rows[0]._provenance?.old_result,
    );
    expect(restored.rows[1]._provenance).toBeUndefined();
    expect(restored.rows[2]._provenance).toBeUndefined();
    expect(restored.columns.map((column) => column.name)).toEqual([
      'Title',
      'Result',
    ]);
  });

  it('keeps the browser grid when the CSV has no tabular schema', () => {
    expect(reconcileGridWithCsv(originalGrid, '', 'empty.csv')).toBe(
      originalGrid,
    );
  });
});
