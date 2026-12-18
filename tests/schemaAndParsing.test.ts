import { describe, expect, it } from 'vitest';
import {
  inferContractFromColumns,
  resolveSchemaContract,
  describeContract,
} from '../src/services/schemaContractService';
import {
  cleanPaperText,
  parseAbstractSections,
} from '../src/utils/abstractParser';
import type { GridColumn } from '../src/services/gridStateService';

const columns: GridColumn[] = [
  { id: 'doi', name: 'DOI', type: 'doi', isMetadata: true },
  { id: 'species', name: 'Species', type: 'text' },
  { id: 'temperature', name: 'Temperature', type: 'number' },
  { id: 'result', name: 'Result', type: 'text' },
];

describe('schema inference and paper parsing', () => {
  it('infers identifiers while excluding metadata and measurements', () => {
    const contract = inferContractFromColumns(columns);
    expect(contract.rowKey).toEqual(['Species']);
    expect(contract.interactionLevelColumns).toEqual(['Temperature', 'Result']);
    expect(describeContract(contract)).toBe('one row per [Species]');
  });

  it('honors valid explicit row keys and granularity', () => {
    const contract = resolveSchemaContract({
      columns,
      rowKeyColumnIds: ['result'],
      rowGranularity: 'one_per_primary',
    });
    expect(contract.rowKey).toEqual(['Result']);
    expect(contract.isUserConfigured).toBe(true);
    expect(describeContract(contract)).toContain('consolidated per [Result]');
  });

  it('parses structured abstract sections and normalizes titles', () => {
    const sections = parseAbstractSections(
      'Background: Context. Methods: We tested it. Results: It worked.',
    );
    expect(sections.map((section) => section.title)).toEqual([
      'Background',
      'Methods',
      'Results',
    ]);
    expect(sections[1].body).toBe('We tested it.');
  });

  it('falls back to paragraphs and cleans HTML entities', () => {
    expect(
      parseAbstractSections('First paragraph.\n\nSecond paragraph.'),
    ).toHaveLength(2);
    expect(cleanPaperText('&lt;b&gt;Result&lt;/b&gt;<br>Next')).toBe(
      'Result\nNext',
    );
  });
});
