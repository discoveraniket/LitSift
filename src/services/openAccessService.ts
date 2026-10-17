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
  const lines = trimmed.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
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
  const id = (item.pmcid as string) || (item.doi as string) || (item.pmid as string) || String(item.id || Date.now());
  const title = (item.title as string)?.replace(/<[^>]+>/g, '') || 'Untitled Article';
  const authorString = (item.authorString as string) || '';
  const authors = authorString ? authorString.split(',').map((a) => a.trim()) : [];
  
  const pubYear = item.pubYear ? parseInt(String(item.pubYear), 10) : undefined;
  const isOpenAccess = item.isOpenAccess === 'Y';

  let pdfUrl: string | undefined;
  let oaUrl: string | undefined;

  const urlList = (item.fullTextUrlList as { fullTextUrl?: Array<Record<string, unknown>> })?.fullTextUrl || [];
  for (const u of urlList) {
    const docStyle = String(u.documentStyle || '').toLowerCase();
    const url = String(u.url || '');
    if (docStyle === 'pdf' && !pdfUrl) {
      pdfUrl = url;
    }
    if (!oaUrl && url) {
      oaUrl = url;
    }
  }

  // If PMC ID is present, we have direct Europe PMC PDF and JATS XML
  const pmcid = (item.pmcid as string) || undefined;
  if (pmcid) {
    if (!pdfUrl) {
      pdfUrl = `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcid}&blobtype=pdf`;
    }
  }

  return {
    id,
    title,
    authors,
    journal: (item.journalTitle as string) || undefined,
    year: pubYear,
    doi: (item.doi as string) || undefined,
    pmid: (item.pmid as string) || undefined,
    pmcid,
    abstract: (item.abstractText as string)?.replace(/<[^>]+>/g, '') || undefined,
    isOpenAccess,
    oaUrl,
    pdfUrl,
    hasFullTextXml: Boolean(pmcid),
    xmlUrl: pmcid ? `https://www.ebi.ac.uk/europepmc/webservices/rest/${pmcid}/fullTextXML` : undefined,
    citationCount: typeof item.citedByCount === 'number' ? item.citedByCount : undefined,
  };
}

/**
 * Search Europe PMC by keyword, DOI, PMID, or PMCID.
 */
export async function searchOpenAccessPapers(
  query: string,
  pageSize = 15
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
    formattedQuery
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
export async function resolveSingleIdentifier(identifier: string): Promise<SearchResultPaper | null> {
  const results = await searchOpenAccessPapers(identifier, 1);
  return results[0] || null;
}

/**
 * Resolve multiple identifiers in batch, categorizing into Success and Failure groups.
 */
export async function resolveBatchIdentifiers(
  identifiers: string[],
  onProgress?: (completed: number, total: number) => void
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

/**
 * Convert basic JATS XML to clean Markdown for LLM synthesis and offline reading.
 */
export function convertJatsXmlToMarkdown(xmlString: string, title = 'Article'): string {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'text/xml');

    let md = `# ${title}\n\n`;

    // Abstract
    const abstractEl = doc.querySelector('abstract');
    if (abstractEl) {
      md += `## Abstract\n\n${abstractEl.textContent?.trim() || ''}\n\n`;
    }

    // Body sections
    const sections = doc.querySelectorAll('body sec');
    if (sections.length > 0) {
      sections.forEach((sec) => {
        const secTitle = sec.querySelector('title')?.textContent?.trim() || 'Section';
        md += `### ${secTitle}\n\n`;

        const paragraphs = sec.querySelectorAll('p');
        paragraphs.forEach((p) => {
          const text = p.textContent?.trim();
          if (text) {
            md += `${text}\n\n`;
          }
        });
      });
    } else {
      // Fallback: extract all body paragraphs
      const bodyPs = doc.querySelectorAll('body p');
      bodyPs.forEach((p) => {
        const text = p.textContent?.trim();
        if (text) {
          md += `${text}\n\n`;
        }
      });
    }

    return md.trim();
  } catch {
    return `# ${title}\n\n(Full-text conversion unavailable)`;
  }
}

/**
 * Stream & download an Open Access paper (PDF & clean Markdown) into the workspace folder.
 */
export async function downloadPaperToWorkspaceFolder(
  workspaceDirHandle: FileSystemDirectoryHandle,
  paper: SearchResultPaper
): Promise<{ pdfSaved: boolean; mdSaved: boolean; error?: string }> {
  const sanitize = (str: string) => str.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeId = sanitize(paper.pmcid || paper.doi || paper.pmid || paper.id);

  try {
    // 1. Get or create "papers/" subfolder in workspace
    const papersDir = await workspaceDirHandle.getDirectoryHandle('papers', { create: true });

    let pdfSaved = false;
    let mdSaved = false;

    // 2. Fetch and save clean Markdown text / JATS XML if available
    let markdownContent = `# ${paper.title}\n\n`;
    markdownContent += `**Authors**: ${paper.authors.join(', ')}\n`;
    if (paper.journal) markdownContent += `**Journal**: ${paper.journal} (${paper.year || ''})\n`;
    if (paper.doi) markdownContent += `**DOI**: [${paper.doi}](https://doi.org/${paper.doi})\n`;
    if (paper.pmcid) markdownContent += `**PMC ID**: ${paper.pmcid}\n`;
    markdownContent += `\n---\n\n## Abstract\n\n${paper.abstract || 'No abstract available.'}\n\n`;

    if (paper.xmlUrl) {
      try {
        const xmlResp = await fetch(paper.xmlUrl);
        if (xmlResp.ok) {
          const xmlText = await xmlResp.text();
          const parsedMd = convertJatsXmlToMarkdown(xmlText, paper.title);
          if (parsedMd.length > 200) {
            markdownContent = parsedMd;
          }
        }
      } catch (e) {
        console.warn('Could not fetch full-text JATS XML:', e);
      }
    }

    const mdFileHandle = await papersDir.getFileHandle(`${safeId}.md`, { create: true });
    const mdWritable = await (mdFileHandle as unknown as {
      createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
    }).createWritable();
    await mdWritable.write(markdownContent);
    await mdWritable.close();
    mdSaved = true;

    // 3. Save metadata JSON
    const metaFileHandle = await papersDir.getFileHandle(`${safeId}.meta.json`, { create: true });
    const metaWritable = await (metaFileHandle as unknown as {
      createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }>;
    }).createWritable();
    await metaWritable.write(JSON.stringify(paper, null, 2));
    await metaWritable.close();

    // 4. Download PDF if available and not blocked by CORS
    if (paper.pdfUrl) {
      try {
        const pdfResp = await fetch(paper.pdfUrl);
        if (pdfResp.ok) {
          const blob = await pdfResp.blob();
          const pdfFileHandle = await papersDir.getFileHandle(`${safeId}.pdf`, { create: true });
          const pdfWritable = await (pdfFileHandle as unknown as {
            createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>;
          }).createWritable();
          await pdfWritable.write(blob);
          await pdfWritable.close();
          pdfSaved = true;
        }
      } catch (pdfErr) {
        console.warn('Direct PDF download skipped (CORS/Paywall), Markdown saved:', pdfErr);
      }
    }

    return { pdfSaved, mdSaved };
  } catch (err: unknown) {
    return {
      pdfSaved: false,
      mdSaved: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
