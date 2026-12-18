import { describe, expect, it } from 'vitest';
import {
  deleteColumns,
  isMeaningfulCellValue,
  mergeColumns,
  mergeRows,
  splitRow,
} from '../src/utils/gridOperations';
import type {
  ActiveGridState,
  GridColumn,
} from '../src/services/gridStateService';

const columns: GridColumn[] = [
  { id: 'title', name: 'Title', type: 'text' },
  { id: 'species', name: 'Species', type: 'text' },
  { id: 'result', name: 'Result', type: 'text' },
];

const state: ActiveGridState = {
  title: 'papers.csv',
  columns,
  rows: [
    { id: 'r1', title: 'Paper', species: 'Virus', result: 'positive' },
    { id: 'r2', title: 'Paper', species: 'Virus', result: 'negative' },
  ],
};

describe('grid operations', () => {
  it('splits a row while preserving metadata and clearing data columns', () => {
    const result = splitRow(state, 'r1');
    expect(result).not.toBeNull();
    expect(result?.nextState.rows).toHaveLength(3);
    expect(result?.nextState.rows[1]).toMatchObject({
      title: 'Paper',
      species: '',
      result: '',
    });
  });

  it('merges columns without duplicating identical values', () => {
    const merged = mergeColumns(state, {
      columnIds: ['species', 'result'],
      newColumnName: 'Summary',
    });
    const newColumn = merged.columns.find(
      (column) => column.name === 'Summary',
    );
    expect(newColumn).toBeDefined();
    expect(merged.rows[0][newColumn?.id ?? '']).toBe('Virus • positive');
  });

  it('merges selected rows into a bullet-separated row', () => {
    const result = mergeRows(state, ['r1', 'r2']);
    expect(result?.nextState.rows).toHaveLength(1);
    expect(result?.nextState.rows[0].result).toBe('• positive\n• negative');
  });

  it('deletes columns by name and removes their row values', () => {
    const result = deleteColumns(state, ['Result']);
    expect(result.columns.map((column) => column.id)).not.toContain('result');
    expect(result.rows[0]).not.toHaveProperty('result');
  });

  it('recognizes missing-value markers', () => {
    expect(isMeaningfulCellValue('not reported')).toBe(false);
    expect(isMeaningfulCellValue('Observed')).toBe(true);
  });
});
