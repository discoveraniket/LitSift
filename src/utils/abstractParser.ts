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
  'METHODOLOGY',
  'RESULTS',
  'FINDINGS',
  'CONCLUSIONS',
  'CONCLUSION',
  'DISCUSSION',
  'SIGNIFICANCE',
  'RATIONALE',
  'IMPORTANCE',
  'CONTEXT',
  'AIM',
  'AIMS',
];

const KW_GROUP = SECTION_KEYWORDS.join('|');

export function parseAbstractSections(rawAbstract?: string): AbstractSection[] {
  if (!rawAbstract) return [];
  const text = rawAbstract.trim();
  if (!text) return [];

  // Match keyword followed by a colon (case-insensitive) e.g. "Background:", "Results:"
  const colonRegex = new RegExp(
    `(?:^|[\\r\\n]+|(?<=[.!?]\\s+))(?:\\*\\*)?(${KW_GROUP})(?:\\*\\*)?:\\s*`,
    'gi',
  );
  // Match exact ALL-CAPS keyword at start of line/sentence without colon
  const capsRegex = new RegExp(
    `(?:^|[\\r\\n]+|(?<=[.!?]\\s+))(?:\\*\\*)?(${KW_GROUP})(?:\\*\\*)?(?=[\\s\\r\\n.-])`,
    'g',
  );

  const matches: Array<{
    title: string;
    matchStart: number;
    matchEnd: number;
  }> = [];
  let m: RegExpExecArray | null;

  m = colonRegex.exec(text);
  while (m !== null) {
    matches.push({
      title: m[1],
      matchStart: m.index,
      matchEnd: colonRegex.lastIndex,
    });
    m = colonRegex.exec(text);
  }
  m = capsRegex.exec(text);
  while (m !== null) {
    // Avoid duplicate if colon regex already matched at this location
    const matchIndex = m.index;
    if (
      !matches.some(
        (existing) => Math.abs(existing.matchStart - matchIndex) < 4,
      )
    ) {
      matches.push({
        title: m[1],
        matchStart: matchIndex,
        matchEnd: capsRegex.lastIndex,
      });
    }
    m = capsRegex.exec(text);
  }

  // If no structured section headings detected, split by double newlines or return single body
  if (matches.length === 0) {
    const paragraphs = text
      .split(/[\r\n]{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    return paragraphs.length > 0
      ? paragraphs.map((p) => ({ body: p }))
      : [{ body: text }];
  }

  // Sort matches chronologically
  matches.sort((a, b) => a.matchStart - b.matchStart);

  const sections: AbstractSection[] = [];
  let lastIndex = 0;
  let lastTitle: string | undefined = undefined;

  for (const match of matches) {
    if (match.matchStart > lastIndex) {
      const content = text.slice(lastIndex, match.matchStart).trim();
      if (content) {
        sections.push({ title: lastTitle, body: content });
      }
    }
    lastTitle =
      match.title.charAt(0).toUpperCase() + match.title.slice(1).toLowerCase();
    lastIndex = match.matchEnd;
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
    .replace(/<\/(p|div|h[1-6]|sec)>/gi, '\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '') // remove formatting tags
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
