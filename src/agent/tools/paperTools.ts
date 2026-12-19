/**
 * Paper Reading and Section Inspection Tools for litsift.
 * Adheres to Atomic-First, active tab fallback, constructive self-healing errors,
 * token budgeting, and defensive runtime parsing.
 */

import type { AgentTool, ToolExecutionContext } from './registry';
import {
  readOrCreateWorkspaceManifest,
  readTextFileHandle,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from '../../services/fileSystemService';
import {
  parsePaperMarkdown,
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import { extractTocFromMarkdown, type TocItem } from '../../utils/tocParser';
import { ensureLocalPdfLlmContext } from '../../services/localPdfLlmContextService';
import {
  batchSetPaperStatus,
  getAllPaperStatuses,
  type PaperTriageStatus,
} from '../../services/paperTriageService';

/**
 * Helper to resolve a paper from an explicit identifier or fallback to the active editor tab.
 */
async function resolvePaper(
  handle: FileSystemDirectoryHandle,
  rawPaperId: unknown,
  context?: ToolExecutionContext,
): Promise<{
  success: boolean;
  paper?: ManifestPaperEntry;
  fileBase?: string;
  error?: string;
}> {
  let manifest: WorkspaceManifest;
  try {
    manifest = await readOrCreateWorkspaceManifest(handle);
  } catch (err: unknown) {
    return {
      success: false,
      error: `Could not read workspace manifest: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const papers = Object.values(manifest.papers || {});
  const query = typeof rawPaperId === 'string' ? rawPaperId.trim() : '';

  // 1. Explicit paperId query provided
  if (query) {
    const queryLower = query.toLowerCase();
    const queryBase = getPaperFileBase(query).toLowerCase();
    const queryKey = normalizePaperKey(query);

    const matched = papers.find((p) => {
      if (p.id && p.id.toLowerCase() === queryLower) return true;
      if (p.doi && p.doi.toLowerCase() === queryLower) return true;
      if (p.pdfPath && p.pdfPath.toLowerCase() === queryLower) return true;
      if (p.pdfPath && getPaperFileBase(p.pdfPath).toLowerCase() === queryBase)
        return true;
      if (p.mdPath && getPaperFileBase(p.mdPath).toLowerCase() === queryBase)
        return true;
      if (p.title && normalizePaperKey(p.title) === queryKey) return true;
      if (
        p.pdfPath &&
        normalizePaperKey(getPaperFileBase(p.pdfPath)) === queryKey
      )
        return true;
      if (p.title && normalizePaperKey(p.title).includes(queryKey)) return true;
      return false;
    });

    if (matched) {
      const fileBase = matched.pdfPath
        ? getPaperFileBase(matched.pdfPath)
        : matched.id;
      return { success: true, paper: matched, fileBase };
    }

    const candidates = papers
      .map((p) => `${p.id} ("${p.title || p.pdfPath}")`)
      .filter(Boolean)
      .slice(0, 6);

    return {
      success: false,
      error: `Paper "${query}" was not found in the workspace library.${
        candidates.length > 0
          ? ` Available paper IDs: [${candidates.join(', ')}].`
          : ' The library has no registered papers yet.'
      }`,
    };
  }

  // 2. Active Tab Fallback: Check if researcher currently has a paper tab active in editor
  const activeCtx = context?.activePaperContext;
  if (activeCtx && (activeCtx.fileBase || activeCtx.doi || activeCtx.title)) {
    const activeBase = (activeCtx.fileBase || '').toLowerCase();
    const activeDoi = (activeCtx.doi || '').toLowerCase();
    const activeTitle = (activeCtx.title || '').toLowerCase();

    const matched = papers.find((p) => {
      if (activeDoi && p.doi && p.doi.toLowerCase() === activeDoi) return true;
      if (
        activeBase &&
        p.pdfPath &&
        getPaperFileBase(p.pdfPath).toLowerCase() === activeBase
      )
        return true;
      if (
        activeBase &&
        p.mdPath &&
        getPaperFileBase(p.mdPath).toLowerCase() === activeBase
      )
        return true;
      if (activeTitle && p.title && p.title.toLowerCase() === activeTitle)
        return true;
      return false;
    });

    if (matched) {
      const fileBase = matched.pdfPath
        ? getPaperFileBase(matched.pdfPath)
        : matched.id;
      return { success: true, paper: matched, fileBase };
    }

    // If paper tab is open but not yet in manifest, synthesize entry from active context
    if (activeCtx.fileBase) {
      const syntheticEntry: ManifestPaperEntry = {
        id: activeCtx.fileBase,
        title: activeCtx.title || activeCtx.fileBase,
        doi: activeCtx.doi,
        pdfPath: `${activeCtx.fileBase}.pdf`,
        mdPath: `markdown/${activeCtx.fileBase}.md`,
        addedAt: Date.now(),
        updatedAt: Date.now(),
      };
      return {
        success: true,
        paper: syntheticEntry,
        fileBase: activeCtx.fileBase,
      };
    }
  }

  // 3. No query provided and no paper open in editor
  const candidates = papers
    .map((p) => p.title || p.pdfPath || p.id)
    .filter(Boolean)
    .slice(0, 6);

  return {
    success: false,
    error: `No "paperId" was specified, and no paper is currently open in the active editor tab. Please specify a paperId or open a paper in the editor.${
      candidates.length > 0
        ? ` Available papers: [${candidates.map((c) => `"${c}"`).join(', ')}].`
        : ''
    }`,
  };
}

/**
 * Reads the paper markdown file text using directory handles.
 */
async function loadPaperMarkdownText(
  handle: FileSystemDirectoryHandle,
  paper: ManifestPaperEntry,
  fileBase?: string,
): Promise<{ text: string; sourcePath: string }> {
  const base =
    fileBase || (paper.pdfPath ? getPaperFileBase(paper.pdfPath) : paper.id);

  // Strategy 1: Check markdown/ subfolder
  try {
    const mdDir = await handle.getDirectoryHandle('markdown');
    const targetFile = paper.mdPath
      ? paper.mdPath.replace(/^markdown[/\\]/, '')
      : `${base}.md`;
    const fileHandle = await mdDir.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: `markdown/${targetFile}` };
  } catch {}

  // Strategy 2: Check legacy papers/ subfolder
  try {
    const papersDir = await handle.getDirectoryHandle('papers');
    const targetFile = `${base}.md`;
    const fileHandle = await papersDir.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: `papers/${targetFile}` };
  } catch {}

  // Strategy 3: Check root folder
  try {
    const targetFile = `${base}.md`;
    const fileHandle = await handle.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: targetFile };
  } catch {}

  throw new Error(
    `Paper "${paper.title || base}" (${paper.id}) only exists as a raw PDF and has no companion Markdown notes file. ` +
      `For structured tabular data extraction directly from raw PDFs, invoke "extract_structured_rows({ paperId: "${paper.id}" })".`,
  );
}

/**
 * 1. paper_get_metadata
 * Retrieves bibliographic metadata and structured abstract with active tab fallback.
 */
export const paperGetMetadataTool: AgentTool = {
  definition: {
    name: 'paper_get_metadata',
    description:
      'Retrieves bibliographic metadata and structured abstract for an academic paper (title, authors, corresponding authors, journal, year, DOI, PMCID, PMID, open-access status, and abstract). If paperId is omitted, automatically inspects the paper currently open in the active editor canvas.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. If omitted, automatically defaults to the active paper currently open in the editor.',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please open a workspace folder first.',
      };
    }

    const resolved = await resolvePaper(handle, args.paperId, context);
    if (!resolved.success || !resolved.paper) {
      return { success: false, error: resolved.error };
    }

    const paper = resolved.paper;
    let markdownMeta: Record<string, unknown> = {};
    let abstractText = '';

    try {
      const { text } = await loadPaperMarkdownText(
        handle,
        paper,
        resolved.fileBase,
      );
      const parsed = parsePaperMarkdown(text);
      markdownMeta = parsed.metadata as unknown as Record<string, unknown>;

      // Extract abstract from parsed metadata or markdown body
      if (parsed.metadata.doi && !paper.doi) paper.doi = parsed.metadata.doi;
      if (parsed.metadata.title && !paper.title)
        paper.title = parsed.metadata.title;

      const abstractMatch = text.match(
        /##\s*Abstract([\s\S]*?)(?=##|\n---|$)/i,
      );
      if (abstractMatch) {
        abstractText = abstractMatch[1].trim();
      }
    } catch {}

    return {
      success: true,
      paperId: paper.id,
      title: paper.title || markdownMeta.title || paper.pdfPath,
      doi: paper.doi || markdownMeta.doi,
      pmcid: paper.pmcid || markdownMeta.pmcid,
      pmid: paper.pmid || markdownMeta.pmid,
      authors: paper.authors || markdownMeta.authors || [],
      correspondingAuthors: markdownMeta.correspondingAuthors || [],
      journal: paper.year
        ? `${markdownMeta.journal || 'Journal'} (${paper.year})`
        : markdownMeta.journal,
      year: paper.year || markdownMeta.year,
      isOpenAccess: markdownMeta.isOpenAccess ?? true,
      hasPdf: Boolean(paper.pdfPath),
      hasMarkdown: Boolean(paper.mdPath),
      abstract:
        abstractText ||
        (markdownMeta.abstract as string) ||
        'No abstract text available in markdown.',
    };
  },
};

/**
 * 2. paper_list_sections
 * Returns structured H2 and H3 table of contents for an academic paper.
 */
export const paperListSectionsTool: AgentTool = {
  definition: {
    name: 'paper_list_sections',
    description:
      'Returns the structured table of contents / section headings (H2 and H3) for an academic paper. Essential for exploring a paper structure before reading specific sections. If paperId is omitted, automatically defaults to the active paper in the editor.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. If omitted, automatically defaults to the active paper currently open in the editor.',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please open a workspace folder first.',
      };
    }

    const resolved = await resolvePaper(handle, args.paperId, context);
    if (!resolved.success || !resolved.paper) {
      return { success: false, error: resolved.error };
    }

    const paper = resolved.paper;
    try {
      const { text } = await loadPaperMarkdownText(
        handle,
        paper,
        resolved.fileBase,
      );
      const toc = extractTocFromMarkdown(text);

      return {
        success: true,
        paperTitle: paper.title || paper.id,
        doi: paper.doi,
        totalSections: toc.length,
        sections: toc.map((t) => ({
          title: t.title,
          level: t.level,
        })),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Could not list sections: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 3. paper_read_section
 * Reads the text of a specific section heading with constructive self-healing guidance on missing sections.
 */
export const paperReadSectionTool: AgentTool = {
  definition: {
    name: 'paper_read_section',
    description:
      'Reads the text content of a specific section (e.g. "Materials and Methods", "Results", "Discussion", "Introduction") of an academic paper. If the requested section is not found, returns available valid section headings for self-healing. If paperId is omitted, defaults to the active paper.',
    parameters: {
      type: 'object',
      properties: {
        sectionName: {
          type: 'string',
          description:
            'The name or partial title of the section heading to read (e.g. "Methods", "Results and Discussion", "Abstract").',
        },
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. If omitted, defaults to the active paper currently open in the editor.',
        },
        maxWords: {
          type: 'number',
          description:
            'Maximum words to return to conserve token budget (default 2500).',
        },
      },
      required: ['sectionName'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please open a workspace folder first.',
      };
    }

    const sectionQuery =
      typeof args.sectionName === 'string' ? args.sectionName.trim() : '';
    if (!sectionQuery) {
      return {
        success: false,
        error:
          'Missing required parameter "sectionName". Please specify which section to read.',
      };
    }

    const resolved = await resolvePaper(handle, args.paperId, context);
    if (!resolved.success || !resolved.paper) {
      return { success: false, error: resolved.error };
    }

    const paper = resolved.paper;
    try {
      const { text } = await loadPaperMarkdownText(
        handle,
        paper,
        resolved.fileBase,
      );
      const toc = extractTocFromMarkdown(text);

      if (toc.length === 0) {
        return {
          success: false,
          error: `The paper "${paper.title || paper.id}" does not have structured markdown headings.`,
        };
      }

      // Fuzzy matching against TOC headings
      const qLower = sectionQuery.toLowerCase();
      let matchedHeading: TocItem | undefined = toc.find(
        (t) => t.title.toLowerCase() === qLower,
      );

      if (!matchedHeading) {
        matchedHeading = toc.find(
          (t) =>
            t.title.toLowerCase().includes(qLower) ||
            qLower.includes(t.title.toLowerCase()),
        );
      }

      if (!matchedHeading) {
        const availableTitles = toc.map((t) => t.title);
        return {
          success: false,
          error: `Section "${sectionQuery}" was not found in paper "${paper.title || paper.id}". Available sections: [${availableTitles.map((t) => `"${t}"`).join(', ')}]. Please retry with one of the available section names.`,
        };
      }

      // Slice section content from heading start to next heading of equal or higher level
      const lines = text.split('\n');
      let capture = false;
      const sectionLines: string[] = [];
      const headingTarget = matchedHeading.title.toLowerCase();

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (trimmed.startsWith('#')) {
          const match = trimmed.match(/^(#{2,3})\s+(.*)$/);
          if (match) {
            const hTitle = match[2].trim().toLowerCase();
            if (hTitle === headingTarget) {
              capture = true;
              sectionLines.push(line);
              continue;
            }
            if (capture) {
              const hLevel = match[1].length;
              if (hLevel <= matchedHeading.level) {
                // Reached next section of equal or higher rank
                break;
              }
            }
          }
        }

        if (capture) {
          sectionLines.push(line);
        }
      }

      const fullSectionText = sectionLines.join('\n').trim();
      const words = fullSectionText.split(/\s+/).filter(Boolean);
      const maxWords =
        typeof args.maxWords === 'number'
          ? Math.max(100, Math.min(args.maxWords, 6000))
          : 2500;
      const isTruncated = words.length > maxWords;
      const returnedText = isTruncated
        ? `${words.slice(0, maxWords).join(' ')}\n\n[...section truncated for token budget...]`
        : fullSectionText;

      return {
        success: true,
        paperTitle: paper.title || paper.id,
        sectionTitle: matchedHeading.title,
        level: matchedHeading.level,
        wordCount: words.length,
        isTruncated,
        content: returnedText,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Could not read section: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 4. paper_search_text
 * Performs fast keyword/snippet search across paper text, returning matching paragraphs with section names.
 */
export const paperSearchTextTool: AgentTool = {
  definition: {
    name: 'paper_search_text',
    description:
      'Performs a fast, token-efficient keyword or phrase search across an academic paper. Returns matching text snippets/paragraphs along with their parent section names. Ideal for finding specific experimental parameters, concentrations, gene names, or measurements without loading entire sections. If paperId is omitted, defaults to active paper.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description:
            'Keyword, phrase, or measurement to search for (e.g. "incubation", "plaque assay", "EDTA", "pH", "MOI").',
        },
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. If omitted, defaults to the active paper currently open in the editor.',
        },
        maxMatches: {
          type: 'number',
          description:
            'Maximum matching snippets to return (default 3, max 10).',
        },
      },
      required: ['query'],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please open a workspace folder first.',
      };
    }

    const searchQuery = typeof args.query === 'string' ? args.query.trim() : '';
    if (!searchQuery) {
      return {
        success: false,
        error:
          'Missing required parameter "query". Please provide a search term.',
      };
    }

    const resolved = await resolvePaper(handle, args.paperId, context);
    if (!resolved.success || !resolved.paper) {
      return { success: false, error: resolved.error };
    }

    const paper = resolved.paper;
    try {
      const { text } = await loadPaperMarkdownText(
        handle,
        paper,
        resolved.fileBase,
      );
      const maxMatches =
        typeof args.maxMatches === 'number'
          ? Math.max(1, Math.min(args.maxMatches, 10))
          : 3;

      // Break text into paragraphs while keeping track of current section heading
      const paragraphs = text.split(/\n\s*\n/);
      const matches: Array<{ section: string; snippet: string }> = [];
      let currentSection = 'Introduction / Preamble';
      const qLower = searchQuery.toLowerCase();

      for (const para of paragraphs) {
        const trimmed = para.trim();
        if (!trimmed) continue;

        // Check if paragraph starts with heading
        const headingMatch = trimmed.match(/^(#{2,3})\s+(.*)$/m);
        if (headingMatch) {
          currentSection = headingMatch[2].trim();
        }

        // Search for term in paragraph
        if (trimmed.toLowerCase().includes(qLower)) {
          // Truncate overly long paragraphs (~150 words) around match
          const cleanSnippet = trimmed.replace(/\r?\n/g, ' ').trim();
          matches.push({
            section: currentSection,
            snippet:
              cleanSnippet.length > 500
                ? `${cleanSnippet.slice(0, 500)}...`
                : cleanSnippet,
          });

          if (matches.length >= maxMatches) break;
        }
      }

      if (matches.length === 0) {
        return {
          success: true,
          paperTitle: paper.title || paper.id,
          query: searchQuery,
          totalMatches: 0,
          message: `No occurrences of "${searchQuery}" were found in paper "${paper.title || paper.id}". Try broader search terms or use paper_list_sections to locate the relevant section.`,
        };
      }

      return {
        success: true,
        paperTitle: paper.title || paper.id,
        query: searchQuery,
        totalMatches: matches.length,
        matches,
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Search failed: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};

/**
 * 5. paper_read_full_context
 * Retrieves the complete token-optimized semantic XML context (.llm.txt) or full markdown for Frontier models.
 */
export const paperReadFullContextTool: AgentTool = {
  definition: {
    name: 'paper_read_full_context',
    description:
      'Retrieves the complete token-optimized semantic XML context (.litsift/llm/{id}.llm.txt) or full markdown text of a paper. Tailored for Cloud Frontier models (Gemini, Claude) with large context windows for holistic cross-paper synthesis. Do NOT use this tool on local models with small context windows; use paper_read_section or paper_search_text instead.',
    parameters: {
      type: 'object',
      properties: {
        paperId: {
          type: 'string',
          description:
            'Canonical paper.id from workspace_get_manifest (e.g. "paper-1794238961980-byli") or DOI. ALWAYS prefer paper.id over title strings. If omitted, defaults to the active paper currently open in the editor.',
        },
        maxLines: {
          type: 'number',
          description: 'Maximum lines of context to return (default 400).',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error:
          'No active workspace directory is open. Please open a workspace folder first.',
      };
    }

    const resolved = await resolvePaper(handle, args.paperId, context);
    if (!resolved.success || !resolved.paper) {
      return { success: false, error: resolved.error };
    }

    const paper = resolved.paper;
    const base =
      resolved.fileBase ||
      (paper.pdfPath ? getPaperFileBase(paper.pdfPath) : paper.id);
    let fullText = '';
    let sourceFormat: 'llm_semantic_xml' | 'markdown' = 'llm_semantic_xml';

    // Reuse or lazily generate the canonical LLM context.
    try {
      fullText = await ensureLocalPdfLlmContext(handle, base, paper);
    } catch (contextError) {
      // Fallback to markdown file
      try {
        const { text } = await loadPaperMarkdownText(handle, paper, base);
        if (parsePaperMarkdown(text).metadata.isOfflineConverted) {
          return {
            success: false,
            error: `Could not prepare local PDF LLM context: ${contextError instanceof Error ? contextError.message : String(contextError)}. Check that the PDF and companion Markdown are available, then retry.`,
          };
        }
        fullText = text;
        sourceFormat = 'markdown';
      } catch (err: unknown) {
        return {
          success: false,
          error: `Could not load full context: ${err instanceof Error ? err.message : String(err)}`,
        };
      }
    }

    const lines = fullText.split(/\r?\n/);
    const maxLines =
      typeof args.maxLines === 'number'
        ? Math.max(50, Math.min(args.maxLines, 1000))
        : 400;
    const isTruncated = lines.length > maxLines;
    const returnedText = isTruncated
      ? lines.slice(0, maxLines).join('\n')
      : fullText;

    return {
      success: true,
      paperTitle: paper.title || paper.id,
      doi: paper.doi,
      source: sourceFormat,
      totalLines: lines.length,
      returnedLines: isTruncated ? maxLines : lines.length,
      isTruncated,
      content: returnedText,
      ...(isTruncated
        ? {
            note: `Context truncated at ${maxLines} lines out of ${lines.length}. Increase maxLines if more lines are needed.`,
          }
        : {}),
    };
  },
};

/**
 * Agent Tool to update the triage status of one or more papers.
 */
export const paperUpdateTriageStatusTool: AgentTool = {
  definition: {
    name: 'paper_update_triage_status',
    description:
      'Update the triage status (pending, done, review, deleted) of one or multiple papers in the workspace.',
    parameters: {
      type: 'object',
      properties: {
        paperIds: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Array of paper IDs, filenames, or file bases to update.',
        },
        status: {
          type: 'string',
          enum: ['pending', 'done', 'review', 'deleted'],
          description: 'New triage status to assign.',
        },
      },
      required: ['paperIds', 'status'],
    },
  },
  async execute(args, context) {
    const handle =
      context?.workspaceDirHandle || context?.workspaceDirectoryHandle;
    const workspaceId =
      context?.workspaceId || context?.activeTab?.id || 'default_ws';
    const paperIds = Array.isArray(args.paperIds)
      ? (args.paperIds as string[])
      : [];
    const status = args.status as PaperTriageStatus;

    if (paperIds.length === 0) {
      return { success: false, error: 'paperIds array cannot be empty.' };
    }
    if (!['pending', 'done', 'review', 'deleted'].includes(status)) {
      return {
        success: false,
        error: `Invalid status "${status}". Allowed: pending, done, review, deleted.`,
      };
    }

    const fileBases = paperIds.map((p) => getPaperFileBase(p));
    const changes = await batchSetPaperStatus(
      workspaceId,
      fileBases,
      status,
      handle,
    );

    return {
      success: true,
      updatedCount: changes.length,
      assignedStatus: status,
      affectedPapers: fileBases,
    };
  },
};

/**
 * Agent Tool to retrieve paper triage statuses in the workspace.
 */
export const paperGetTriageStatusTool: AgentTool = {
  definition: {
    name: 'paper_get_triage_status',
    description:
      'Retrieve the current triage status of papers in the workspace, optionally filtering by status.',
    parameters: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'pending', 'done', 'review', 'deleted'],
          description: 'Status filter (default: "all").',
        },
      },
    },
  },
  async execute(args, context) {
    const workspaceId =
      context?.workspaceId || context?.activeTab?.id || 'default_ws';
    const filter = (
      typeof args.status === 'string' ? args.status.toLowerCase() : 'all'
    ) as string;
    const allStatuses = getAllPaperStatuses(workspaceId);

    const filtered: Record<string, PaperTriageStatus> = {};
    for (const [fileBase, st] of Object.entries(allStatuses)) {
      if (filter === 'all' || st === filter) {
        filtered[fileBase] = st;
      }
    }

    return {
      success: true,
      filter,
      totalCount: Object.keys(filtered).length,
      triage: filtered,
    };
  },
};

/**
 * All Paper Reading, Section Inspection & Triage tools.
 */
export const PAPER_TOOLS: AgentTool[] = [
  paperGetMetadataTool,
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
  paperReadFullContextTool,
  paperUpdateTriageStatusTool,
  paperGetTriageStatusTool,
];
