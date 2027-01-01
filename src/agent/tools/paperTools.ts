/**
 * Paper Reading and Section Inspection Tools for litsift.
 * Adheres to Atomic-First, active tab fallback, constructive self-healing errors,
 * token budgeting, and defensive runtime parsing.
 */

import type { AgentTool } from './registry';
import {
  loadPaperMarkdownText,
  resolvePaper,
} from './paperTools/paperResolver';
import {
  parsePaperMarkdown,
  getPaperFileBase,
} from '../../utils/paperReaderUtils';
import { ensureLocalPdfLlmContext } from '../../services/localPdfLlmContextService';
import {
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
} from './paperTools/sectionTools';
import {
  paperGetTriageStatusTool,
  paperUpdateTriageStatusTool,
} from './paperTools/triageTools';

export {
  paperListSectionsTool,
  paperReadSectionTool,
  paperSearchTextTool,
} from './paperTools/sectionTools';

export {
  paperGetTriageStatusTool,
  paperUpdateTriageStatusTool,
} from './paperTools/triageTools';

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
    } catch {
      // Fallback to markdown file
      try {
        const { text } = await loadPaperMarkdownText(handle, paper, base);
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
