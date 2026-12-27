/**
 * Pure, deterministic, unit-testable fork utilities.
 * Zero I/O, zero React — these functions operate only on strings and arrays.
 */

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g;
const HTML_IMG_RE = /(<img\b[^>]*\bsrc=["'])([^"']+)(["'][^>]*>)/gi;
const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function isRelativeAssetTarget(rawTarget: string): boolean {
  const trimmed = rawTarget.trim();
  if (!trimmed) return false;
  if (/^(https?:\/\/|data:|blob:|#|\/\/)/i.test(trimmed)) return false;
  return true;
}

function normalizeAssetTarget(rawTarget: string): string {
  const clean = rawTarget.trim().split(/[?#]/)[0];
  return clean.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Strip a trailing `_edit_<n>` suffix if the fileBase already has one (re-forking),
 * or preserve the exact base name for the first fork.
 * e.g. "paper_edit_3" -> "paper", "paper" -> "paper"
 */
export function extractForkOriginBase(fileBase: string): string {
  const match = fileBase.match(/_edit_\d+$/i);
  return match ? fileBase.slice(0, -match[0].length) : fileBase;
}

/**
 * Parse all matching `<originBase>_edit_<n>(.ext)?` entries in `existingNames`
 * and return `max(n) + 1`. Starts at 1. Handles gaps safely:
 * `_edit_1` and `_edit_3` -> `4`.
 */
export function computeNextEditIndex(
  originBase: string,
  existingNames: Iterable<string>,
): number {
  const escaped = originBase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}_edit_(\\d+)(?:\\.[^.]+)?$`, 'i');
  let maxIndex = 0;
  for (const name of existingNames) {
    const m = name.match(regex);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (n > maxIndex) maxIndex = n;
    }
  }
  return maxIndex + 1;
}

/**
 * Build the fork naming components:
 * - fileBase: `${originBase}_edit_${index}`
 * - fileName: `${originBase}_edit_${index}.md`
 * - assetsDirName: `${originBase}_edit_${index}_assets`
 */
export function buildForkNaming(originBase: string, index: number) {
  const fileBase = `${originBase}_edit_${index}`;
  const fileName = `${fileBase}.md`;
  const assetsDirName = `${fileBase}_assets`;
  return { fileBase, fileName, assetsDirName };
}

/**
 * Extract unique Markdown image targets `![alt](target)` and HTML `<img src="...">`
 * that are local/relative — excludes http://, https://, data:, blob:, #, and //.
 * Normalizes backslashes and leading `./`.
 */
export function extractRelativeAssetLinks(markdown: string): string[] {
  const links = new Set<string>();

  for (const match of markdown.matchAll(MARKDOWN_IMAGE_RE)) {
    const rawTarget = match[2];
    if (isRelativeAssetTarget(rawTarget)) {
      const normalized = normalizeAssetTarget(rawTarget);
      if (normalized) links.add(normalized);
    }
  }

  for (const match of markdown.matchAll(HTML_IMG_RE)) {
    const rawTarget = match[2];
    if (isRelativeAssetTarget(rawTarget)) {
      const normalized = normalizeAssetTarget(rawTarget);
      if (normalized) links.add(normalized);
    }
  }

  return Array.from(links);
}

/**
 * Replace matched image targets in-place without touching non-image prose or external URLs.
 * `linkMap` maps normalized (or exact) originalSrc -> newRelativePath.
 */
export function rewriteRelativeAssetLinks(
  markdown: string,
  linkMap: Record<string, string>,
): string {
  const lookup = (rawTarget: string): string | undefined => {
    if (Object.prototype.hasOwnProperty.call(linkMap, rawTarget)) {
      return linkMap[rawTarget];
    }
    const normalized = normalizeAssetTarget(rawTarget);
    if (Object.prototype.hasOwnProperty.call(linkMap, normalized)) {
      return linkMap[normalized];
    }
    return undefined;
  };

  let result = markdown.replace(
    MARKDOWN_IMAGE_RE,
    (fullMatch, alt: string, oldTarget: string) => {
      const newTarget = lookup(oldTarget);
      return newTarget !== undefined ? `![${alt}](${newTarget})` : fullMatch;
    },
  );

  result = result.replace(
    HTML_IMG_RE,
    (fullMatch, prefix: string, oldTarget: string, suffix: string) => {
      const newTarget = lookup(oldTarget);
      return newTarget !== undefined
        ? `${prefix}${newTarget}${suffix}`
        : fullMatch;
    },
  );

  return result;
}

/**
 * Format a YAML scalar value safely, preserving JSON arrays/objects and quoting strings when needed.
 */
function formatYamlValue(key: string, value: string): string {
  const trimmed = value.trim();
  if (
    trimmed === 'true' ||
    trimmed === 'false' ||
    trimmed === 'null' ||
    /^-?\d+$/.test(trimmed) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    return `${key}: ${trimmed}`;
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return `${key}: ${trimmed}`;
  }
  if (
    key === 'title' ||
    trimmed.includes(':') ||
    trimmed.includes('#') ||
    trimmed.startsWith(' ') ||
    trimmed.endsWith(' ')
  ) {
    return `${key}: ${JSON.stringify(trimmed)}`;
  }
  return `${key}: ${trimmed}`;
}

/**
 * Transform Markdown for a standalone editable fork:
 * - Moves doi -> sourceDoi, pmid -> sourcePmid, pmcid -> sourcePmcid (removes primary IDs)
 * - Sets id to options.forkId
 * - Sets derivedFrom to options.originId || options.originBase
 * - Sets isUserEditedFork: true
 * - Appends " (Edit <n>)" to title (replacing any previous "(Edit <k>)")
 * - Preserves all other YAML frontmatter fields untouched
 * - Rewrites relative asset links if linkMap is provided
 */
export function transformMarkdownForFork(
  rawMarkdown: string,
  options: {
    forkId: string;
    editIndex: number;
    originBase: string;
    originId?: string;
    linkMap?: Record<string, string>;
  },
): string {
  const frontmatterMatch = rawMarkdown.match(FRONTMATTER_RE);
  const orderedEntries: Array<{
    key: string;
    rawLine?: string;
    value: string;
  }> = [];
  const keyIndexMap = new Map<string, number>();

  const setField = (key: string, value: string, rawLine?: string) => {
    const existingIdx = keyIndexMap.get(key);
    if (existingIdx !== undefined) {
      orderedEntries[existingIdx] = { key, value, rawLine };
    } else {
      keyIndexMap.set(key, orderedEntries.length);
      orderedEntries.push({ key, value, rawLine });
    }
  };

  const getField = (key: string): string | undefined => {
    const idx = keyIndexMap.get(key);
    return idx !== undefined ? orderedEntries[idx].value : undefined;
  };

  const deleteField = (key: string) => {
    const idx = keyIndexMap.get(key);
    if (idx !== undefined) {
      orderedEntries[idx] = { key: '', value: '' };
      keyIndexMap.delete(key);
    }
  };

  let body = rawMarkdown;

  if (frontmatterMatch) {
    const fmContent = frontmatterMatch[1];
    body = rawMarkdown.slice(frontmatterMatch[0].length);
    for (const line of fmContent.split(/\r?\n/)) {
      const colonIdx = line.indexOf(':');
      if (colonIdx <= 0) {
        if (line.trim()) {
          orderedEntries.push({ key: '', value: '', rawLine: line });
        }
        continue;
      }
      const key = line.slice(0, colonIdx).trim();
      const rawValue = line.slice(colonIdx + 1).trim();
      const unquoted =
        (rawValue.startsWith('"') && rawValue.endsWith('"')) ||
        (rawValue.startsWith("'") && rawValue.endsWith("'"))
          ? rawValue.slice(1, -1)
          : rawValue;
      setField(key, unquoted, line);
    }
  }

  // Move bibliographic identity fields to non-matching source* references
  const doi = getField('doi');
  if (doi) {
    setField('sourceDoi', doi);
    deleteField('doi');
  }
  const pmid = getField('pmid');
  if (pmid) {
    setField('sourcePmid', pmid);
    deleteField('pmid');
  }
  const pmcid = getField('pmcid');
  if (pmcid) {
    setField('sourcePmcid', pmcid);
    deleteField('pmcid');
  }

  // Assign decoupled fork identity
  setField('id', options.forkId);
  setField('derivedFrom', options.originId || options.originBase);
  setField('isUserEditedFork', 'true');

  // Keep normalized title distinct from original paper
  const title = getField('title');
  if (title) {
    const stripped = title.replace(/\s*\(Edit \d+\)$/i, '').trim();
    setField('title', `${stripped} (Edit ${options.editIndex})`);
  }

  const lines: string[] = [];
  for (const entry of orderedEntries) {
    if (!entry.key && entry.rawLine) {
      lines.push(entry.rawLine);
    } else if (entry.key) {
      lines.push(
        entry.rawLine !== undefined
          ? entry.rawLine
          : formatYamlValue(entry.key, entry.value),
      );
    }
  }

  const frontmatterBlock = `---\n${lines.join('\n')}\n---`;

  if (options.linkMap && Object.keys(options.linkMap).length > 0) {
    body = rewriteRelativeAssetLinks(body, options.linkMap);
  }

  if (frontmatterMatch) {
    return `${frontmatterBlock}\n${body}`;
  }
  return `${frontmatterBlock}\n\n${body.trimStart()}`;
}
