function normalizeText(value: string): string {
  return value
    .normalize('NFKD')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function getFrontmatter(content: string): {
  frontmatter: string;
  body: string;
} {
  const trimmed = content.trim();
  if (!trimmed.startsWith('---')) return { frontmatter: '', body: trimmed };
  const end = trimmed.indexOf('\n---', 3);
  if (end < 0) return { frontmatter: '', body: trimmed };
  return {
    frontmatter: trimmed.slice(3, end).trim(),
    body: trimmed.slice(end + 4).trim(),
  };
}

function updateFrontmatter(
  frontmatter: string,
  updates: Record<string, string>,
): string {
  const remaining = new Map(Object.entries(updates));
  const lines = frontmatter ? frontmatter.split('\n') : [];
  const updatedLines = lines.map((line) => {
    const separator = line.indexOf(':');
    if (separator < 0) return line;
    const key = line.slice(0, separator).trim();
    const value = remaining.get(key);
    if (value === undefined) return line;
    remaining.delete(key);
    return `${key}: ${value}`;
  });
  for (const [key, value] of remaining) updatedLines.push(`${key}: ${value}`);
  return `---\n${updatedLines.join('\n')}\n---`;
}

function removeLabeledAbstract(body: string): {
  body: string;
  removed: boolean;
} {
  const lines = body.split('\n');
  const headingIndex = lines.findIndex((line) =>
    /^#{1,6}\s+(?:\d+[.)]?\s*)?abstract\b.*$/i.test(line.trim()),
  );
  if (headingIndex < 0) return { body, removed: false };

  const level = (lines[headingIndex].match(/^#+/) || ['##'])[0].length;
  let endIndex = lines.length;
  for (let i = headingIndex + 1; i < lines.length; i++) {
    const heading = lines[i].match(/^(#{1,6})\s+/);
    if (heading && heading[1].length <= level) {
      endIndex = i;
      break;
    }
  }
  lines.splice(headingIndex, endIndex - headingIndex);
  return {
    body: lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    removed: true,
  };
}

function extractOnlineAbstract(body: string): string {
  const lines = body.split('\n');
  const headingIndex = lines.findIndex((line) =>
    /^#{1,6}\s+abstract\s*$/i.test(line.trim()),
  );
  if (headingIndex < 0) return body;

  const level = (lines[headingIndex].match(/^#+/) || ['##'])[0].length;
  let endIndex = lines.length;
  for (let i = headingIndex + 1; i < lines.length; i++) {
    const heading = lines[i].match(/^(#{1,6})\s+/);
    if (heading && heading[1].length <= level) {
      endIndex = i;
      break;
    }
  }
  return lines
    .slice(headingIndex + 1, endIndex)
    .join('\n')
    .trim();
}

function isCloseAbstractMatch(paragraph: string, abstract: string): boolean {
  const normalizedParagraph = normalizeText(paragraph);
  const normalizedAbstract = normalizeText(abstract);
  if (normalizedParagraph.length < 80 || normalizedAbstract.length < 80)
    return false;
  if (normalizedParagraph === normalizedAbstract) return true;
  if (
    normalizedParagraph.includes(normalizedAbstract) ||
    normalizedAbstract.includes(normalizedParagraph)
  ) {
    const shorterLength = Math.min(
      normalizedParagraph.length,
      normalizedAbstract.length,
    );
    const longerLength = Math.max(
      normalizedParagraph.length,
      normalizedAbstract.length,
    );
    if (shorterLength / longerLength >= 0.85) return true;
  }

  const paragraphWords = new Set(normalizedParagraph.split(' '));
  const abstractWords = new Set(normalizedAbstract.split(' '));
  const overlap = [...paragraphWords].filter((word) =>
    abstractWords.has(word),
  ).length;
  const coverage =
    overlap / Math.max(1, Math.min(paragraphWords.size, abstractWords.size));
  const jaccard =
    overlap / Math.max(1, new Set([...paragraphWords, ...abstractWords]).size);
  return coverage >= 0.9 && jaccard >= 0.75;
}

/** Keep the publisher abstract while adding non-duplicate text extracted from the PDF. */
export function mergeAbstractWithExtractedMarkdown(
  onlineMarkdown: string,
  extractedMarkdown: string,
): string {
  const online = getFrontmatter(onlineMarkdown);
  const extracted = getFrontmatter(extractedMarkdown);
  const onlineAbstract = extractOnlineAbstract(online.body);

  let extractedBody = extracted.body.replace(/^#\s+.+\n+/, '').trim();
  const labeled = removeLabeledAbstract(extractedBody);
  extractedBody = labeled.body;

  if (!labeled.removed && onlineAbstract.trim()) {
    extractedBody = extractedBody
      .split(/\n\s*\n/)
      .filter((paragraph) => !isCloseAbstractMatch(paragraph, onlineAbstract))
      .join('\n\n')
      .trim();
  }

  const frontmatter = updateFrontmatter(online.frontmatter, {
    isAbstractOnly: 'false',
    isOfflineConverted: 'true',
    conversionSource: 'local-pdf-extraction',
  });
  const mergedBody = [online.body, extractedBody].filter(Boolean).join('\n\n');
  return `${frontmatter}\n\n${mergedBody}\n`;
}
