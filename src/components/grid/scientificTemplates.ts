import type { GridColumn } from '../../services/gridStateService';

export interface ScientificTemplate {
  id: string;
  name: string;
  description: string;
  columns: GridColumn[];
}

export const SCIENTIFIC_TEMPLATES: ScientificTemplate[] = [
  {
    id: 'pico_review',
    name: 'Systematic Review (PICO)',
    description:
      'Population, Intervention, Comparison, Outcome, and Bias scoring',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      { id: 'population', name: 'Population / Sample', type: 'text' },
      { id: 'intervention', name: 'Intervention / Exposure', type: 'text' },
      { id: 'comparison', name: 'Comparison / Control', type: 'text' },
      { id: 'outcome', name: 'Primary Outcome', type: 'text' },
      { id: 'design', name: 'Study Design', type: 'text' },
      { id: 'bias', name: 'Risk of Bias', type: 'select' },
    ],
  },
  {
    id: 'benchmark_eval',
    name: 'Benchmark & Model Evaluation',
    description:
      'Task domain, datasets, baseline vs proposed method, and accuracy/F1 metrics',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      { id: 'domain', name: 'Task / Domain', type: 'text' },
      { id: 'dataset', name: 'Dataset / Benchmark', type: 'text' },
      { id: 'baseline', name: 'Baseline Method', type: 'text' },
      { id: 'proposed', name: 'Proposed Method', type: 'text' },
      { id: 'metric', name: 'Primary Metric', type: 'text' },
      { id: 'result', name: 'Score / Value', type: 'number' },
    ],
  },
  {
    id: 'corpus_meta',
    name: 'Corpus Metadata Matrix',
    description:
      'DOI, Clean Title, Corresponding Author, Affiliation, Journal, and Year',
    columns: [
      { id: 'doi', name: 'Article DOI', type: 'doi', isMetadata: true },
      { id: 'title', name: 'Paper Title', type: 'text', isMetadata: true },
      {
        id: 'author',
        name: 'Corresponding Author',
        type: 'text',
        isMetadata: true,
      },
      {
        id: 'institution',
        name: 'Author Institution',
        type: 'text',
        isMetadata: true,
      },
      { id: 'journal', name: 'Journal', type: 'text', isMetadata: true },
      { id: 'year', name: 'Publication Year', type: 'text', isMetadata: true },
      { id: 'notes', name: 'Screening Notes', type: 'text' },
    ],
  },
];
