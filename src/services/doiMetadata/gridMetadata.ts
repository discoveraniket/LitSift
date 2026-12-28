import type { BibliographicFieldDef, ResolvedDoiMetadata } from './types';
import type { GridColumn, GridRow } from '../gridStateService';
import { isMetadataColumn } from '../../utils/gridOperations';
import { isUnreportedMarker } from './identifiers';

/**
 * Maps a ResolvedDoiMetadata field onto a specific GridColumn by normalized name/id/type.
 */
function resolveRawMetadataValueForColumn(
  col: GridColumn,
  meta: ResolvedDoiMetadata,
): string | undefined {
  const lowerName = col.name.trim().toLowerCase();
  const lowerId = col.id.trim().toLowerCase();

  if (col.type === 'doi' || lowerId === 'doi' || lowerName.includes('doi')) {
    return meta.doi || undefined;
  }
  if (lowerId === 'title' || lowerName.includes('title')) {
    return meta.title;
  }
  if (lowerName.includes('orcid') || lowerId.includes('orcid')) {
    return meta.authorOrcid;
  }
  if (lowerName.includes('email') || lowerId.includes('email')) {
    return meta.authorEmail;
  }
  if (
    lowerName.includes('institution') ||
    lowerName.includes('affiliation') ||
    lowerId.includes('institution') ||
    lowerId.includes('affiliation')
  ) {
    return meta.authorInstitution;
  }
  if (
    lowerName.includes('corresponding author') ||
    lowerName === 'author' ||
    lowerName === 'authors' ||
    lowerId === 'author'
  ) {
    return meta.correspondingAuthor || meta.authors?.[0];
  }
  if (lowerName.includes('journal') || lowerId === 'journal') {
    return meta.journal;
  }
  if (lowerName.includes('year') || lowerId === 'year') {
    return meta.year ? String(meta.year) : undefined;
  }
  if (lowerName.includes('license') || lowerId === 'license') {
    return meta.license;
  }
  if (lowerName === 'pmcid' || lowerId === 'pmcid') {
    return meta.pmcid;
  }
  if (lowerName === 'pmid' || lowerId === 'pmid') {
    return meta.pmid;
  }
  return undefined;
}

/**
 * Maps a ResolvedDoiMetadata field onto a specific GridColumn by normalized name/id/type.
 * Returns undefined for empty/whitespace-only or "Not reported" placeholder values.
 */
export function resolveMetadataValueForColumn(
  col: GridColumn,
  meta?: ResolvedDoiMetadata | null,
): string | undefined {
  if (!meta) return undefined;
  const raw = resolveRawMetadataValueForColumn(col, meta);
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || isUnreportedMarker(trimmed)) return undefined;
  return trimmed;
}

/**
 * Applies resolved programmatic metadata onto a single GridRow without overwriting
 * existing non-empty user/extracted values (optionally replaces "Not reported").
 */
export function applyMetadataToRow(
  row: GridRow,
  columns: GridColumn[],
  meta: ResolvedDoiMetadata,
  options: { overwriteNotReported?: boolean } = {},
): { updatedRow: GridRow; changed: boolean } {
  const { overwriteNotReported = false } = options;
  let changed = false;
  const updatedRow: GridRow = { ...row };

  for (const col of columns) {
    const value = resolveMetadataValueForColumn(col, meta);
    if (!value) continue;
    const current = String(updatedRow[col.id] ?? '').trim();
    const canWrite =
      !current || (overwriteNotReported && isUnreportedMarker(current));
    if (canWrite && current !== value) {
      updatedRow[col.id] = value;
      changed = true;
    }
  }

  return { updatedRow, changed };
}

/**
 * Returns grid metadata columns (excluding DOI) that still lack a resolved programmatic value.
 */
export function getUnresolvedMetadataColumns(
  columns: GridColumn[],
  meta?: ResolvedDoiMetadata | null,
): GridColumn[] {
  return columns.filter((col) => {
    if (!isMetadataColumn(col)) return false;
    const lowerName = col.name.trim().toLowerCase();
    const lowerId = col.id.trim().toLowerCase();
    if (col.type === 'doi' || lowerId === 'doi' || lowerName.includes('doi'))
      return false;
    return !resolveMetadataValueForColumn(col, meta);
  });
}

export const BIBLIOGRAPHIC_FIELDS: BibliographicFieldDef[] = [
  {
    key: 'title',
    name: 'Paper Title',
    type: 'text',
    getValue: (meta) => meta.title,
  },
  {
    key: 'author',
    name: 'Corresponding Author',
    type: 'text',
    getValue: (meta) => meta.correspondingAuthor || meta.authors?.[0],
  },
  {
    key: 'journal',
    name: 'Journal',
    type: 'text',
    getValue: (meta) => meta.journal,
  },
  {
    key: 'year',
    name: 'Publication Year',
    type: 'number',
    getValue: (meta) => (meta.year ? String(meta.year) : undefined),
  },
  {
    key: 'institution',
    name: 'Author Affiliation',
    type: 'text',
    getValue: (meta) => meta.authorInstitution,
  },
  {
    key: 'email',
    name: 'Author Email',
    type: 'text',
    getValue: (meta) => meta.authorEmail,
  },
  {
    key: 'orcid',
    name: 'Author ORCID',
    type: 'text',
    getValue: (meta) => meta.authorOrcid,
  },
  {
    key: 'license',
    name: 'License',
    type: 'text',
    getValue: (meta) => meta.license,
  },
  { key: 'pmcid', name: 'PMCID', type: 'text', getValue: (meta) => meta.pmcid },
];
