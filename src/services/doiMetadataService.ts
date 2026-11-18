/**
 * DOI & Bibliographic Metadata Resolver Service
 * Resolves DOI against workspace cached manifest/data and Europe PMC core API,
 * extracting corresponding author, affiliation/institution, email, and ORCID.
 */

import { readOrCreateWorkspaceManifest, ManifestPaperEntry } from './fileSystemService';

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
}

// In-memory cache to ensure repeated DOI lookups in large matrices are instant
const doiCache = new Map<string, ResolvedDoiMetadata>();

/**
 * Normalizes a DOI string by removing common URL prefixes and whitespace.
 */
export function normalizeDoi(rawDoi: string): string {
  let cleaned = rawDoi.trim();
  cleaned = cleaned.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  cleaned = cleaned.replace(/^doi:\s*/i, '');
  return cleaned.trim();
}

/**
 * Resolves DOI metadata checking workspace manifest first, then Europe PMC core API.
 */
export async function resolveDoiMetadata(
  rawDoi: string,
  workspaceDirHandle?: FileSystemDirectoryHandle
): Promise<ResolvedDoiMetadata | null> {
  const doi = normalizeDoi(rawDoi);
  if (!doi || !doi.includes('/')) return null;

  if (doiCache.has(doi.toLowerCase())) {
    return doiCache.get(doi.toLowerCase())!;
  }

  // 1. Check workspace manifest if handle is provided
  if (workspaceDirHandle) {
    try {
      const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
      if (manifest?.papers) {
        for (const paper of Object.values(manifest.papers) as ManifestPaperEntry[]) {
          if (paper.doi && normalizeDoi(paper.doi).toLowerCase() === doi.toLowerCase()) {
            const localMeta: ResolvedDoiMetadata = {
              doi,
              title: paper.title,
              authors: paper.authors,
              correspondingAuthor: paper.authors?.[0],
              year: paper.year,
              pmcid: paper.pmcid,
              pmid: paper.pmid,
            };

            // Attempt to read machine data if available (.litsift/data/{id}.json)
            if (paper.dataPath) {
              try {
                const pathParts = paper.dataPath.split('/');
                let curDir = workspaceDirHandle;
                for (let i = 0; i < pathParts.length - 1; i++) {
                  curDir = await curDir.getDirectoryHandle(pathParts[i]);
                }
                const fileHandle = await curDir.getFileHandle(pathParts[pathParts.length - 1]);
                const file = await fileHandle.getFile();
                const jsonText = await file.text();
                const parsed = JSON.parse(jsonText);
                if (parsed.authors?.[0]?.email) localMeta.authorEmail = parsed.authors[0].email;
                if (parsed.authors?.[0]?.affiliation) localMeta.authorInstitution = parsed.authors[0].affiliation;
                if (parsed.authors?.[0]?.orcid) localMeta.authorOrcid = parsed.authors[0].orcid;
              } catch {
                // Non-fatal if specific data file isn't found
              }
            }

            doiCache.set(doi.toLowerCase(), localMeta);
            return localMeta;
          }
        }
      }
    } catch {
      // Continue to Europe PMC query fallback
    }
  }

  // 2. Query Europe PMC Core Search
  try {
    const endpoint = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=doi:"${encodeURIComponent(
      doi
    )}"&format=json&resultType=core`;

    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });

    if (!response.ok) return null;

    const data = await response.json();
    const item = data?.resultList?.result?.[0];
    if (!item) return null;

    const rawTitle = (item.title as string)?.replace(/<[^>]+>/g, '') || 'Untitled Article';
    const authorString = (item.authorString as string) || '';
    const authors = authorString ? authorString.split(',').map((a) => a.trim()) : [];

    let correspondingAuthor = authors[0] || '';
    let authorEmail = '';
    let authorInstitution = '';
    let authorOrcid = '';

    // Inspect authorList for structured author info
    const authorList = item.authorList?.author;
    if (Array.isArray(authorList) && authorList.length > 0) {
      // Find designated corresponding author or first author
      const targetAuthor =
        authorList.find((a: any) => a.corresponding === 'Y') || authorList[0];

      if (targetAuthor.fullName) {
        correspondingAuthor = targetAuthor.fullName;
      } else if (targetAuthor.firstName && targetAuthor.lastName) {
        correspondingAuthor = `${targetAuthor.firstName} ${targetAuthor.lastName}`;
      }

      if (targetAuthor.affiliation) {
        authorInstitution = targetAuthor.affiliation;
      } else if (targetAuthor.authorAffiliationDetailsList?.authorAffiliation?.[0]?.affiliation) {
        authorInstitution =
          targetAuthor.authorAffiliationDetailsList.authorAffiliation[0].affiliation;
      }

      // Check author email or affiliation text for an email pattern
      const emailMatch =
        authorInstitution.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      if (emailMatch) {
        authorEmail = emailMatch[1];
      }

      // Check ORCID
      if (targetAuthor.authorId?.type?.toLowerCase() === 'orcid' && targetAuthor.authorId?.value) {
        authorOrcid = `https://orcid.org/${targetAuthor.authorId.value}`;
      }
    }

    const resolved: ResolvedDoiMetadata = {
      doi,
      title: rawTitle,
      authors,
      correspondingAuthor: correspondingAuthor || authors[0],
      authorEmail,
      authorInstitution,
      authorOrcid,
      journal: (item.journalTitle as string) || (item.journalInfo?.journal?.title as string),
      year: item.pubYear ? parseInt(String(item.pubYear), 10) : undefined,
      license: (item.license as string) || (item.isOpenAccess === 'Y' ? 'Open Access' : undefined),
      pmcid: item.pmcid,
      pmid: item.pmid,
    };

    doiCache.set(doi.toLowerCase(), resolved);
    return resolved;
  } catch (err) {
    console.warn(`DOI resolution failed for ${doi}:`, err);
    return null;
  }
}

/**
 * Retrieve list of papers in the active workspace for autocomplete.
 */
export async function getWorkspacePaperSuggestions(
  workspaceDirHandle?: FileSystemDirectoryHandle
): Promise<Array<{ doi: string; title: string; authors?: string[] }>> {
  if (!workspaceDirHandle) return [];
  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    if (!manifest?.papers) return [];

    const suggestions: Array<{ doi: string; title: string; authors?: string[] }> = [];
    for (const paper of Object.values(manifest.papers) as ManifestPaperEntry[]) {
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
  {
    key: 'pmcid',
    name: 'PMCID',
    type: 'text',
    getValue: (meta) => meta.pmcid,
  },
];
