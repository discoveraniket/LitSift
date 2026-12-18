import {
  findPaperInManifestByPdf,
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  type ManifestPaperEntry,
} from './fileSystemService';
import { parsePaperMarkdown } from '../utils/paperReaderUtils';
import { parsePdfWithHelper } from './pdfHelperClient';
import { generateLocalPdfLlmContext } from './pdfLlmContextFormatter';

async function readRelativeFile(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<File | null> {
  try {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
    const name = parts.pop();
    if (!name) return null;
    let directory = root;
    for (const part of parts)
      directory = await directory.getDirectoryHandle(part);
    return await (await directory.getFileHandle(name)).getFile();
  } catch {
    return null;
  }
}

async function readPaperMarkdown(
  root: FileSystemDirectoryHandle,
  paper: ManifestPaperEntry,
  fileBase: string,
): Promise<{ text: string; path: string }> {
  const candidates = [
    paper.mdPath,
    `markdown/${fileBase}.md`,
    `papers/${fileBase}.md`,
    `${fileBase}.md`,
  ].filter((path): path is string => Boolean(path));
  for (const path of [...new Set(candidates)]) {
    const file = await readRelativeFile(root, path);
    if (file) return { text: await file.text(), path };
  }
  throw new Error(
    `Markdown for "${paper.title || fileBase}" was not found in the workspace.`,
  );
}

async function resolvePdfFile(
  root: FileSystemDirectoryHandle,
  paper: ManifestPaperEntry,
  fileBase: string,
): Promise<File> {
  const candidates = [
    paper.pdfPath,
    `${fileBase}.pdf`,
    `papers/${fileBase}.pdf`,
  ];
  for (const path of [...new Set(candidates)]) {
    const file = await readRelativeFile(root, path);
    if (file) return file;
  }
  throw new Error(
    `Local PDF for "${paper.title || fileBase}" was not found in the workspace.`,
  );
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function readRelativeText(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<string | null> {
  const file = await readRelativeFile(root, path);
  return file ? file.text() : null;
}

async function writeRelativeText(
  root: FileSystemDirectoryHandle,
  path: string,
  content: string,
): Promise<void> {
  const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
  const name = parts.pop();
  if (!name) throw new Error(`Invalid output path: ${path}`);
  let directory = root;
  for (const part of parts)
    directory = await directory.getDirectoryHandle(part, { create: true });
  const handle = await directory.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(content);
  await writable.close();
}

function resolveLlmPath(paper: ManifestPaperEntry, fileBase: string): string {
  return paper.llmPath || `.litsift/llm/${paper.id || fileBase}.llm.txt`;
}

async function persistLlmPath(
  workspaceDirHandle: FileSystemDirectoryHandle,
  manifest: Awaited<ReturnType<typeof readOrCreateWorkspaceManifest>>,
  paper: ManifestPaperEntry,
  llmPath: string,
): Promise<void> {
  const currentEntry = findPaperInManifestByPdf(manifest, paper.pdfPath);
  if (!currentEntry || currentEntry.llmPath === llmPath) return;
  currentEntry.llmPath = llmPath;
  currentEntry.updatedAt = Date.now();
  await saveWorkspaceManifest(workspaceDirHandle, manifest);
}

/** Build or refresh local-PDF semantic context when the reader or an agent requests it. */
export async function ensureLocalPdfLlmContext(
  workspaceDirHandle: FileSystemDirectoryHandle,
  fileBase: string,
  paperHint?: ManifestPaperEntry,
): Promise<string> {
  const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
  let paper =
    findPaperInManifestByPdf(manifest, `${fileBase}.pdf`) || paperHint;
  if (!paper) {
    const now = Date.now();
    const id = `paper-${now}-${Math.random().toString(36).slice(2, 6)}`;
    paper = {
      id,
      title: fileBase,
      pdfPath: `${fileBase}.pdf`,
      mdPath: `markdown/${fileBase}.md`,
      addedAt: now,
      updatedAt: now,
    };
    if (!manifest.papers) manifest.papers = {};
    manifest.papers[id] = paper;
    await saveWorkspaceManifest(workspaceDirHandle, manifest);
  }

  const llmPath = resolveLlmPath(paper, fileBase);
  const existingPaths = [
    ...new Set([
      llmPath,
      `.litsift/llm/${paper.id}.llm.txt`,
      `.litsift/llm/${fileBase}.llm.txt`,
    ]),
  ];
  let markdownSource: { text: string; path: string };
  try {
    markdownSource = await readPaperMarkdown(
      workspaceDirHandle,
      paper,
      fileBase,
    );
  } catch (markdownError) {
    for (const path of existingPaths) {
      const existing = await readRelativeText(workspaceDirHandle, path);
      if (existing?.trim()) {
        await persistLlmPath(workspaceDirHandle, manifest, paper, path);
        return existing;
      }
    }
    throw markdownError;
  }
  const parsed = parsePaperMarkdown(markdownSource.text);

  if (!parsed.metadata.isOfflineConverted) {
    for (const path of existingPaths) {
      const existing = await readRelativeText(workspaceDirHandle, path);
      if (existing?.trim()) {
        await persistLlmPath(workspaceDirHandle, manifest, paper, path);
        return existing;
      }
    }
    throw new Error(
      'No publisher LLM context exists and this Markdown was not generated from a local PDF.',
    );
  }

  let pdfFile: File | null = null;
  try {
    pdfFile = await resolvePdfFile(workspaceDirHandle, paper, fileBase);
  } catch {
    pdfFile = null;
  }

  const fingerprint = pdfFile
    ? `${await sha256(markdownSource.text)}:${pdfFile.size}:${pdfFile.lastModified}`
    : `${await sha256(markdownSource.text)}:mineru`;

  for (const path of existingPaths) {
    const existing = await readRelativeText(workspaceDirHandle, path);
    const storedFingerprint = existing?.match(
      /^<!-- litsift-context-fingerprint: ([a-f0-9:a-z]+) -->/m,
    )?.[1];
    if (existing && storedFingerprint === fingerprint) {
      if (path !== llmPath)
        await writeRelativeText(workspaceDirHandle, llmPath, existing);
      await persistLlmPath(workspaceDirHandle, manifest, paper, llmPath);
      return existing;
    }
  }

  // Prefer pre-extracted MinerU structured_content.json when available (no helper required)
  const mineruJsonPath =
    paper.mineruJsonPath || `.litsift/data/${paper.id}.mineru.json`;
  const mineruRaw = await readRelativeText(workspaceDirHandle, mineruJsonPath);
  let pagesForContext: Array<{ pageNumber: number; markdown: string }> | null =
    null;
  if (mineruRaw) {
    try {
      const parsedMineru = JSON.parse(mineruRaw) as {
        pages?: Array<{
          page_idx?: number;
          blocks?: Array<{ content?: string }>;
        }>;
      };
      if (Array.isArray(parsedMineru.pages) && parsedMineru.pages.length > 0) {
        pagesForContext = parsedMineru.pages.map((p, idx) => ({
          pageNumber: typeof p.page_idx === 'number' ? p.page_idx + 1 : idx + 1,
          markdown: (p.blocks || [])
            .map((b) => b.content || '')
            .filter(Boolean)
            .join('\n\n'),
        }));
      }
    } catch {
      pagesForContext = null;
    }
  }

  if (!pagesForContext) {
    if (!pdfFile) {
      throw new Error(
        `Local PDF for "${paper.title || fileBase}" was not found in the workspace.`,
      );
    }
    const pdfBuffer = await pdfFile.arrayBuffer();
    const parseResult = await parsePdfWithHelper(pdfBuffer);
    pagesForContext = parseResult.pages;
  }

  const context = generateLocalPdfLlmContext(
    pagesForContext,
    markdownSource.text,
    paper,
    fingerprint,
    parsed.metadata.title || paper.title || fileBase,
  );
  if (context.trim().length < 100)
    throw new Error(
      'PDF extraction did not produce enough text for an LLM context.',
    );

  await writeRelativeText(workspaceDirHandle, llmPath, context);
  await persistLlmPath(workspaceDirHandle, manifest, paper, llmPath);
  return context;
}
