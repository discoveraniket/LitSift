/**
 * Table of Contents (TOC) Parser
 * Extracts structured H2 and H3 section headings from academic Markdown documents.
 */

export interface TocItem {
  id: string;
  title: string;
  level: 2 | 3;
  index: number;
  pageNumber?: number;
}

/**
 * Creates a URL-safe, deterministic anchor slug from heading text.
 */
export function slugifyHeading(
  text: string,
  existingSlugs?: Set<string>,
): string {
  let slug = text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-');

  if (!slug) slug = 'section';

  if (existingSlugs) {
    let uniqueSlug = slug;
    let counter = 1;
    while (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${slug}-${counter}`;
      counter++;
    }
    existingSlugs.add(uniqueSlug);
    return uniqueSlug;
  }

  return slug;
}

/**
 * Parses markdown content into a list of H2 and H3 headings,
 * safely ignoring YAML frontmatter and fenced code blocks.
 */
export function extractTocFromMarkdown(rawContent: string): TocItem[] {
  if (!rawContent) return [];

  const items: TocItem[] = [];
  const lines = rawContent.split('\n');
  let inFrontmatter = false;
  let inCodeBlock = false;
  let frontmatterPassed = false;
  const existingSlugs = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();

    // Skip YAML frontmatter
    if (!frontmatterPassed && i === 0 && line.startsWith('---')) {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (line.startsWith('---')) {
        inFrontmatter = false;
        frontmatterPassed = true;
      }
      continue;
    }

    // Skip fenced code blocks
    if (line.startsWith('```')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    // Detect H2 and H3 headings
    if (line.startsWith('### ')) {
      const rawTitle = line.slice(4).trim();
      const cleanTitle = rawTitle.replace(/\s*#+$/, '').trim();
      if (cleanTitle) {
        const id = slugifyHeading(cleanTitle, existingSlugs);
        items.push({
          id,
          title: cleanTitle,
          level: 3,
          index: items.length,
        });
      }
    } else if (line.startsWith('## ')) {
      const rawTitle = line.slice(3).trim();
      const cleanTitle = rawTitle.replace(/\s*#+$/, '').trim();
      if (cleanTitle) {
        const id = slugifyHeading(cleanTitle, existingSlugs);
        items.push({
          id,
          title: cleanTitle,
          level: 2,
          index: items.length,
        });
      }
    }
  }

  return items;
}
