/**
 * Paper Reader Utilities
 * Frontmatter extraction, format detection, and helper routines.
 */

import type { WorkspaceFile } from '../types/layout';

export interface PaperMetadata {
  id?: string;
  title?: string;
  authors?: string[];
  correspondingAuthors?: string[];
  correspondingAuthorEmails?: Record<string, string>;
  journal?: string;
  year?: number;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  isOpenAccess?: boolean;
  publisherUrl?: string;
  oaUrl?: string;
  isOfflineConverted?: boolean;
  isAbstractOnly?: boolean;
  conversionSource?: string;
}

export interface ParsedMarkdownFile {
  metadata: PaperMetadata;
  bodyMarkdown: string;
}

export type ReaderViewFormat = 'reading' | 'pdf' | 'llm' | 'json' | 'source';

/**
 * Extracts YAML frontmatter and body markdown from raw markdown text.
 */
export function parsePaperMarkdown(rawContent: string): ParsedMarkdownFile {
  const metadata: PaperMetadata = {};
  if (!rawContent) {
    return { metadata, bodyMarkdown: '' };
  }

  const trimmed = rawContent.trim();
  let frontmatterText = '';
  let rawBody = trimmed;

  if (trimmed.startsWith('---')) {
    const secondMarker = trimmed.indexOf('\n---', 3);
    if (secondMarker !== -1) {
      frontmatterText = trimmed.slice(3, secondMarker).trim();
      rawBody = trimmed.slice(secondMarker + 4).trim();
    }
  }

  // Simple, resilient line-by-line YAML parser
  if (frontmatterText) {
    const lines = frontmatterText.split('\n');
    for (const line of lines) {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) continue;

      const key = line.slice(0, colonIdx).trim();
      let val = line.slice(colonIdx + 1).trim();

      // Strip wrapping quotes
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }

      if (key === 'title') metadata.title = val;
      else if (key === 'id') metadata.id = val;
      else if (key === 'journal') metadata.journal = val;
      else if (key === 'doi') metadata.doi = val;
      else if (key === 'pmid') metadata.pmid = val;
      else if (key === 'pmcid') metadata.pmcid = val;
      else if (key === 'publisherUrl') metadata.publisherUrl = val;
      else if (key === 'oaUrl') metadata.oaUrl = val;
      else if (key === 'year') {
        const parsedYear = Number.parseInt(val, 10);
        if (!Number.isNaN(parsedYear)) metadata.year = parsedYear;
      } else if (key === 'isOpenAccess') {
        metadata.isOpenAccess = val === 'true';
      } else if (key === 'isOfflineConverted') {
        metadata.isOfflineConverted = val === 'true';
      } else if (key === 'isAbstractOnly') {
        metadata.isAbstractOnly = val === 'true';
      } else if (key === 'conversionSource') {
        metadata.conversionSource = val;
      } else if (key === 'authors') {
        // Handles JSON array ["Author 1", "Author 2"] or bracket syntax
        if (val.startsWith('[') && val.endsWith(']')) {
          try {
            metadata.authors = JSON.parse(val);
          } catch {
            metadata.authors = val
              .slice(1, -1)
              .split(',')
              .map((a) => a.trim().replace(/^['"]|['"]$/g, ''));
          }
        }
      } else if (key === 'correspondingAuthors') {
        if (val.startsWith('[') && val.endsWith(']')) {
          try {
            metadata.correspondingAuthors = JSON.parse(val);
          } catch {
            metadata.correspondingAuthors = val
              .slice(1, -1)
              .split(',')
              .map((a) => a.trim().replace(/^['"]|['"]$/g, ''));
          }
        }
      } else if (key === 'correspondingAuthorEmails') {
        if (val.startsWith('{') && val.endsWith('}')) {
          try {
            metadata.correspondingAuthorEmails = JSON.parse(val);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  // If title was not in frontmatter, infer it from the leading H1 if present
  if (!metadata.title) {
    const firstH1Match = rawBody.match(/^#\s+(.+)$/m);
    if (firstH1Match) {
      metadata.title = firstH1Match[1].trim();
    }
  }

  const bodyMarkdown = rawBody.trim();

  return { metadata, bodyMarkdown };
}

/**
 * Gets base filename without extension or directory prefix.
 * e.g. "papers/Attention is all you need.md" -> "Attention is all you need"
 */
export function getPaperFileBase(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/');
  const filename = normalized.split('/').pop() || normalized;
  return filename.replace(/\.(md|pdf|json|txt)$/i, '');
}

/**
 * Normalizes a paper title or filename for resilient, format-agnostic matching:
 * - Strips extensions (.pdf, .md, .txt, .json)
 * - Normalizes Unicode dashes and hyphens to spaces
 * - Normalizes Unicode quotes
 * - Removes punctuation and collapses whitespace
 * e.g. "broad - spectrum" and "broad-spectrum" produce identical keys.
 */
export function normalizePaperKey(str: string): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/\.(pdf|md|json|txt)$/i, '')
    .replace(/[\u2010-\u2015\-_]+/g, ' ')
    .replace(/[\u2018\u2019\u201C\u201D"']/g, '')
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface AvailableFormats {
  hasMarkdown: boolean;
  hasPdf: boolean;
  hasLlm: boolean;
  hasJson: boolean;
}

async function workspacePathExists(
  root: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<boolean> {
  try {
    const parts = relativePath.replace(/\\/g, '/').split('/').filter(Boolean);
    const fileName = parts.pop();
    if (!fileName) return false;
    let directory = root;
    for (const part of parts)
      directory = await directory.getDirectoryHandle(part);
    await directory.getFileHandle(fileName);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks which paper representation files exist in the workspace directory.
 */
export async function detectAvailableFormats(
  workspaceDirHandle: FileSystemDirectoryHandle,
  fileBase: string,
): Promise<AvailableFormats> {
  let hasMarkdown = false;
  let hasPdf = false;
  let hasLlm = false;
  let hasJson = false;

  try {
    // 1. Check markdown/ directory for markdown notes
    try {
      const mdDir = await workspaceDirHandle.getDirectoryHandle('markdown');
      await mdDir.getFileHandle(`${fileBase}.md`);
      hasMarkdown = true;
    } catch {
      // not in markdown/
    }

    // 2. Fallback check papers/ directory (legacy)
    if (!hasMarkdown) {
      try {
        const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
        await papersDir.getFileHandle(`${fileBase}.md`);
        hasMarkdown = true;
      } catch {
        // not in papers/
      }
    }

    // 3. Fallback check workspace root for markdown
    if (!hasMarkdown) {
      try {
        await workspaceDirHandle.getFileHandle(`${fileBase}.md`);
        hasMarkdown = true;
      } catch {
        // not in root
      }
    }

    // 4. Check workspace root for PDF
    try {
      await workspaceDirHandle.getFileHandle(`${fileBase}.pdf`);
      hasPdf = true;
    } catch {
      // not in root
    }

    // 5. Fallback check papers/ directory for PDF
    if (!hasPdf) {
      try {
        const papersDir = await workspaceDirHandle.getDirectoryHandle('papers');
        await papersDir.getFileHandle(`${fileBase}.pdf`);
        hasPdf = true;
      } catch {
        // not in papers/
      }
    }
  } catch {
    // filesystem read error
  }

  try {
    // Check .litsift/ hidden directory
    const litsiftDir = await workspaceDirHandle.getDirectoryHandle('.litsift');
    try {
      const llmDir = await litsiftDir.getDirectoryHandle('llm');
      await llmDir.getFileHandle(`${fileBase}.llm.txt`);
      hasLlm = true;
    } catch {
      // Resolve canonical paperId-based LLM paths from the workspace manifest.
      try {
        const manifestFile = await (
          await workspaceDirHandle.getFileHandle('litsift.json')
        ).getFile();
        const manifest = JSON.parse(await manifestFile.text()) as {
          papers?: Record<
            string,
            { id?: string; pdfPath?: string; llmPath?: string }
          >;
        };
        const paperEntry = Object.values(manifest.papers || {}).find(
          (paper) =>
            paper.pdfPath &&
            getPaperFileBase(paper.pdfPath).toLocaleLowerCase() ===
              fileBase.toLocaleLowerCase(),
        );
        const candidates = [
          paperEntry?.llmPath,
          paperEntry?.id ? `.litsift/llm/${paperEntry.id}.llm.txt` : undefined,
        ].filter((path): path is string => Boolean(path));
        for (const path of candidates) {
          if (await workspacePathExists(workspaceDirHandle, path)) {
            hasLlm = true;
            break;
          }
        }
      } catch {
        // Manifest or canonical context path is unavailable.
      }
    }
    try {
      const dataDir = await litsiftDir.getDirectoryHandle('data');
      await dataDir.getFileHandle(`${fileBase}.json`);
      hasJson = true;
    } catch {
      // not found
    }
  } catch {
    // .litsift dir doesn't exist
  }

  return { hasMarkdown, hasPdf, hasLlm, hasJson };
}

/**
 * Reads a text file from a specific subfolder in the workspace.
 */
export async function readWorkspaceTextFile(
  workspaceDirHandle: FileSystemDirectoryHandle,
  subPath: string,
): Promise<string | null> {
  try {
    const parts = subPath.split('/');
    let currentDir = workspaceDirHandle;
    for (let i = 0; i < parts.length - 1; i++) {
      currentDir = await currentDir.getDirectoryHandle(parts[i]);
    }
    const fileHandle = await currentDir.getFileHandle(parts[parts.length - 1]);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch {
    return null;
  }
}

export interface UnifiedPaperItem {
  id: string; // unique identifier, e.g. "paper-Attention Is All You Need"
  fileBase: string; // sanitized paper base name
  title: string; // display title
  hasPdf: boolean;
  hasMd: boolean;
  pdfFile?: WorkspaceFile;
  mdFile?: WorkspaceFile;
  isOther?: boolean;
  rawFile?: WorkspaceFile;
}

/**
 * Groups workspace files into unified paper entities, de-duplicating matching
 * root PDFs and markdown/ notes, while keeping other non-paper files accessible.
 */
export function groupWorkspaceFilesIntoPapers(
  files: WorkspaceFile[],
): UnifiedPaperItem[] {
  const paperMap = new Map<string, UnifiedPaperItem>();
  const otherItems: UnifiedPaperItem[] = [];

  for (const file of files) {
    const isDir = Boolean(file.isDir);
    const lowerName = file.name.toLowerCase();

    // Internal directories for paper companion files are abstracted by the unified view
    if (
      isDir &&
      (lowerName === 'markdown' ||
        lowerName === 'papers' ||
        lowerName === '.litsift')
    ) {
      continue;
    }

    // Skip internal workspace manifest and system files
    if (
      lowerName === 'litsift.json' ||
      lowerName === '.ds_store' ||
      lowerName === 'thumbs.db'
    ) {
      continue;
    }

    if (isDir) {
      otherItems.push({
        id: `dir-${file.path || file.name}`,
        fileBase: file.name,
        title: file.name,
        hasPdf: false,
        hasMd: false,
        isOther: true,
        rawFile: file,
      });
      continue;
    }

    const isPdf = lowerName.endsWith('.pdf');
    const isMd = lowerName.endsWith('.md');

    if (isPdf || isMd) {
      const base = getPaperFileBase(file.path || file.name);
      let existing = paperMap.get(base);
      if (!existing) {
        existing = {
          id: `paper-${base}`,
          fileBase: base,
          title: base,
          hasPdf: false,
          hasMd: false,
        };
        paperMap.set(base, existing);
      }

      if (isPdf) {
        existing.hasPdf = true;
        existing.pdfFile = file;
      }
      if (isMd) {
        existing.hasMd = true;
        existing.mdFile = file;
      }
    } else {
      otherItems.push({
        id: `file-${file.path || file.name}`,
        fileBase: file.name,
        title: file.name,
        hasPdf: false,
        hasMd: false,
        isOther: true,
        rawFile: file,
      });
    }
  }

  const papers = Array.from(paperMap.values()).sort((a, b) =>
    a.title.localeCompare(b.title, undefined, {
      sensitivity: 'base',
      numeric: true,
    }),
  );

  return [...papers, ...otherItems];
}
