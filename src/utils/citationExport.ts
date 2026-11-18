/**
 * Citation and Data Grid Export Utilities
 * Provides standard BibTeX, RIS, and CSV exporters for research literature synthesis.
 */

import { GridColumn, GridRow } from '../services/gridStateService';

export interface ExtractedPaperFields {
  doi?: string;
  title?: string;
  author?: string;
  journal?: string;
  year?: string;
  pmcid?: string;
  pmid?: string;
}

/**
 * Heuristically extracts core bibliographic fields from a grid row and columns.
 */
export function extractBibliographicFields(columns: GridColumn[], row: GridRow): ExtractedPaperFields {
  const fields: ExtractedPaperFields = {};

  for (const col of columns) {
    const val = String(row[col.id] ?? '').trim();
    if (!val) continue;

    const lowerId = col.id.toLowerCase();
    const lowerName = col.name.toLowerCase();

    if (!fields.doi && (col.type === 'doi' || lowerId.includes('doi') || lowerName.includes('doi'))) {
      fields.doi = val;
    } else if (!fields.title && (lowerId.includes('title') || lowerName.includes('title'))) {
      fields.title = val;
    } else if (
      !fields.author &&
      (lowerId.includes('author') || lowerName.includes('author')) &&
      !lowerId.includes('email') &&
      !lowerId.includes('institution') &&
      !lowerId.includes('orcid')
    ) {
      fields.author = val;
    } else if (!fields.journal && (lowerId.includes('journal') || lowerName.includes('journal'))) {
      fields.journal = val;
    } else if (!fields.year && (lowerId.includes('year') || lowerName.includes('year'))) {
      fields.year = val;
    } else if (!fields.pmcid && (lowerId.includes('pmcid') || lowerName.includes('pmcid'))) {
      fields.pmcid = val;
    } else if (!fields.pmid && (lowerId.includes('pmid') || lowerName.includes('pmid'))) {
      fields.pmid = val;
    }
  }

  // Fallbacks from raw row properties if unmapped
  if (!fields.doi && (row.doi || row.DOI || row['Article DOI'])) fields.doi = String(row.doi || row.DOI || row['Article DOI']).trim();
  if (!fields.title && (row.title || row.Title || row['Paper Title'])) fields.title = String(row.title || row.Title || row['Paper Title']).trim();
  if (!fields.author && (row.author || row.Author || row['Corresponding Author'])) fields.author = String(row.author || row.Author || row['Corresponding Author']).trim();
  if (!fields.journal && (row.journal || row.Journal)) fields.journal = String(row.journal || row.Journal).trim();
  if (!fields.year && (row.year || row.Year)) fields.year = String(row.year || row.Year).trim();

  return fields;
}

/**
 * Generates an alphanumeric citation key for BibTeX (e.g. "vaswani2017" or "paper_1").
 */
export function generateCitationKey(fields: ExtractedPaperFields, index: number): string {
  let authorPart = '';
  if (fields.author) {
    const lastName = fields.author.split(/[\s,]+/)[0];
    authorPart = lastName.replace(/[^a-zA-Z]/g, '').toLowerCase();
  }

  const yearPart = fields.year ? fields.year.replace(/[^0-9]/g, '') : '';
  if (authorPart && yearPart) {
    return `${authorPart}${yearPart}`;
  }

  if (fields.title) {
    const firstWord = fields.title.split(/\s+/)[0]?.replace(/[^a-zA-Z]/g, '').toLowerCase() || '';
    if (firstWord) {
      return `${firstWord}${yearPart || index + 1}`;
    }
  }

  return `paper_${index + 1}`;
}

/**
 * Converts grid rows into a formatted BibTeX bibliography string.
 */
export function exportToBibTeX(columns: GridColumn[], rows: GridRow[]): string {
  if (rows.length === 0) return '';

  const entries: string[] = [];
  const usedKeys = new Set<string>();

  rows.forEach((row, idx) => {
    const fields = extractBibliographicFields(columns, row);
    if (!fields.title && !fields.doi) return;

    let citeKey = generateCitationKey(fields, idx);
    let disambiguator = 1;
    while (usedKeys.has(citeKey)) {
      disambiguator++;
      citeKey = `${generateCitationKey(fields, idx)}_${disambiguator}`;
    }
    usedKeys.add(citeKey);

    const lines: string[] = [`@article{${citeKey},`];
    if (fields.title) lines.push(`  title = {${fields.title}},`);
    if (fields.author) lines.push(`  author = {${fields.author}},`);
    if (fields.journal) lines.push(`  journal = {${fields.journal}},`);
    if (fields.year) lines.push(`  year = {${fields.year}},`);
    if (fields.doi) lines.push(`  doi = {${fields.doi}},`);
    if (fields.pmid) lines.push(`  note = {PMID: ${fields.pmid}},`);
    lines.push('}');

    entries.push(lines.join('\n'));
  });

  return entries.join('\n\n');
}

/**
 * Converts grid rows into standard RIS citation format.
 */
export function exportToRis(columns: GridColumn[], rows: GridRow[]): string {
  if (rows.length === 0) return '';

  const entries: string[] = [];

  rows.forEach((row) => {
    const fields = extractBibliographicFields(columns, row);
    if (!fields.title && !fields.doi) return;

    const lines: string[] = ['TY  - JOUR'];
    if (fields.title) lines.push(`TI  - ${fields.title}`);
    if (fields.author) {
      // Split multiple authors if separated by semicolons or 'and'
      const authors = fields.author.split(/;| and /i);
      authors.forEach((a) => {
        const clean = a.trim();
        if (clean) lines.push(`AU  - ${clean}`);
      });
    }
    if (fields.journal) lines.push(`JO  - ${fields.journal}`);
    if (fields.year) lines.push(`PY  - ${fields.year}`);
    if (fields.doi) lines.push(`DO  - ${fields.doi}`);
    if (fields.pmid) lines.push(`ID  - ${fields.pmid}`);
    lines.push('ER  - ');

    entries.push(lines.join('\n'));
  });

  return entries.join('\n\n');
}

/**
 * Produces an RFC 4180 compliant CSV string from columns and rows.
 */
export function exportToCsv(columns: GridColumn[], rows: GridRow[]): string {
  if (columns.length === 0) return '';

  const escapeCsv = (val: unknown): string => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headerLine = columns.map((c) => escapeCsv(c.name)).join(',');
  const rowLines = rows.map((r) =>
    columns.map((c) => escapeCsv(r[c.id] ?? '')).join(',')
  );

  return [headerLine, ...rowLines].join('\n');
}

/**
 * Triggers a client-side file download via an invisible link anchor.
 */
export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
