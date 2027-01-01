import type { AgentTool } from '../registry';
import { loadPaperMarkdownText, resolvePaper } from './paperResolver';
import { extractTocFromMarkdown, type TocItem } from '../../../utils/tocParser';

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
