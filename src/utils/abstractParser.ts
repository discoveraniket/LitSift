/**
 * Scientific Abstract Parser Utility
 * Detects structured headers (Background, Methods, Results, Conclusion)
 * or cleans paragraphs for display.
 */

export interface AbstractSection {
  title?: string;
  body: string;
}

const SECTION_KEYWORDS = [
  'BACKGROUND',
  'OBJECTIVE',
  'OBJECTIVES',
  'METHODS',
  'METHOD',
  'RESULTS',
  'FINDINGS',
  'CONCLUSIONS',
  'CONCLUSION',
  'DISCUSSION',
  'SIGNIFICANCE',
  'RATIONALE',
];

const CHECK_PATTERN = new RegExp(
  `(?:^|\\s+)(${SECTION_KEYWORDS.join('|')}):?\\s+`,
  'i'
);

export function parseAbstractSections(rawAbstract?: string): AbstractSection[] {
  if (!rawAbstract) return [];
  const text = rawAbstract.trim();
  if (!text) return [];

  if (!CHECK_PATTERN.test(text)) {
    const paragraphs = text.split(/[\r\n]{2,}/).map((p) => p.trim()).filter(Boolean);
    return paragraphs.length > 0
      ? paragraphs.map((p) => ({ body: p }))
      : [{ body: text }];
  }

  const regex = new RegExp(`(?:^|\\s+)(${SECTION_KEYWORDS.join('|')}):?\\s+`, 'gi');
  const sections: AbstractSection[] = [];
  let lastIndex = 0;
  let lastTitle: string | undefined = undefined;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const matchStart = match.index;
    if (matchStart > lastIndex) {
      const content = text.slice(lastIndex, matchStart).trim();
      if (content) {
        sections.push({ title: lastTitle, body: content });
      }
    }
    lastTitle = match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase();
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    const trailing = text.slice(lastIndex).trim();
    if (trailing) {
      sections.push({ title: lastTitle, body: trailing });
    }
  }

  return sections.length > 0 ? sections : [{ body: text }];
}

/**
 * Strips HTML tags and decodes common HTML entities from titles and abstracts.
 */
export function cleanPaperText(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/<[^>]+>/g, '') // remove formatting tags
    .replace(/\s+/g, ' ')
    .trim();
}

