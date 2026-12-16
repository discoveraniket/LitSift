/**
 * DOI & Bibliographic Metadata Resolver Service
 * Resolves metadata locally from .litsift/data/ + litsift.json, performs at most
 * one lifetime Europe PMC core lookup per paper/identifier, and persists both
 * hits and closed-access/not-found misses into litsift.json.
 */

import {
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  readWorkspaceRelativeFile,
  type ManifestPaperEntry,
  type WorkspaceManifest,
  type OnlineMetadataCheckStatus,
  type CachedBibliographicMetadata,
} from './fileSystemService';
import type { GridColumn, GridRow } from './gridStateService';
import { isMetadataColumn } from '../utils/gridOperations';
import { getPaperFileBase, normalizePaperKey } from '../utils/paperReaderUtils';
import { agentLogger } from '../agent/telemetry/logger';

export interface ResolvedDoiMetadata {
  doi: string;
  title?: string;
  authors?: string[];
  correspondingAuthor?: string;
  authorEmail?: string;
  authorInstitution?: string;
  authorOrcid?: string;
  journal?: string;
  year?: number;
  license?: string;
  pmcid?: string;
  pmid?: string;
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
}

export interface ResolvePaperMetadataOptions {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  manifest?: WorkspaceManifest;
  paperEntry?: ManifestPaperEntry;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  title?: string;
  fileBase?: string;
  frontMatterText?: string;
  forceRefresh?: boolean;
  persistToManifest?: boolean;
}

export interface ResolvePaperMetadataResult {
  metadata: ResolvedDoiMetadata | null;
  status: OnlineMetadataCheckStatus;
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
  networkCalled: boolean;
  manifestUpdated: boolean;
  paperEntry?: ManifestPaperEntry;
  error?: string;
}

const sessionCache = new Map<string, ResolvedDoiMetadata | null>();

const DOI_EXTRACT_REGEX = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/i;
const PMID_REGEX = /^\d{6,9}$/;
const PMCID_REGEX = /^PMC\d+$/i;
const EMAIL_REGEX = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/;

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

function isQueryWorthyTitle(title?: string): boolean {
  if (!title) return false;
  const trimmed = title.trim();
  if (trimmed.length < 20) return false;
  if (/\.(pdf|md|zip|json|txt)$/i.test(trimmed)) return false;
  if (/^\d+$/.test(trimmed)) return false;
  return trimmed.split(/\s+/).length >= 4;
}

function titlesMatchClosely(expected: string, candidate: string): boolean {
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

function isUnreportedMarker(value: unknown): boolean {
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

function pickFirstNonEmpty(...values: Array<string | undefined>): string | undefined {
  for (const val of values) {
    if (typeof val === 'string' && val.trim() && !isUnreportedMarker(val)) {
      return val.trim();
    }
  }
  return undefined;
}

function findManifestPaperEntry(
  manifest: WorkspaceManifest | undefined,
  opts: { paperEntry?: ManifestPaperEntry; doi?: string; fileBase?: string; title?: string }
): ManifestPaperEntry | undefined {
  if (opts.paperEntry) {
    if (manifest?.papers && opts.paperEntry.id && manifest.papers[opts.paperEntry.id]) {
      return manifest.papers[opts.paperEntry.id];
    }
    if (!manifest?.papers) return opts.paperEntry;
  }
  if (!manifest?.papers) return undefined;
  const papers = Object.values(manifest.papers);
  if (opts.fileBase) {
    const targetKey = normalizePaperKey(opts.fileBase);
    const byBase = papers.find(
      (p) =>
        normalizePaperKey(getPaperFileBase(p.pdfPath || p.id)) === targetKey ||
        (p.mdPath && normalizePaperKey(getPaperFileBase(p.mdPath)) === targetKey) ||
        (p.pmid && p.pmid.trim() === opts.fileBase?.trim())
    );
    if (byBase) return byBase;
  }
  const normDoi = opts.doi ? normalizeDoi(opts.doi).toLowerCase() : '';
  if (normDoi) {
    const byDoi = papers.find((p) => p.doi && normalizeDoi(p.doi).toLowerCase() === normDoi);
    if (byDoi) return byDoi;
  }
  if (opts.title) {
    const targetKey = normalizePaperKey(opts.title);
    return papers.find((p) => p.title && normalizePaperKey(p.title) === targetKey);
  }
  return undefined;
}

async function readLocalDataJsonMeta(
  workspaceDirHandle: FileSystemDirectoryHandle,
  entry: ManifestPaperEntry
): Promise<Partial<ResolvedDoiMetadata> | null> {
  if (!entry.dataPath) return null;
  const file = await readWorkspaceRelativeFile(workspaceDirHandle, entry.dataPath);
  if (!file) return null;
  try {
    const parsed = JSON.parse(await file.text()) as {
      authors?: Array<{ email?: string; affiliation?: string; orcid?: string }>;
      documents?: Array<{
        infons?: Record<string, string>;
      }>;
    };
    const meta: Partial<ResolvedDoiMetadata> = {};
    const infons = parsed.documents?.[0]?.infons;
    if (infons) {
      if (infons.title) meta.title = infons.title;
      if (infons.journal) meta.journal = infons.journal;
      if (infons.year) {
        const y = parseInt(infons.year, 10);
        if (!Number.isNaN(y)) meta.year = y;
      }
      if (infons.doi) meta.doi = normalizeDoi(infons.doi);
      if (infons.pmid) meta.pmid = infons.pmid;
      if (infons.pmcid) meta.pmcid = infons.pmcid;
      if (infons.license) meta.license = infons.license;
      if (infons.isOpenAccess === 'true') meta.isOpenAccess = true;
      if (infons.correspondingAuthors) {
        meta.correspondingAuthor = infons.correspondingAuthors.split(',')[0]?.trim();
      }
      if (infons.correspondingAuthorEmails) {
        try {
          const emailMap = JSON.parse(infons.correspondingAuthorEmails) as Record<string, string>;
          const firstEmail = Object.values(emailMap).find((e) => typeof e === 'string' && e.trim());
          if (firstEmail) meta.authorEmail = firstEmail.trim();
        } catch {
          // Ignore malformed email map
        }
      }
    }
    if (parsed.authors?.[0]) {
      if (!meta.authorEmail && parsed.authors[0].email) meta.authorEmail = parsed.authors[0].email;
      if (!meta.authorInstitution && parsed.authors[0].affiliation) meta.authorInstitution = parsed.authors[0].affiliation;
      if (!meta.authorOrcid && parsed.authors[0].orcid) meta.authorOrcid = parsed.authors[0].orcid;
    }
    return meta;
  } catch {
    return null;
  }
}

interface EuropePmcAuthor {
  corresponding?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  affiliation?: string;
  authorAffiliationDetailsList?: { authorAffiliation?: Array<{ affiliation?: string }> };
  authorId?: { type?: string; value?: string };
}

function parseEuropePmcItem(item: Record<string, unknown>, fallbackDoi: string): ResolvedDoiMetadata {
  const doi = item.doi ? normalizeDoi(String(item.doi)) : fallbackDoi;
  const rawTitle = (item.title as string)?.replace(/<[^>]+>/g, '') || 'Untitled Article';
  const authorString = (item.authorString as string) || '';
  const authors = authorString ? authorString.split(',').map((a) => a.trim()) : [];

  let correspondingAuthor = authors[0] || '';
  let authorEmail = '';
  let authorInstitution = '';
  let authorOrcid = '';

  const authorList = (item.authorList as { author?: EuropePmcAuthor[] } | undefined)?.author;
  if (Array.isArray(authorList) && authorList.length > 0) {
    const targetAuthor = authorList.find((a) => a.corresponding === 'Y') || authorList[0];

    if (targetAuthor.fullName) {
      correspondingAuthor = targetAuthor.fullName;
    } else if (targetAuthor.firstName && targetAuthor.lastName) {
      correspondingAuthor = `${targetAuthor.firstName} ${targetAuthor.lastName}`;
    }

    if (targetAuthor.affiliation) {
      authorInstitution = targetAuthor.affiliation;
    } else if (targetAuthor.authorAffiliationDetailsList?.authorAffiliation?.[0]?.affiliation) {
      authorInstitution = targetAuthor.authorAffiliationDetailsList.authorAffiliation[0].affiliation || '';
    }

    const emailMatch = authorInstitution.match(EMAIL_REGEX);
    if (emailMatch) {
      authorEmail = emailMatch[1];
    }

    if (targetAuthor.authorId?.type?.toLowerCase() === 'orcid' && targetAuthor.authorId.value) {
      authorOrcid = `https://orcid.org/${targetAuthor.authorId.value}`;
    }
  }

  const journalInfo = item.journalInfo as { journal?: { title?: string } } | undefined;
  const pmcid = (item.pmcid as string) || undefined;
  const isOpenAccess = item.isOpenAccess === 'Y';

  return {
    doi,
    title: rawTitle,
    authors,
    correspondingAuthor: correspondingAuthor || authors[0],
    authorEmail: authorEmail || undefined,
    authorInstitution: authorInstitution || undefined,
    authorOrcid: authorOrcid || undefined,
    journal: (item.journalTitle as string) || journalInfo?.journal?.title,
    year: item.pubYear ? parseInt(String(item.pubYear), 10) : undefined,
    license: (item.license as string) || (isOpenAccess ? 'Open Access' : undefined),
    pmcid,
    pmid: (item.pmid as string) || undefined,
    isOpenAccess,
    hasOnlineJson: Boolean(pmcid),
  };
}

function buildLocalMetaFromEntry(entry?: ManifestPaperEntry, fallbackDoi = '', fallbackTitle?: string): ResolvedDoiMetadata | null {
  if (!entry && !fallbackDoi && !fallbackTitle) return null;
  const bib = entry?.bibliographicMetadata;
  const pdfBase = entry?.pdfPath ? getPaperFileBase(entry.pdfPath) : '';
  const hasRealEntryTitle =
    Boolean(entry?.title) &&
    (entry?.title !== pdfBase || Boolean(bib?.source) || Boolean(entry?.dataPath) || Boolean(entry?.authors?.length));
  const safeFallbackTitle =
    fallbackTitle && fallbackTitle !== pdfBase ? fallbackTitle : undefined;
  return {
    doi: normalizeDoi(entry?.doi || fallbackDoi),
    title: pickFirstNonEmpty(hasRealEntryTitle ? entry?.title : undefined, safeFallbackTitle),
    authors: entry?.authors,
    correspondingAuthor: pickFirstNonEmpty(bib?.correspondingAuthor, entry?.authors?.[0]),
    authorEmail: pickFirstNonEmpty(bib?.authorEmail),
    authorInstitution: pickFirstNonEmpty(bib?.authorInstitution),
    authorOrcid: pickFirstNonEmpty(bib?.authorOrcid),
    journal: pickFirstNonEmpty(bib?.journal),
    year: entry?.year,
    license: pickFirstNonEmpty(bib?.license),
    pmcid: entry?.pmcid,
    pmid: entry?.pmid,
    isOpenAccess: entry?.isOpenAccess,
    hasOnlineJson: entry?.hasOnlineJson,
  };
}

function mergeResolvedMetadata(base: ResolvedDoiMetadata | null, overlay: Partial<ResolvedDoiMetadata> | null): ResolvedDoiMetadata | null {
  if (!base && !overlay) return null;
  const a: Partial<ResolvedDoiMetadata> = base || {};
  const b: Partial<ResolvedDoiMetadata> = overlay || {};
  return {
    doi: normalizeDoi(pickFirstNonEmpty(a.doi, b.doi) || ''),
    title: pickFirstNonEmpty(a.title, b.title),
    authors: a.authors?.length ? a.authors : b.authors,
    correspondingAuthor: pickFirstNonEmpty(a.correspondingAuthor, b.correspondingAuthor),
    authorEmail: pickFirstNonEmpty(a.authorEmail, b.authorEmail),
    authorInstitution: pickFirstNonEmpty(a.authorInstitution, b.authorInstitution),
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

function buildEuropePmcQuery(params: { doi?: string; pmcid?: string; pmid?: string; title?: string }): {
  query: string;
  mode: 'doi' | 'pmcid' | 'pmid' | 'title';
} | null {
  if (params.doi && params.doi.includes('/')) {
    return { query: `doi:"${params.doi}"`, mode: 'doi' };
  }
  if (params.pmcid && PMCID_REGEX.test(params.pmcid)) {
    return { query: params.pmcid.toUpperCase(), mode: 'pmcid' };
  }
  if (params.pmid && PMID_REGEX.test(params.pmid)) {
    return { query: `ext_id:${params.pmid}`, mode: 'pmid' };
  }
  if (isQueryWorthyTitle(params.title)) {
    const cleanTitle = params.title!.replace(/"/g, '').trim();
    return { query: `TITLE:"${cleanTitle}"`, mode: 'title' };
  }
  return null;
}

/**
 * Checks local workspace cache first, performs at most 1 lifetime Europe PMC lookup
 * when unchecked, and persists hits & misses into `litsift.json`.
 */
export async function resolvePaperMetadataWithCache(
  options: ResolvePaperMetadataOptions
): Promise<ResolvePaperMetadataResult> {
  const { workspaceDirHandle, forceRefresh = false, persistToManifest = true } = options;

  let manifest = options.manifest;
  if (!manifest && workspaceDirHandle) {
    try {
      manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    } catch {
      manifest = undefined;
    }
  }

  const frontMatterDoi = extractDoiFromFrontMatter(options.frontMatterText);
  const initialDoi = normalizeDoi(options.doi || frontMatterDoi || '');
  let entry = findManifestPaperEntry(manifest, {
    paperEntry: options.paperEntry,
    doi: initialDoi,
    fileBase: options.fileBase,
    title: options.title,
  });

  const doi = normalizeDoi(initialDoi || entry?.doi || '');
  const pmid = (options.pmid || entry?.pmid || extractPmidFromFileBase(options.fileBase || entry?.pdfPath) || '').trim();
  const pmcid = (options.pmcid || entry?.pmcid || '').trim();
  const title = pickFirstNonEmpty(options.title, entry?.title);

  let merged = buildLocalMetaFromEntry(entry, doi, title);
  if (workspaceDirHandle && entry?.dataPath) {
    const dataMeta = await readLocalDataJsonMeta(workspaceDirHandle, entry);
    merged = mergeResolvedMetadata(dataMeta ? { doi, ...dataMeta } : null, merged);
  }

  // Determine whether litsift.json already recorded an authoritative check for this identifier
  const normalizedDoiLower = doi ? doi.toLowerCase() : '';
  const entryStatus = entry?.onlineCheckStatus;
  const sameDoiOrEmpty = !normalizedDoiLower || !entry?.checkedDoi || entry.checkedDoi === normalizedDoiLower;
  const alreadyCheckedInManifest =
    Boolean(entryStatus && entryStatus !== 'unchecked' && entryStatus !== 'no_identifier' && sameDoiOrEmpty);

  if (alreadyCheckedInManifest && !forceRefresh) {
    return {
      metadata: merged,
      status: entryStatus!,
      isOpenAccess: entry?.isOpenAccess ?? merged?.isOpenAccess,
      hasOnlineJson: entry?.hasOnlineJson ?? merged?.hasOnlineJson,
      networkCalled: false,
      manifestUpdated: false,
      paperEntry: entry,
    };
  }

  // If entry had .litsift/data/{id}.json downloaded previously, treat as resolved without network
  if (entry?.dataPath && !forceRefresh) {
    return {
      metadata: merged,
      status: 'resolved',
      isOpenAccess: entry.isOpenAccess ?? merged?.isOpenAccess,
      hasOnlineJson: true,
      networkCalled: false,
      manifestUpdated: false,
      paperEntry: entry,
    };
  }

  // Check session cache when manifest entry isn't checked yet (or manual DOI without entry)
  const sessionKey = normalizedDoiLower
    ? `doi:${normalizedDoiLower}`
    : pmcid
    ? `pmcid:${pmcid.toUpperCase()}`
    : pmid
    ? `pmid:${pmid}`
    : isQueryWorthyTitle(title)
    ? `title:${normalizePaperKey(title!)}`
    : '';

  if (sessionKey && !forceRefresh && sessionCache.has(sessionKey)) {
    const cached = sessionCache.get(sessionKey) || null;
    const combined = mergeResolvedMetadata(merged, cached);
    return {
      metadata: combined,
      status: cached ? (cached.authorEmail && cached.authorInstitution ? 'resolved' : 'partial') : 'not_found',
      isOpenAccess: cached?.isOpenAccess ?? merged?.isOpenAccess,
      hasOnlineJson: cached?.hasOnlineJson ?? merged?.hasOnlineJson,
      networkCalled: false,
      manifestUpdated: false,
      paperEntry: entry,
    };
  }

  const querySpec = buildEuropePmcQuery({ doi, pmcid, pmid, title });
  if (!querySpec) {
    agentLogger.warn('Metadata', `Skipped Europe PMC lookup (no DOI, PMCID, PMID, or title) for "${options.fileBase || title || 'paper'}"`);
    let manifestUpdated = false;
    if (entry && manifest && persistToManifest && workspaceDirHandle && entry.onlineCheckStatus !== 'no_identifier') {
      entry.onlineCheckStatus = 'no_identifier';
      entry.onlineCheckedAt = Date.now();
      entry.updatedAt = Date.now();
      await saveWorkspaceManifest(workspaceDirHandle, manifest).catch(() => {});
      manifestUpdated = true;
    }
    return {
      metadata: merged,
      status: 'no_identifier',
      networkCalled: false,
      manifestUpdated,
      paperEntry: entry,
    };
  }

  // Perform single Europe PMC query
  try {
    agentLogger.api('Metadata', `Querying Europe PMC (${querySpec.mode}: ${querySpec.query})`);
    const endpoint = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
      querySpec.query
    )}&format=json&pageSize=1&resultType=core`;
    const response = await fetch(endpoint, { headers: { Accept: 'application/json' } });

    if (!response.ok) {
      const httpError = `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}`;
      agentLogger.warn('Metadata', `Europe PMC ${httpError} for ${querySpec.query}`);
      return {
        metadata: merged,
        status: entry?.onlineCheckStatus || 'unchecked',
        networkCalled: true,
        manifestUpdated: false,
        paperEntry: entry,
        error: httpError,
      };
    }

    const data = await response.json();
    const rawItem = data?.resultList?.result?.[0] as Record<string, unknown> | undefined;

    let remoteMeta: ResolvedDoiMetadata | null = null;
    if (rawItem) {
      const candidate = parseEuropePmcItem(rawItem, doi);
      if (querySpec.mode !== 'title' || (title && candidate.title && titlesMatchClosely(title, candidate.title))) {
        remoteMeta = candidate;
      }
    }

    if (sessionKey) {
      sessionCache.set(sessionKey, remoteMeta);
    }

    const combined = mergeResolvedMetadata(remoteMeta, merged);
    const nextStatus: OnlineMetadataCheckStatus = !remoteMeta
      ? 'not_found'
      : remoteMeta.hasOnlineJson || (remoteMeta.correspondingAuthor && remoteMeta.authorInstitution && remoteMeta.authorEmail)
      ? 'resolved'
      : 'partial';

    if (!remoteMeta) {
      agentLogger.warn('Metadata', `Europe PMC returned no matching record for ${querySpec.query}`);
    } else {
      agentLogger.info(
        'Metadata',
        `Europe PMC resolved (${remoteMeta.isOpenAccess ? 'Open Access' : 'Closed Access'}): ${combined?.doi || remoteMeta.pmcid || remoteMeta.pmid || querySpec.query}`,
        {
          isOpenAccess: remoteMeta.isOpenAccess,
          hasOnlineJson: remoteMeta.hasOnlineJson,
          pmcid: remoteMeta.pmcid,
          correspondingAuthor: combined?.correspondingAuthor,
          hasEmail: Boolean(combined?.authorEmail),
          hasInstitution: Boolean(combined?.authorInstitution),
          hasOrcid: Boolean(combined?.authorOrcid),
        }
      );
    }

    let manifestUpdated = false;
    if (manifest && persistToManifest && workspaceDirHandle) {
      let targetEntry = entry;
      if (!targetEntry && options.fileBase) {
        const now = Date.now();
        const newId = `paper-${now}-${Math.random().toString(36).slice(2, 6)}`;
        if (!manifest.papers) manifest.papers = {};
        targetEntry = {
          id: newId,
          title: combined?.title || title || options.fileBase,
          pdfPath: `${options.fileBase}.pdf`,
          mdPath: `markdown/${options.fileBase}.md`,
          addedAt: now,
          updatedAt: now,
        };
        manifest.papers[newId] = targetEntry;
        entry = targetEntry;
      }

      if (targetEntry) {
        const prevBib: CachedBibliographicMetadata = targetEntry.bibliographicMetadata || {};
        targetEntry.isOpenAccess = remoteMeta ? Boolean(remoteMeta.isOpenAccess) : false;
        targetEntry.hasOnlineJson = remoteMeta ? Boolean(remoteMeta.hasOnlineJson) : false;
        targetEntry.onlineCheckStatus = nextStatus;
        targetEntry.onlineCheckedAt = Date.now();
        targetEntry.checkedDoi = (combined?.doi || doi || '').toLowerCase() || undefined;
        if (combined?.doi && !targetEntry.doi) targetEntry.doi = combined.doi;
        if (combined?.pmcid && !targetEntry.pmcid) targetEntry.pmcid = combined.pmcid;
        if (combined?.pmid && !targetEntry.pmid) targetEntry.pmid = combined.pmid;
        if (combined?.title && (!targetEntry.title || targetEntry.title === getPaperFileBase(targetEntry.pdfPath))) {
          targetEntry.title = combined.title;
        }
        if (combined?.authors?.length && !targetEntry.authors?.length) targetEntry.authors = combined.authors;
        if (combined?.year && !targetEntry.year) targetEntry.year = combined.year;
        if (remoteMeta) {
          targetEntry.bibliographicMetadata = {
            correspondingAuthor: pickFirstNonEmpty(prevBib.correspondingAuthor, remoteMeta.correspondingAuthor),
            authorEmail: pickFirstNonEmpty(prevBib.authorEmail, remoteMeta.authorEmail),
            authorInstitution: pickFirstNonEmpty(prevBib.authorInstitution, remoteMeta.authorInstitution),
            authorOrcid: pickFirstNonEmpty(prevBib.authorOrcid, remoteMeta.authorOrcid),
            journal: pickFirstNonEmpty(prevBib.journal, remoteMeta.journal),
            license: pickFirstNonEmpty(prevBib.license, remoteMeta.license),
            source: prevBib.source === 'llm' ? 'merged' : 'europepmc',
          };
        }
        targetEntry.updatedAt = Date.now();
        if (!manifest.papers) manifest.papers = {};
        manifest.papers[targetEntry.id] = targetEntry;
        entry = targetEntry;
        await saveWorkspaceManifest(workspaceDirHandle, manifest).catch(() => {});
        manifestUpdated = true;
      }
    }

    return {
      metadata: combined,
      status: nextStatus,
      isOpenAccess: entry?.isOpenAccess ?? remoteMeta?.isOpenAccess,
      hasOnlineJson: entry?.hasOnlineJson ?? remoteMeta?.hasOnlineJson,
      networkCalled: true,
      manifestUpdated,
      paperEntry: entry,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    agentLogger.error('Metadata', `Europe PMC lookup failed (${querySpec.mode}): ${errMsg}`);
    return {
      metadata: merged,
      status: entry?.onlineCheckStatus || 'unchecked',
      networkCalled: true,
      manifestUpdated: false,
      paperEntry: entry,
      error: errMsg,
    };
  }
}

/**
 * Resolves DOI metadata via unified check-once cache.
 */
export async function resolveDoiMetadata(
  rawDoi: string,
  workspaceDirHandle?: FileSystemDirectoryHandle
): Promise<ResolvedDoiMetadata | null> {
  const doi = normalizeDoi(rawDoi);
  if (!doi || !doi.includes('/')) return null;
  const result = await resolvePaperMetadataWithCache({ doi, workspaceDirHandle });
  return result.metadata;
}

/**
 * Maps a ResolvedDoiMetadata field onto a specific GridColumn by normalized name/id/type.
 */
export function resolveMetadataValueForColumn(
  col: GridColumn,
  meta?: ResolvedDoiMetadata | null
): string | undefined {
  if (!meta) return undefined;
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
  if (lowerName.includes('institution') || lowerName.includes('affiliation') || lowerId.includes('institution') || lowerId.includes('affiliation')) {
    return meta.authorInstitution;
  }
  if (lowerName.includes('corresponding author') || lowerName === 'author' || lowerName === 'authors' || lowerId === 'author') {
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
 * Applies resolved programmatic metadata onto a single GridRow without overwriting
 * existing non-empty user/extracted values (optionally replaces "Not reported").
 */
export function applyMetadataToRow(
  row: GridRow,
  columns: GridColumn[],
  meta: ResolvedDoiMetadata,
  options: { overwriteNotReported?: boolean } = {}
): { updatedRow: GridRow; changed: boolean } {
  const { overwriteNotReported = false } = options;
  let changed = false;
  const updatedRow: GridRow = { ...row };

  for (const col of columns) {
    const value = resolveMetadataValueForColumn(col, meta);
    if (!value) continue;
    const current = String(updatedRow[col.id] ?? '').trim();
    const canWrite = !current || (overwriteNotReported && isUnreportedMarker(current));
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
  meta?: ResolvedDoiMetadata | null
): GridColumn[] {
  return columns.filter((col) => {
    if (!isMetadataColumn(col)) return false;
    const lowerName = col.name.trim().toLowerCase();
    const lowerId = col.id.trim().toLowerCase();
    if (col.type === 'doi' || lowerId === 'doi' || lowerName.includes('doi')) return false;
    return !resolveMetadataValueForColumn(col, meta);
  });
}

/**
 * Persists newly discovered LLM front-matter bibliographic fields into litsift.json
 * so subsequent extractions/backfills do not repeat LLM or API work.
 */
export async function cacheLlmMetadataInManifest(options: {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  paperId?: string;
  paperFileBase?: string;
  doi?: string;
  paperMeta?: Record<string, string>;
  columns: GridColumn[];
}): Promise<boolean> {
  const { workspaceDirHandle, paperMeta, columns } = options;
  if (!workspaceDirHandle || !paperMeta || Object.keys(paperMeta).length === 0) return false;

  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    if (!manifest.papers) return false;

    const entry =
      (options.paperId ? manifest.papers[options.paperId] : undefined) ||
      findManifestPaperEntry(manifest, { doi: options.doi, fileBase: options.paperFileBase });
    if (!entry) return false;

    const bib: CachedBibliographicMetadata = { ...(entry.bibliographicMetadata || {}) };
    let updated = false;

    for (const [colName, rawVal] of Object.entries(paperMeta)) {
      if (isUnreportedMarker(rawVal)) continue;
      const val = rawVal.trim();
      const col = columns.find((c) => c.name.trim().toLowerCase() === colName.trim().toLowerCase());
      const lower = (col?.name || colName).trim().toLowerCase();
      const lowerId = (col?.id || '').trim().toLowerCase();

      if ((lower.includes('title') || lowerId === 'title') && (!entry.title || entry.title === getPaperFileBase(entry.pdfPath))) {
        entry.title = val;
        updated = true;
      } else if (lower.includes('orcid') || lowerId.includes('orcid')) {
        if (!bib.authorOrcid) { bib.authorOrcid = val; updated = true; }
      } else if (lower.includes('email') || lowerId.includes('email')) {
        if (!bib.authorEmail) { bib.authorEmail = val; updated = true; }
      } else if (lower.includes('institution') || lower.includes('affiliation') || lowerId.includes('institution')) {
        if (!bib.authorInstitution) { bib.authorInstitution = val; updated = true; }
      } else if (lower.includes('corresponding author') || lower === 'author' || lower === 'authors' || lowerId === 'author') {
        if (!bib.correspondingAuthor) { bib.correspondingAuthor = val; updated = true; }
      } else if (lower.includes('journal') || lowerId === 'journal') {
        if (!bib.journal) { bib.journal = val; updated = true; }
      } else if (lower.includes('year') || lowerId === 'year') {
        const y = parseInt(val, 10);
        if (!Number.isNaN(y) && !entry.year) { entry.year = y; updated = true; }
      } else if (lower.includes('license') || lowerId === 'license') {
        if (!bib.license) { bib.license = val; updated = true; }
      }
    }

    if (!updated) return false;
    bib.source = bib.source === 'europepmc' || bib.source === 'jats' ? 'merged' : 'llm';
    entry.bibliographicMetadata = bib;
    entry.updatedAt = Date.now();
    await saveWorkspaceManifest(workspaceDirHandle, manifest);
    return true;
  } catch {
    return false;
  }
}

export async function getWorkspacePaperSuggestions(
  workspaceDirHandle?: FileSystemDirectoryHandle
): Promise<Array<{ doi: string; title: string; authors?: string[] }>> {
  if (!workspaceDirHandle) return [];
  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    if (!manifest?.papers) return [];

    const suggestions: Array<{ doi: string; title: string; authors?: string[] }> = [];
    for (const paper of Object.values(manifest.papers)) {
      if (paper.doi) {
        suggestions.push({
          doi: normalizeDoi(paper.doi),
          title: paper.title || paper.pdfPath.replace(/\.pdf$/i, ''),
          authors: paper.authors,
        });
      }
    }
    return suggestions;
  } catch {
    return [];
  }
}

export interface BibliographicFieldDef {
  key: string;
  name: string;
  type: 'text' | 'number';
  getValue: (meta: ResolvedDoiMetadata) => string | undefined;
}

export const BIBLIOGRAPHIC_FIELDS: BibliographicFieldDef[] = [
  { key: 'title', name: 'Paper Title', type: 'text', getValue: (meta) => meta.title },
  { key: 'author', name: 'Corresponding Author', type: 'text', getValue: (meta) => meta.correspondingAuthor || meta.authors?.[0] },
  { key: 'journal', name: 'Journal', type: 'text', getValue: (meta) => meta.journal },
  { key: 'year', name: 'Publication Year', type: 'number', getValue: (meta) => (meta.year ? String(meta.year) : undefined) },
  { key: 'institution', name: 'Author Affiliation', type: 'text', getValue: (meta) => meta.authorInstitution },
  { key: 'email', name: 'Author Email', type: 'text', getValue: (meta) => meta.authorEmail },
  { key: 'orcid', name: 'Author ORCID', type: 'text', getValue: (meta) => meta.authorOrcid },
  { key: 'license', name: 'License', type: 'text', getValue: (meta) => meta.license },
  { key: 'pmcid', name: 'PMCID', type: 'text', getValue: (meta) => meta.pmcid },
];
