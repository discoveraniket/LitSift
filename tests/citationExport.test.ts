import { describe, expect, it } from 'vitest';
import {
  exportToBibTeX,
  exportToCsv,
  exportToRis,
} from '../src/utils/citationExport';
import type { GridColumn, GridRow } from '../src/services/gridStateService';

const columns: GridColumn[] = [
  { id: 'title', name: 'Title', type: 'text' },
  { id: 'author', name: 'Author', type: 'text' },
  { id: 'journal', name: 'Journal', type: 'text' },
  { id: 'year', name: 'Year', type: 'number' },
  { id: 'doi', name: 'DOI', type: 'doi' },
];

const rows: GridRow[] = [
  {
    id: '1',
    title: 'A, study',
    author: 'Smith; Jones and Lee',
    journal: 'Nature',
    year: '2024',
    doi: '10.1000/example',
  },
  { id: '2', title: 'A second study', author: 'Smith', year: '2024' },
];

describe('citation exports', () => {
  it('creates disambiguated BibTeX keys and skips empty rows', () => {
    const output = exportToBibTeX(columns, [...rows, { id: 'empty' }]);
    expect(output).toContain('@article{smith2024,');
    expect(output).toContain('@article{smith2024_2,');
    expect(output).not.toContain('empty');
  });

  it('splits RIS authors and includes identifiers', () => {
    const output = exportToRis(columns, [rows[0]]);
    expect(output).toContain('AU  - Smith');
    expect(output).toContain('AU  - Jones');
    expect(output).toContain('AU  - Lee');
    expect(output).toContain('DO  - 10.1000/example');
    expect(output).toContain('ER  - ');
  });

  it('quotes commas and quotes in CSV output', () => {
    const output = exportToCsv(columns.slice(0, 2), [
      { id: '1', title: 'A, study', author: 'O"Neil' },
    ]);
    expect(output).toContain('"A, study"');
    expect(output).toContain('"O""Neil"');
  });
});
