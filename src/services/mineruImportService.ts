/**
 * MinerU Zip & Markdown Import Service
 * Unpacks MinerU .zip archives in-browser, matches them to workspace papers,
 * normalizes Markdown + YAML frontmatter + image asset paths, and writes
 * Tier 2 (markdown/) and Tier 3 (.litsift/assets/, .litsift/data/) artifacts.
 */

import { strFromU8, unzipSync } from 'fflate';
import {
  findPaperInManifestByPdf,
  notifyWorkspaceFileChanged,
  readOrCreateWorkspaceManifest,
  removeFileByRelativePath,
  saveWorkspaceManifest,
  writeBinaryWorkspaceFile,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from './fileSystemService';
import {
  getPaperFileBase,
  normalizePaperKey,
  parsePaperMarkdown,
  type UnifiedPaperItem,
} from '../utils/paperReaderUtils';

export interface MinerUImageAsset {
  name: string;
  bytes: Uint8Array;
}

export interface StagedMinerUBundle {
  id: string;
  sourceName: string;
  workspaceRelPath?: string;
  stem: string;
  title: string;
  pmid?: string;
  doi?: string;
  rawMarkdown: string;
  structuredContentRaw?: string;
  images: MinerUImageAsset[];
  matchedFileBase?: string;
  hasExistingMd?: boolean;
}

interface StructuredContentBlock {
  type?: string;
  content?: string;
}

interface StructuredContentDoc {
  pages?: Array<{
    page_idx?: number;
    blocks?: StructuredContentBlock[];
  }>;
}

function extractDoiFromText(text: string): string | undefined {
  const match = text.match(/\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/);
  if (!match) return undefined;
  return match[1].replace(/[.,;:)\]]+$/, '');
}

function extractMetadataFromStructuredJson(rawJson: string): {
  title?: string;
  doi?: string;
} {
  try {
    const parsed = JSON.parse(rawJson) as StructuredContentDoc;
    const firstPage = parsed.pages?.[0];
    if (!firstPage?.blocks) return {};

    let title: string | undefined;
    let doi: string | undefined;

    for (const block of firstPage.blocks) {
      if (!title && block.type === 'doc_title' && block.content?.trim()) {
        title = block.content.trim().replace(/\s+/g, ' ');
      }
      if (!doi && block.content) {
        doi = extractDoiFromText(block.content);
      }
      if (title && doi) break;
    }

    return { title, doi };
  } catch {
    return {};
  }
}

function sanitizeFileBase(name: string): string {
  return name
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Unpacks MinerU .zip bundles or standalone .md files into staged bundles ready for linking.
 */
export async function inspectMinerUFiles(
  inputs: Array<{ file: File; workspaceRelPath?: string }>,
): Promise<StagedMinerUBundle[]> {
  const results: StagedMinerUBundle[] = [];

  for (const input of inputs) {
    const lowerName = input.file.name.toLowerCase();
    const stem = input.file.name.replace(/\.(zip|md)$/i, '');
    const pmid = /^\d{6,10}$/.test(stem) ? stem : undefined;

    if (lowerName.endsWith('.md')) {
      const rawMarkdown = await input.file.text();
      const parsed = parsePaperMarkdown(rawMarkdown);
      const doi = parsed.metadata.doi || extractDoiFromText(rawMarkdown);
      const title = parsed.metadata.title || stem;
      results.push({
        id: `bundle-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        sourceName: input.file.name,
        workspaceRelPath: input.workspaceRelPath,
        stem,
        title,
        pmid: parsed.metadata.pmid || pmid,
        doi,
        rawMarkdown,
        images: [],
      });
      continue;
    }

    if (!lowerName.endsWith('.zip')) continue;

    const buffer = new Uint8Array(await input.file.arrayBuffer());
    const entries = unzipSync(buffer);

    let mdEntryKey: string | undefined;
    let structuredEntryKey: string | undefined;
    const images: MinerUImageAsset[] = [];

    for (const [entryPath, bytes] of Object.entries(entries)) {
      if (entryPath.endsWith('/')) continue;
      const normPath = entryPath.replace(/\\/g, '/');
      const lowerPath = normPath.toLowerCase();

      if (
        !mdEntryKey &&
        (lowerPath === 'markdown.md' ||
          lowerPath.endsWith('/markdown.md') ||
          lowerPath.endsWith('.md'))
      ) {
        mdEntryKey = entryPath;
      } else if (
        !structuredEntryKey &&
        (lowerPath === 'structured_content.json' ||
          lowerPath.endsWith('/structured_content.json'))
      ) {
        structuredEntryKey = entryPath;
      } else if (
        /(^|\/)images\/[^/]+$/i.test(normPath) &&
        /\.(png|jpe?g|webp|gif|svg)$/i.test(lowerPath)
      ) {
        const imgName = normPath.split('/').pop();
        if (imgName) images.push({ name: imgName, bytes });
      }
    }

    if (!mdEntryKey) continue;

    const rawMarkdown = strFromU8(entries[mdEntryKey]);
    const structuredContentRaw = structuredEntryKey
      ? strFromU8(entries[structuredEntryKey])
      : undefined;

    const jsonMeta = structuredContentRaw
      ? extractMetadataFromStructuredJson(structuredContentRaw)
      : {};
    const parsedMd = parsePaperMarkdown(rawMarkdown);

    const title = jsonMeta.title || parsedMd.metadata.title || stem;
    const doi =
      jsonMeta.doi ||
      parsedMd.metadata.doi ||
      extractDoiFromText(rawMarkdown.slice(0, 3000));

    results.push({
      id: `bundle-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      sourceName: input.file.name,
      workspaceRelPath: input.workspaceRelPath,
      stem,
      title,
      pmid: parsedMd.metadata.pmid || pmid,
      doi,
      rawMarkdown,
      structuredContentRaw,
      images,
    });
  }

  return results;
}

/**
 * Matches a staged bundle against existing workspace papers by PMID, DOI, fileBase, or title.
 */
export function matchBundleToWorkspace(
  bundle: StagedMinerUBundle,
  manifest: WorkspaceManifest,
  paperItems: UnifiedPaperItem[],
): { matchedFileBase?: string; hasExistingMd: boolean } {
  const entries = Object.values(manifest.papers || {});

  // 1. Match by PMID
  if (bundle.pmid) {
    const byManifest = entries.find((e) => e.pmid === bundle.pmid);
    if (byManifest) {
      const base = getPaperFileBase(byManifest.pdfPath);
      const item = paperItems.find((p) => p.fileBase === base);
      return {
        matchedFileBase: base,
        hasExistingMd: Boolean(item?.hasMd || byManifest.mdPath),
      };
    }
    const byBase = paperItems.find((p) => p.fileBase === bundle.pmid);
    if (byBase) {
      return { matchedFileBase: byBase.fileBase, hasExistingMd: byBase.hasMd };
    }
  }

  // 2. Match by DOI
  if (bundle.doi) {
    const targetDoi = bundle.doi.toLowerCase();
    const byManifest = entries.find((e) => e.doi?.toLowerCase() === targetDoi);
    if (byManifest) {
      const base = getPaperFileBase(byManifest.pdfPath);
      const item = paperItems.find((p) => p.fileBase === base);
      return {
        matchedFileBase: base,
        hasExistingMd: Boolean(item?.hasMd || byManifest.mdPath),
      };
    }
  }

  // 3. Match by exact fileBase
  const stemLower = bundle.stem.toLowerCase();
  const exactItem = paperItems.find(
    (p) => !p.isOther && p.fileBase.toLowerCase() === stemLower,
  );
  if (exactItem) {
    return {
      matchedFileBase: exactItem.fileBase,
      hasExistingMd: exactItem.hasMd,
    };
  }

  // 4. Match by normalized title or stem
  const stemKey = normalizePaperKey(bundle.stem);
  const titleKey = normalizePaperKey(bundle.title);
  const fuzzyItem = paperItems.find((p) => {
    if (p.isOther) return false;
    const pKey = normalizePaperKey(p.fileBase);
    return (stemKey && pKey === stemKey) || (titleKey && pKey === titleKey);
  });

  if (fuzzyItem) {
    return {
      matchedFileBase: fuzzyItem.fileBase,
      hasExistingMd: fuzzyItem.hasMd,
    };
  }

  return { matchedFileBase: undefined, hasExistingMd: false };
}

/**
 * Scans workspace root and `markdown/` for unconsolidated .zip bundles.
 */
export async function scanWorkspaceMinerUZips(
  dirHandle: FileSystemDirectoryHandle,
): Promise<Array<{ file: File; workspaceRelPath: string }>> {
  const found: Array<{ file: File; workspaceRelPath: string }> = [];

  const scanDir = async (dir: FileSystemDirectoryHandle, prefix: string) => {
    const iterable = dir as unknown as {
      entries: () => AsyncIterable<
        [string, FileSystemFileHandle | FileSystemDirectoryHandle]
      >;
    };
    for await (const [name, handle] of iterable.entries()) {
      if (handle.kind === 'file' && name.toLowerCase().endsWith('.zip')) {
        const file = await (handle as FileSystemFileHandle).getFile();
        found.push({
          file,
          workspaceRelPath: prefix ? `${prefix}/${name}` : name,
        });
      }
    }
  };

  try {
    await scanDir(dirHandle, '');
  } catch {
    // Ignore root scan errors
  }

  try {
    const mdDir = await dirHandle.getDirectoryHandle('markdown');
    await scanDir(mdDir, 'markdown');
  } catch {
    // markdown/ may not exist yet
  }

  return found;
}

/**
 * Normalizes MinerU markdown: strips HTML footnote wrappers, rewrites image paths
 * to paper-scoped .litsift/assets/<paperId>/..., and ensures YAML frontmatter.
 */
function normalizeMinerUMarkdown(
  rawMarkdown: string,
  meta: { id: string; title: string; doi?: string; pmid?: string },
  assetRelDir: string,
): string {
  let body = rawMarkdown.replace(/\r\n/g, '\n');

  // Unwrap MinerU proprietary page-footnote spans while preserving semantic <small> + <br /> line breaks
  body = body.replace(
    /(?:<small>\s*)?<span[^>]*class="[^"]*docvortex-page-footnote[^"]*"[^>]*>([\s\S]*?)<\/span>(?:\s*<\/small>)?/gi,
    (_m, inner: string) => {
      const normalizedLines = inner
        .split(/<br\s*\/?>/gi)
        .map((segment) => segment.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      return normalizedLines.length > 0
        ? `<small>${normalizedLines.join('<br />')}</small>`
        : '';
    },
  );

  // Rewrite relative image links: ![](images/foo.jpg) -> ![](.litsift/assets/<paperId>/foo.jpg)
  body = body.replace(
    /!\[([^\]]*)\]\((?:[^)]*\/)?images\/([^)/]+)\)/gi,
    (_m, alt: string, imgName: string) =>
      `![${alt}](${assetRelDir}/${imgName})`,
  );

  const parsed = parsePaperMarkdown(body);
  if (rawMarkdown.trimStart().startsWith('---')) {
    return body;
  }

  const lines: string[] = [
    '---',
    `id: "${meta.id}"`,
    `title: ${JSON.stringify(meta.title)}`,
  ];
  if (meta.doi) lines.push(`doi: "${meta.doi}"`);
  if (meta.pmid) lines.push(`pmid: "${meta.pmid}"`);
  lines.push('isOfflineConverted: true');
  lines.push('isAbstractOnly: false');
  lines.push('conversionSource: "mineru"');
  lines.push('---', '');

  return `${lines.join('\n')}${parsed.bodyMarkdown || body.trim()}\n`;
}

/**
 * Persists a staged MinerU bundle into Tier 2 (markdown/) and Tier 3 (.litsift/)
 * and links it in `litsift.json`.
 */
export async function importMinerUBundle(
  workspaceDirHandle: FileSystemDirectoryHandle,
  bundle: StagedMinerUBundle,
  targetFileBase?: string,
  options: { removeSourceZip?: boolean } = {},
): Promise<{ fileBase: string; paperId: string; mdPath: string }> {
  const finalBase =
    sanitizeFileBase(targetFileBase || bundle.title || bundle.stem) ||
    bundle.stem;
  const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
  if (!manifest.papers) manifest.papers = {};

  const now = Date.now();
  let entry: ManifestPaperEntry | undefined = findPaperInManifestByPdf(
    manifest,
    `${finalBase}.pdf`,
  );

  if (!entry) {
    // Also check by matching mdPath or title
    entry = Object.values(manifest.papers).find(
      (p) =>
        getPaperFileBase(p.mdPath || p.pdfPath).toLowerCase() ===
        finalBase.toLowerCase(),
    );
  }

  if (!entry) {
    const id = `paper-${now}-${Math.random().toString(36).slice(2, 6)}`;
    entry = {
      id,
      title: bundle.title || finalBase,
      pdfPath: `${finalBase}.pdf`,
      addedAt: now,
      updatedAt: now,
    };
    manifest.papers[id] = entry;
  }

  const assetRelDir = `.litsift/assets/${entry.id}`;
  for (const img of bundle.images) {
    await writeBinaryWorkspaceFile(
      workspaceDirHandle,
      `${assetRelDir}/${img.name}`,
      img.bytes,
    );
  }

  let mineruJsonPath: string | undefined;
  if (bundle.structuredContentRaw) {
    mineruJsonPath = `.litsift/data/${entry.id}.mineru.json`;
    await writeBinaryWorkspaceFile(
      workspaceDirHandle,
      mineruJsonPath,
      bundle.structuredContentRaw,
    );
  }

  const normalizedMd = normalizeMinerUMarkdown(
    bundle.rawMarkdown,
    {
      id: entry.id,
      title:
        entry.title && entry.title !== finalBase
          ? entry.title
          : bundle.title || finalBase,
      doi: entry.doi || bundle.doi,
      pmid: entry.pmid || bundle.pmid,
    },
    assetRelDir,
  );

  const mdPath = `markdown/${finalBase}.md`;
  await writeBinaryWorkspaceFile(workspaceDirHandle, mdPath, normalizedMd);

  // Invalidate stale LLM context so it regenerates from the new MinerU source
  await removeFileByRelativePath(
    workspaceDirHandle,
    `.litsift/llm/${entry.id}.llm.txt`,
  );
  await removeFileByRelativePath(
    workspaceDirHandle,
    `.litsift/llm/${finalBase}.llm.txt`,
  );

  entry.mdPath = mdPath;
  entry.isOfflineConverted = true;
  entry.conversionSource = 'mineru';
  if (mineruJsonPath) entry.mineruJsonPath = mineruJsonPath;
  if (bundle.doi && !entry.doi) entry.doi = bundle.doi;
  if (bundle.pmid && !entry.pmid) entry.pmid = bundle.pmid;
  if (bundle.title && (!entry.title || entry.title === finalBase)) {
    entry.title = bundle.title;
  }
  entry.updatedAt = now;

  await saveWorkspaceManifest(workspaceDirHandle, manifest);

  if (options.removeSourceZip && bundle.workspaceRelPath) {
    await removeFileByRelativePath(workspaceDirHandle, bundle.workspaceRelPath);
  }

  notifyWorkspaceFileChanged({
    action: 'write',
    path: mdPath,
    isDir: false,
    source: 'mineru-import',
  });

  return { fileBase: finalBase, paperId: entry.id, mdPath };
}
