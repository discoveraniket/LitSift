/**
 * Open Access & Bibliographic Resolver Service
 * Integrates Europe PMC & OpenAlex for free, machine-readable scientific literature.
 */

export interface SearchResultPaper {
  id: string; // e.g. "PMC1054321" or "doi:10.1038/..."
  title: string;
  authors: string[];
  journal?: string;
  year?: number;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  abstract?: string;
  isOpenAccess: boolean;
  oaUrl?: string;
  publisherUrl?: string;
  pdfUrl?: string;
  hasFullTextXml?: boolean;
  xmlUrl?: string;
  license?: string;
  citationCount?: number;
  inLibrary?: boolean;
}

export interface BatchImportResult {
  successful: SearchResultPaper[];
  failed: Array<{
    identifier: string;
    error: string;
  }>;
}

export type InputDetectionKind = 'doi' | 'pmcid' | 'pmid' | 'batch' | 'keyword';

const DOI_REGEX = /\b10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+\b/i;
const PMCID_REGEX = /^PMC\d+$/i;
const PMID_REGEX = /^\d{6,9}$/;

/**
 * Detect what kind of input the user has typed or pasted.
 */
export function detectInputKind(raw: string): InputDetectionKind {
  const trimmed = raw.trim();
  if (!trimmed) return 'keyword';

  // Check if multi-line or contains multiple delimiters
  const lines = trimmed
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length > 1) {
    return 'batch';
  }

  // Check single identifier matches
  if (PMCID_REGEX.test(trimmed)) return 'pmcid';
  if (PMID_REGEX.test(trimmed)) return 'pmid';
  if (DOI_REGEX.test(trimmed) && !trimmed.includes(' ')) return 'doi';

  return 'keyword';
}

/**
 * Extract all identifiers (DOIs, PMCIDs, PMIDs) from a batch text block.
 */
export function extractBatchIdentifiers(raw: string): string[] {
  const tokens = raw
    .split(/[\r\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const results: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    // Check DOI match
    const doiMatch = token.match(DOI_REGEX);
    if (doiMatch) {
      const doi = doiMatch[0];
      if (!seen.has(doi)) {
        seen.add(doi);
        results.push(doi);
      }
      continue;
    }

    // Check PMCID match
    if (PMCID_REGEX.test(token)) {
      const upper = token.toUpperCase();
      if (!seen.has(upper)) {
        seen.add(upper);
        results.push(upper);
      }
      continue;
    }

    // Check PMID match
    if (PMID_REGEX.test(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        results.push(token);
      }
      continue;
    }

    // Otherwise, push raw token if non-empty
    if (!seen.has(token)) {
      seen.add(token);
      results.push(token);
    }
  }

  return results;
}

/**
 * Map raw Europe PMC API result item into SearchResultPaper.
 */
function mapEuropePmcResult(item: Record<string, unknown>): SearchResultPaper {
  const id =
    (item.pmcid as string) ||
    (item.doi as string) ||
    (item.pmid as string) ||
    String(item.id || Date.now());
  const title =
    (item.title as string)?.replace(/<[^>]+>/g, '') || 'Untitled Article';
  const authorString = (item.authorString as string) || '';
  const authors = authorString
    ? authorString.split(',').map((a) => a.trim())
    : [];

  const pubYear = item.pubYear
    ? Number.parseInt(String(item.pubYear), 10)
    : undefined;
  const isOpenAccess = item.isOpenAccess === 'Y';

  let pdfUrl: string | undefined;
  let oaUrl: string | undefined;
  let publisherUrl: string | undefined;

  const urlList =
    (item.fullTextUrlList as { fullTextUrl?: Array<Record<string, unknown>> })
      ?.fullTextUrl || [];
  for (const u of urlList) {
    const docStyle = String(u.documentStyle || '').toLowerCase();
    const site = String(u.site || '').toLowerCase();
    const url = String(u.url || '');
    if (docStyle === 'pdf' && !pdfUrl) {
      pdfUrl = url;
    }
    if (!oaUrl && url) {
      oaUrl = url;
    }
    if (
      !publisherUrl &&
      url &&
      !site.includes('europe') &&
      !site.includes('pubmedcentral')
    ) {
      publisherUrl = url;
    }
  }

  // If PMC ID is present, we have direct Europe PMC PDF and JATS XML
  const pmcid = (item.pmcid as string) || undefined;
  if (pmcid) {
    if (!pdfUrl) {
      pdfUrl = `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf`;
    }
  }

  const doi = (item.doi as string) || undefined;
  if (!publisherUrl && doi) {
    publisherUrl = `https://doi.org/${doi}`;
  }

  return {
    id,
    title,
    authors,
    journal: (item.journalTitle as string) || undefined,
    year: pubYear,
    doi,
    pmid: (item.pmid as string) || undefined,
    pmcid,
    abstract:
      (item.abstractText as string)?.replace(/<[^>]+>/g, '') || undefined,
    isOpenAccess,
    oaUrl,
    publisherUrl,
    pdfUrl,
    hasFullTextXml: Boolean(pmcid),
    xmlUrl: pmcid
      ? `https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcid}/fullTextXML`
      : undefined,
    citationCount:
      typeof item.citedByCount === 'number' ? item.citedByCount : undefined,
  };
}

/**
 * Search Europe PMC by keyword, DOI, PMID, or PMCID.
 */
export async function searchOpenAccessPapers(
  query: string,
  pageSize = 15,
): Promise<SearchResultPaper[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  let formattedQuery = trimmed;

  // Build targeted query if exact identifier
  if (PMCID_REGEX.test(trimmed)) {
    formattedQuery = trimmed.toUpperCase();
  } else if (PMID_REGEX.test(trimmed)) {
    formattedQuery = `ext_id:${trimmed}`;
  } else if (DOI_REGEX.test(trimmed)) {
    formattedQuery = `doi:"${trimmed}"`;
  } else {
    // For general keywords, prioritize open access papers
    formattedQuery = `${trimmed} (OPEN_ACCESS:y OR has_pdf:y)`;
  }

  const endpoint = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(
    formattedQuery,
  )}&format=json&pageSize=${pageSize}&resultType=core`;

  try {
    const response = await fetch(endpoint, {
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Europe PMC returned status ${response.status}`);
    }

    const data = await response.json();
    const results = data?.resultList?.result;

    if (!Array.isArray(results)) {
      return [];
    }

    return results.map(mapEuropePmcResult);
  } catch (err: unknown) {
    console.error('Europe PMC query error:', err);
    throw err;
  }
}

/**
 * Resolve a single identifier (DOI, PMID, PMCID).
 */
export async function resolveSingleIdentifier(
  identifier: string,
): Promise<SearchResultPaper | null> {
  const results = await searchOpenAccessPapers(identifier, 1);
  return results[0] || null;
}

/**
 * Resolve multiple identifiers in batch, categorizing into Success and Failure groups.
 */
export async function resolveBatchIdentifiers(
  identifiers: string[],
  onProgress?: (completed: number, total: number) => void,
): Promise<BatchImportResult> {
  const successful: SearchResultPaper[] = [];
  const failed: Array<{ identifier: string; error: string }> = [];

  let count = 0;
  for (const id of identifiers) {
    try {
      const paper = await resolveSingleIdentifier(id);
      if (paper) {
        successful.push(paper);
      } else {
        failed.push({
          identifier: id,
          error: 'No open access record found for this identifier.',
        });
      }
    } catch (err: unknown) {
      failed.push({
        identifier: id,
        error: err instanceof Error ? err.message : String(err),
      });
    }

    count++;
    if (onProgress) {
      onProgress(count, identifiers.length);
    }
  }

  return { successful, failed };
}

import { sanitizePaperFilename } from '../utils/filenameSanitizer';
import { parseJatsToDocument } from './jatsParser';
import { agentLogger } from '../agent/telemetry/logger';
import {
  generateHumanMarkdown,
  generateBioCJson,
  generateLlmPromptFormat,
} from './paperFormatService';
import { registerPaperInManifest } from './fileSystemService';

/**
 * Stream & download an Open Access paper into the workspace folder:
 * - User-facing: papers/{title}.md (and {title}.pdf if available)
 * - Hidden engine: .litsift/data/{title}.json (BioC JSON) and .litsift/llm/{title}.llm.txt (LLM Prompt Format)
 */
export async function downloadPaperToWorkspaceFolder(
  workspaceDirHandle: FileSystemDirectoryHandle,
  paper: SearchResultPaper,
  options: { preferredFileBase?: string; existingPaperId?: string } = {},
): Promise<{
  pdfSaved: boolean;
  mdSaved: boolean;
  mdPath?: string;
  error?: string;
}> {
  const fileBase =
    options.preferredFileBase?.trim() ||
    sanitizePaperFilename(paper.title, paper.pmcid || paper.pmid || paper.id);
  const paperId =
    options.existingPaperId?.trim() ||
    paper.pmcid ||
    paper.pmid ||
    (paper.doi
      ? `doi_${paper.doi.replace(/[^a-zA-Z0-9]/g, '_')}`
      : `p_${Date.now()}`);

  try {
    // 1. Get or create visible "markdown/" subfolder in workspace
    const markdownDir = await workspaceDirHandle.getDirectoryHandle(
      'markdown',
      { create: true },
    );

    // 2. Get or create hidden ".litsift/" subfolders for machine JSON & LLM context
    const litsiftDir = await workspaceDirHandle.getDirectoryHandle('.litsift', {
      create: true,
    });
    const dataDir = await litsiftDir.getDirectoryHandle('data', {
      create: true,
    });
    const llmDir = await litsiftDir.getDirectoryHandle('llm', { create: true });

    let pdfSaved = false;
    let mdSaved = false;

    // 3. Fetch full-text JATS XML if available
    let xmlText: string | undefined;
    if (paper.xmlUrl) {
      try {
        agentLogger.api(
          'OpenAccess',
          `Fetching full-text JATS XML (${paper.pmcid || fileBase})...`,
        );
        const xmlResp = await fetch(paper.xmlUrl);
        if (xmlResp.ok) {
          xmlText = await xmlResp.text();
        } else {
          agentLogger.warn(
            'OpenAccess',
            `JATS XML fetch returned HTTP ${xmlResp.status}`,
          );
        }
      } catch (e) {
        agentLogger.warn(
          'OpenAccess',
          `Could not fetch full-text JATS XML: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }

    // 4. Parse document into unified structure
    const doc = parseJatsToDocument(paper, xmlText);

    // 5. Generate the 3 synchronized representations
    const markdownContent = generateHumanMarkdown(doc);
    const bioCJson = generateBioCJson(doc);
    const llmContent = generateLlmPromptFormat(doc);

    // 6. Write visible human-friendly Markdown: markdown/{fileBase}.md
    const mdPath = `markdown/${fileBase}.md`;
    const mdFileHandle = await markdownDir.getFileHandle(`${fileBase}.md`, {
      create: true,
    });
    const mdWritable = await (
      mdFileHandle as unknown as {
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }
    ).createWritable();
    await mdWritable.write(markdownContent);
    await mdWritable.close();
    mdSaved = true;

    // 7. Write hidden machine-readable BioC JSON: .litsift/data/{paperId}.json
    const jsonFileHandle = await dataDir.getFileHandle(`${paperId}.json`, {
      create: true,
    });
    const jsonWritable = await (
      jsonFileHandle as unknown as {
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }
    ).createWritable();
    await jsonWritable.write(bioCJson);
    await jsonWritable.close();

    // 8. Write hidden token-optimized LLM format: .litsift/llm/{paperId}.llm.txt
    const llmFileHandle = await llmDir.getFileHandle(`${paperId}.llm.txt`, {
      create: true,
    });
    const llmWritable = await (
      llmFileHandle as unknown as {
        createWritable: () => Promise<{
          write: (data: string) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }
    ).createWritable();
    await llmWritable.write(llmContent);
    await llmWritable.close();

    // 9. Download PDF if available: /{fileBase}.pdf (directly in project root)
    if (paper.pdfUrl) {
      try {
        const pdfResp = await fetch(paper.pdfUrl);
        if (pdfResp.ok) {
          const blob = await pdfResp.blob();
          const pdfFileHandle = await workspaceDirHandle.getFileHandle(
            `${fileBase}.pdf`,
            { create: true },
          );
          const pdfWritable = await (
            pdfFileHandle as unknown as {
              createWritable: () => Promise<{
                write: (data: Blob) => Promise<void>;
                close: () => Promise<void>;
              }>;
            }
          ).createWritable();
          await pdfWritable.write(blob);
          await pdfWritable.close();
          pdfSaved = true;
        }
      } catch (pdfErr) {
        agentLogger.warn(
          'OpenAccess',
          `Direct PDF download skipped (CORS/Paywall): ${pdfErr instanceof Error ? pdfErr.message : String(pdfErr)}`,
        );
      }
    }

    // 10. Register paper in litsift.json manifest
    try {
      await registerPaperInManifest(workspaceDirHandle, {
        id: paperId,
        pdfPath: `${fileBase}.pdf`,
        mdPath,
        dataPath: `.litsift/data/${paperId}.json`,
        llmPath: `.litsift/llm/${paperId}.llm.txt`,
        title: paper.title,
        doi: paper.doi,
        pmcid: paper.pmcid,
        pmid: paper.pmid,
        authors: paper.authors,
        year: paper.year,
        isOpenAccess: paper.isOpenAccess,
        hasOnlineJson: Boolean(paper.hasFullTextXml || xmlText),
        onlineCheckStatus: 'resolved',
        onlineCheckedAt: Date.now(),
        checkedDoi: paper.doi?.trim().toLowerCase(),
        bibliographicMetadata: {
          correspondingAuthor:
            doc.correspondingAuthors?.[0] || paper.authors?.[0],
          authorEmail: doc.correspondingAuthorEmails
            ? Object.values(doc.correspondingAuthorEmails).find(Boolean)
            : undefined,
          journal: doc.journal || paper.journal,
          license: doc.license || paper.license,
          source: 'jats',
        },
      });
    } catch (manifestErr) {
      agentLogger.warn(
        'OpenAccess',
        `Could not register paper in manifest: ${manifestErr instanceof Error ? manifestErr.message : String(manifestErr)}`,
      );
    }

    agentLogger.info(
      'OpenAccess',
      `Saved Open Access files (${mdPath}, pdfSaved=${pdfSaved})`,
    );
    return { pdfSaved, mdSaved, mdPath };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    agentLogger.error(
      'OpenAccess',
      `downloadPaperToWorkspaceFolder failed: ${errMsg}`,
    );
    return {
      pdfSaved: false,
      mdSaved: false,
      error: errMsg,
    };
  }
}

/**
 * Auto-download an Open Access PDF directly to papers/{fileBase}.pdf.
 * Logs progress and errors to agentLogger for bottom panel Output visibility.
 */
export async function downloadPaperPdfToWorkspace(
  workspaceDirHandle: FileSystemDirectoryHandle,
  fileBase: string,
  metadata: {
    doi?: string;
    pmcid?: string;
    pmid?: string;
    title?: string;
    publisherUrl?: string;
    oaUrl?: string;
  },
): Promise<{
  success: boolean;
  error?: string;
  publisherUrl?: string;
  blob?: Blob;
}> {
  const paperTitle = metadata.title || fileBase;
  const canonicalPublisherUrl =
    metadata.publisherUrl ||
    (metadata.doi ? `https://doi.org/${metadata.doi}` : metadata.oaUrl);

  agentLogger.info(
    'PDF',
    `Initiating background PDF auto-download for "${paperTitle}"...`,
  );

  try {
    const candidateUrls: string[] = [];

    // 1. Direct Europe PMC PDF endpoint if PMCID exists
    if (metadata.pmcid) {
      candidateUrls.push(
        `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${metadata.pmcid}&blobtype=pdf`,
      );
    }

    // 2. Query Europe PMC API to resolve direct open access fullTextUrl
    const queryId = metadata.pmcid || metadata.doi || metadata.pmid;
    if (queryId) {
      try {
        agentLogger.info(
          'PDF',
          `Resolving Open Access endpoints for identifier: ${queryId}`,
        );
        const resolvedPaper = await resolveSingleIdentifier(queryId);
        if (
          resolvedPaper?.pdfUrl &&
          !candidateUrls.includes(resolvedPaper.pdfUrl)
        ) {
          candidateUrls.push(resolvedPaper.pdfUrl);
        }
      } catch (e) {
        agentLogger.warn('PDF', `Identifier resolution warning: ${e}`);
      }
    }

    if (candidateUrls.length === 0) {
      agentLogger.warn(
        'PDF',
        `No open access PDF repository link discovered for "${paperTitle}". Publisher webpage recommended.`,
      );
      return {
        success: false,
        error: 'No public Open Access PDF repository link found.',
        publisherUrl: canonicalPublisherUrl,
      };
    }

    // 3. Attempt download from candidate URLs
    for (const url of candidateUrls) {
      try {
        agentLogger.info('PDF', `Attempting stream fetch from: ${url}`);
        const resp = await fetch(url);

        if (!resp.ok) {
          agentLogger.warn('PDF', `HTTP ${resp.status} received from ${url}`);
          continue;
        }

        const contentType = resp.headers.get('content-type') || '';
        // Guard against HTML landing pages served with 200 OK by paywalled portals
        if (contentType.includes('text/html')) {
          agentLogger.warn(
            'PDF',
            `Received HTML response instead of PDF stream from ${url}`,
          );
          continue;
        }

        const blob = await resp.blob();
        if (blob.size < 1000) {
          // Suspiciously small (<1KB)
          agentLogger.warn(
            'PDF',
            `Downloaded blob size too small (${blob.size} bytes), skipping.`,
          );
          continue;
        }

        // Save PDF to workspace root: /{fileBase}.pdf
        const pdfFileHandle = await workspaceDirHandle.getFileHandle(
          `${fileBase}.pdf`,
          { create: true },
        );
        const pdfWritable = await (
          pdfFileHandle as unknown as {
            createWritable: () => Promise<{
              write: (data: Blob) => Promise<void>;
              close: () => Promise<void>;
            }>;
          }
        ).createWritable();
        await pdfWritable.write(blob);
        await pdfWritable.close();

        agentLogger.info(
          'PDF',
          `PDF downloaded successfully (${Math.round(blob.size / 1024)} KB) and saved to /${fileBase}.pdf`,
        );
        return { success: true, blob };
      } catch (streamErr) {
        agentLogger.warn('PDF', `Stream fetch error for ${url}: ${streamErr}`);
      }
    }

    agentLogger.warn(
      'PDF',
      'Auto-download restricted (CORS or Publisher Paywall). Directing to publisher page.',
    );
    return {
      success: false,
      error: 'Direct PDF download restricted by repository or publisher.',
      publisherUrl: canonicalPublisherUrl,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    agentLogger.error('PDF', `Auto-download failed: ${errorMsg}`);
    return {
      success: false,
      error: errorMsg,
      publisherUrl: canonicalPublisherUrl,
    };
  }
}

/**
 * Saves a user-attached local PDF file or dropped blob into /{fileBase}.pdf (workspace root).
 */
export async function saveLocalPdfToWorkspace(
  workspaceDirHandle: FileSystemDirectoryHandle,
  fileBase: string,
  pdfBlobOrFile: Blob | File,
): Promise<{ success: boolean; error?: string }> {
  try {
    agentLogger.info(
      'PDF',
      `Attaching local PDF to workspace for "${fileBase}" (${Math.round(pdfBlobOrFile.size / 1024)} KB)...`,
    );
    const pdfFileHandle = await workspaceDirHandle.getFileHandle(
      `${fileBase}.pdf`,
      { create: true },
    );
    const pdfWritable = await (
      pdfFileHandle as unknown as {
        createWritable: () => Promise<{
          write: (data: Blob) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }
    ).createWritable();
    await pdfWritable.write(pdfBlobOrFile);
    await pdfWritable.close();

    agentLogger.info(
      'PDF',
      `Local PDF successfully attached to /${fileBase}.pdf`,
    );
    return { success: true };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    agentLogger.error('PDF', `Failed to attach local PDF: ${errorMsg}`);
    return { success: false, error: errorMsg };
  }
}
