import type { ResolvedDoiMetadata } from './types';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';

const DOI_EXTRACT_REGEX = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/i;
export const PMID_REGEX = /^\d{6,9}$/;
export const PMCID_REGEX = /^PMC\d+$/i;
export const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

export function normalizeDoi(rawDoi: string): string {
  let cleaned = rawDoi.trim();
  cleaned = cleaned.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  cleaned = cleaned.replace(/^doi:\s*/i, '');
  return cleaned.replace(/[.,;)\]]+$/, '').trim();
}

export function extractDoiFromFrontMatter(text?: string): string | undefined {
  if (!text) return undefined;
  // Scan only front-matter / header before body/references to avoid citing another paper's DOI
  const head = text.slice(0, 3500);
  const match = head.match(DOI_EXTRACT_REGEX);
  if (!match?.[1]) return undefined;
  const cleaned = normalizeDoi(match[1]);
  return cleaned.includes('/') ? cleaned : undefined;
}

export function extractPmidFromFileBase(fileBase?: string): string | undefined {
  if (!fileBase) return undefined;
  const base = getPaperFileBase(fileBase).trim();
  return PMID_REGEX.test(base) ? base : undefined;
}

export function isQueryWorthyTitle(title?: string): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  if (trimmed.length < 20) return false;
  if (/\.(pdf|md|zip|json|txt)$/i.test(trimmed)) return false;
  if (/^\d+$/.test(trimmed)) return false;
  return trimmed.split(/\s+/).length >= 4;
}

export function titlesMatchClosely(
  expected: string,
  candidate: string,
): boolean {
  const a = normalizePaperKey(expected);
  const b = normalizePaperKey(candidate);
  if (!a || !b) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const tokensA = new Set(a.split('_').filter((t) => t.length > 2));
  const tokensB = new Set(b.split('_').filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return false;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  return overlap / Math.min(tokensA.size, tokensB.size) >= 0.7;
}

export function isUnreportedMarker(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const normalized = String(value).trim().toLowerCase();
  return (
    normalized === '' ||
    normalized === 'not reported' ||
    normalized === 'not tested' ||
    normalized === 'not specified' ||
    normalized === 'not available' ||
    normalized === 'n/a' ||
    normalized === 'none'
  );
}

export function pickFirstNonEmpty(
  ...values: Array<string | undefined>
): string | undefined {
  for (const val of values) {
    if (typeof val === 'string' && val.trim() && !isUnreportedMarker(val)) {
      return val.trim();
    }
  }
  return undefined;
}

export function mergeResolvedMetadata(
  base: ResolvedDoiMetadata | null,
  overlay: Partial<ResolvedDoiMetadata> | null,
): ResolvedDoiMetadata | null {
  if (!base && !overlay) return null;
  const a: Partial<ResolvedDoiMetadata> = base || {};
  const b: Partial<ResolvedDoiMetadata> = overlay || {};
  return {
    doi: normalizeDoi(pickFirstNonEmpty(a.doi, b.doi) || ''),
    title: pickFirstNonEmpty(a.title, b.title),
    authors: a.authors?.length ? a.authors : b.authors,
    correspondingAuthor: pickFirstNonEmpty(
      a.correspondingAuthor,
      b.correspondingAuthor,
    ),
    authorEmail: pickFirstNonEmpty(a.authorEmail, b.authorEmail),
    authorInstitution: pickFirstNonEmpty(
      a.authorInstitution,
      b.authorInstitution,
    ),
    authorOrcid: pickFirstNonEmpty(a.authorOrcid, b.authorOrcid),
    journal: pickFirstNonEmpty(a.journal, b.journal),
    year: a.year || b.year,
    license: pickFirstNonEmpty(a.license, b.license),
    pmcid: pickFirstNonEmpty(a.pmcid, b.pmcid),
    pmid: pickFirstNonEmpty(a.pmid, b.pmid),
    isOpenAccess: a.isOpenAccess ?? b.isOpenAccess,
    hasOnlineJson: a.hasOnlineJson ?? b.hasOnlineJson,
  };
}
