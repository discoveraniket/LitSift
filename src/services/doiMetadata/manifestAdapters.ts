import type { ResolvedDoiMetadata } from './types';
import type { GridColumn } from '../gridStateService';
import {
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
  readWorkspaceRelativeFile,
  type CachedBibliographicMetadata,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from '../fileSystemService';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import {
  isUnreportedMarker,
  normalizeDoi,
  pickFirstNonEmpty,
} from './identifiers';

export function findManifestPaperEntry(
  manifest: WorkspaceManifest | undefined,
  opts: {
    paperEntry?: ManifestPaperEntry;
    doi?: string;
    fileBase?: string;
    title?: string;
  },
): ManifestPaperEntry | undefined {
  if (opts.paperEntry) {
    if (
      manifest?.papers &&
      opts.paperEntry.id &&
      manifest.papers[opts.paperEntry.id]
    ) {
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
        (p.mdPath &&
          normalizePaperKey(getPaperFileBase(p.mdPath)) === targetKey) ||
        (p.pmid && p.pmid.trim() === opts.fileBase?.trim()),
    );
    if (byBase) return byBase;
  }
  const normDoi = opts.doi ? normalizeDoi(opts.doi).toLowerCase() : '';
  if (normDoi) {
    const byDoi = papers.find(
      (p) => p.doi && normalizeDoi(p.doi).toLowerCase() === normDoi,
    );
    if (byDoi) return byDoi;
  }
  if (opts.title) {
    const targetKey = normalizePaperKey(opts.title);
    return papers.find(
      (p) => p.title && normalizePaperKey(p.title) === targetKey,
    );
  }
  return undefined;
}

export async function readLocalDataJsonMeta(
  workspaceDirHandle: FileSystemDirectoryHandle,
  entry: ManifestPaperEntry,
): Promise<Partial<ResolvedDoiMetadata> | null> {
  if (!entry.dataPath) return null;
  const file = await readWorkspaceRelativeFile(
    workspaceDirHandle,
    entry.dataPath,
  );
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
        const y = Number.parseInt(infons.year, 10);
        if (!Number.isNaN(y)) meta.year = y;
      }
      if (infons.doi) meta.doi = normalizeDoi(infons.doi);
      if (infons.pmid) meta.pmid = infons.pmid;
      if (infons.pmcid) meta.pmcid = infons.pmcid;
      if (infons.license) meta.license = infons.license;
      if (infons.isOpenAccess === 'true') meta.isOpenAccess = true;
      if (infons.correspondingAuthors) {
        meta.correspondingAuthor = infons.correspondingAuthors
          .split(',')[0]
          ?.trim();
      }
      if (infons.correspondingAuthorEmails) {
        try {
          const emailMap = JSON.parse(
            infons.correspondingAuthorEmails,
          ) as Record<string, string>;
          const firstEmail = Object.values(emailMap).find(
            (e) => typeof e === 'string' && e.trim(),
          );
          if (firstEmail) meta.authorEmail = firstEmail.trim();
        } catch {
          // Ignore malformed email map
        }
      }
    }
    if (parsed.authors?.[0]) {
      if (!meta.authorEmail && parsed.authors[0].email)
        meta.authorEmail = parsed.authors[0].email;
      if (!meta.authorInstitution && parsed.authors[0].affiliation)
        meta.authorInstitution = parsed.authors[0].affiliation;
      if (!meta.authorOrcid && parsed.authors[0].orcid)
        meta.authorOrcid = parsed.authors[0].orcid;
    }
    return meta;
  } catch {
    return null;
  }
}

export function buildLocalMetaFromEntry(
  entry?: ManifestPaperEntry,
  fallbackDoi = '',
  fallbackTitle?: string,
): ResolvedDoiMetadata | null {
  if (!entry && !fallbackDoi && !fallbackTitle) return null;
  const bib = entry?.bibliographicMetadata;
  const pdfBase = entry?.pdfPath ? getPaperFileBase(entry.pdfPath) : '';
  const hasRealEntryTitle =
    Boolean(entry?.title) &&
    (entry?.title !== pdfBase ||
      Boolean(bib?.source) ||
      Boolean(entry?.dataPath) ||
      Boolean(entry?.authors?.length));
  const safeFallbackTitle =
    fallbackTitle && fallbackTitle !== pdfBase ? fallbackTitle : undefined;
  return {
    doi: normalizeDoi(entry?.doi || fallbackDoi),
    title: pickFirstNonEmpty(
      hasRealEntryTitle ? entry?.title : undefined,
      safeFallbackTitle,
    ),
    authors: entry?.authors,
    correspondingAuthor: pickFirstNonEmpty(
      bib?.correspondingAuthor,
      entry?.authors?.[0],
    ),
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
  if (!workspaceDirHandle || !paperMeta || Object.keys(paperMeta).length === 0)
    return false;

  try {
    return await mutateWorkspaceManifest(workspaceDirHandle, (manifest) => {
      if (!manifest.papers) return { save: false, result: false };

      const entry =
        (options.paperId ? manifest.papers[options.paperId] : undefined) ||
        findManifestPaperEntry(manifest, {
          doi: options.doi,
          fileBase: options.paperFileBase,
        });
      if (!entry) return { save: false, result: false };

      const bib: CachedBibliographicMetadata = {
        ...(entry.bibliographicMetadata || {}),
      };
      let updated = false;

      for (const [colName, rawVal] of Object.entries(paperMeta)) {
        if (isUnreportedMarker(rawVal)) continue;
        const val = rawVal.trim();
        const col = columns.find(
          (c) => c.name.trim().toLowerCase() === colName.trim().toLowerCase(),
        );
        const lower = (col?.name || colName).trim().toLowerCase();
        const lowerId = (col?.id || '').trim().toLowerCase();

        if (
          (lower.includes('title') || lowerId === 'title') &&
          (!entry.title || entry.title === getPaperFileBase(entry.pdfPath))
        ) {
          entry.title = val;
          updated = true;
        } else if (lower.includes('orcid') || lowerId.includes('orcid')) {
          if (!bib.authorOrcid) {
            bib.authorOrcid = val;
            updated = true;
          }
        } else if (lower.includes('email') || lowerId.includes('email')) {
          if (!bib.authorEmail) {
            bib.authorEmail = val;
            updated = true;
          }
        } else if (
          lower.includes('institution') ||
          lower.includes('affiliation') ||
          lowerId.includes('institution')
        ) {
          if (!bib.authorInstitution) {
            bib.authorInstitution = val;
            updated = true;
          }
        } else if (
          lower.includes('corresponding author') ||
          lower === 'author' ||
          lower === 'authors' ||
          lowerId === 'author'
        ) {
          if (!bib.correspondingAuthor) {
            bib.correspondingAuthor = val;
            updated = true;
          }
        } else if (lower.includes('journal') || lowerId === 'journal') {
          if (!bib.journal) {
            bib.journal = val;
            updated = true;
          }
        } else if (lower.includes('year') || lowerId === 'year') {
          const y = Number.parseInt(val, 10);
          if (!Number.isNaN(y) && !entry.year) {
            entry.year = y;
            updated = true;
          }
        } else if (lower.includes('license') || lowerId === 'license') {
          if (!bib.license) {
            bib.license = val;
            updated = true;
          }
        }
      }

      if (!updated) return { save: false, result: false };
      bib.source =
        bib.source === 'europepmc' || bib.source === 'jats' ? 'merged' : 'llm';
      entry.bibliographicMetadata = bib;
      entry.updatedAt = Date.now();
      return { save: true, result: true };
    });
  } catch {
    return false;
  }
}

export async function getWorkspacePaperSuggestions(
  workspaceDirHandle?: FileSystemDirectoryHandle,
): Promise<Array<{ doi: string; title: string; authors?: string[] }>> {
  if (!workspaceDirHandle) return [];
  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    if (!manifest?.papers) return [];

    const suggestions: Array<{
      doi: string;
      title: string;
      authors?: string[];
    }> = [];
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
