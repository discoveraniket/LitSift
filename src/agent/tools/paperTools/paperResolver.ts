import type { ToolExecutionContext } from '../registry';
import {
  readOrCreateWorkspaceManifest,
  readTextFileHandle,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from '../../../services/fileSystemService';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../../utils/paperReaderUtils';

/**
 * Helper to resolve a paper from an explicit identifier or fallback to the active editor tab.
 */
export async function resolvePaper(
  handle: FileSystemDirectoryHandle,
  rawPaperId: unknown,
  context?: ToolExecutionContext,
): Promise<{
  success: boolean;
  paper?: ManifestPaperEntry;
  fileBase?: string;
  error?: string;
}> {
  let manifest: WorkspaceManifest;
  try {
    manifest = await readOrCreateWorkspaceManifest(handle);
  } catch (err: unknown) {
    return {
      success: false,
      error: `Could not read workspace manifest: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const papers = Object.values(manifest.papers || {});
  const query = typeof rawPaperId === 'string' ? rawPaperId.trim() : '';

  // 1. Explicit paperId query provided
  if (query) {
    const queryLower = query.toLowerCase();
    const queryBase = getPaperFileBase(query).toLowerCase();
    const queryKey = normalizePaperKey(query);

    const matched = papers.find((p) => {
      if (p.id && p.id.toLowerCase() === queryLower) return true;
      if (p.doi && p.doi.toLowerCase() === queryLower) return true;
      if (p.pdfPath && p.pdfPath.toLowerCase() === queryLower) return true;
      if (p.pdfPath && getPaperFileBase(p.pdfPath).toLowerCase() === queryBase)
        return true;
      if (p.mdPath && getPaperFileBase(p.mdPath).toLowerCase() === queryBase)
        return true;
      if (p.title && normalizePaperKey(p.title) === queryKey) return true;
      if (
        p.pdfPath &&
        normalizePaperKey(getPaperFileBase(p.pdfPath)) === queryKey
      )
        return true;
      if (p.title && normalizePaperKey(p.title).includes(queryKey)) return true;
      return false;
    });

    if (matched) {
      const fileBase = matched.pdfPath
        ? getPaperFileBase(matched.pdfPath)
        : matched.id;
      return { success: true, paper: matched, fileBase };
    }

    const candidates = papers
      .map((p) => `${p.id} ("${p.title || p.pdfPath}")`)
      .filter(Boolean)
      .slice(0, 6);

    return {
      success: false,
      error: `Paper "${query}" was not found in the workspace library.${
        candidates.length > 0
          ? ` Available paper IDs: [${candidates.join(', ')}].`
          : ' The library has no registered papers yet.'
      }`,
    };
  }

  // 2. Active Tab Fallback: Check if researcher currently has a paper tab active in editor
  const activeCtx = context?.activePaperContext;
  if (activeCtx && (activeCtx.fileBase || activeCtx.doi || activeCtx.title)) {
    const activeBase = (activeCtx.fileBase || '').toLowerCase();
    const activeDoi = (activeCtx.doi || '').toLowerCase();
    const activeTitle = (activeCtx.title || '').toLowerCase();

    const matched = papers.find((p) => {
      if (activeDoi && p.doi && p.doi.toLowerCase() === activeDoi) return true;
      if (
        activeBase &&
        p.pdfPath &&
        getPaperFileBase(p.pdfPath).toLowerCase() === activeBase
      )
        return true;
      if (
        activeBase &&
        p.mdPath &&
        getPaperFileBase(p.mdPath).toLowerCase() === activeBase
      )
        return true;
      if (activeTitle && p.title && p.title.toLowerCase() === activeTitle)
        return true;
      return false;
    });

    if (matched) {
      const fileBase = matched.pdfPath
        ? getPaperFileBase(matched.pdfPath)
        : matched.id;
      return { success: true, paper: matched, fileBase };
    }

    // If paper tab is open but not yet in manifest, synthesize entry from active context
    if (activeCtx.fileBase) {
      const syntheticEntry: ManifestPaperEntry = {
        id: activeCtx.fileBase,
        title: activeCtx.title || activeCtx.fileBase,
        doi: activeCtx.doi,
        pdfPath: `${activeCtx.fileBase}.pdf`,
        mdPath: `markdown/${activeCtx.fileBase}.md`,
        addedAt: Date.now(),
        updatedAt: Date.now(),
      };
      return {
        success: true,
        paper: syntheticEntry,
        fileBase: activeCtx.fileBase,
      };
    }
  }

  // 3. No query provided and no paper open in editor
  const candidates = papers
    .map((p) => p.title || p.pdfPath || p.id)
    .filter(Boolean)
    .slice(0, 6);

  return {
    success: false,
    error: `No "paperId" was specified, and no paper is currently open in the active editor tab. Please specify a paperId or open a paper in the editor.${
      candidates.length > 0
        ? ` Available papers: [${candidates.map((c) => `"${c}"`).join(', ')}].`
        : ''
    }`,
  };
}

/**
 * Reads the paper markdown file text using directory handles.
 */
export async function loadPaperMarkdownText(
  handle: FileSystemDirectoryHandle,
  paper: ManifestPaperEntry,
  fileBase?: string,
): Promise<{ text: string; sourcePath: string }> {
  const base =
    fileBase || (paper.pdfPath ? getPaperFileBase(paper.pdfPath) : paper.id);

  // Strategy 1: Check markdown/ subfolder
  try {
    const mdDir = await handle.getDirectoryHandle('markdown');
    const targetFile = paper.mdPath
      ? paper.mdPath.replace(/^markdown[/\\]/, '')
      : `${base}.md`;
    const fileHandle = await mdDir.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: `markdown/${targetFile}` };
  } catch {}

  // Strategy 2: Check legacy papers/ subfolder
  try {
    const papersDir = await handle.getDirectoryHandle('papers');
    const targetFile = `${base}.md`;
    const fileHandle = await papersDir.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: `papers/${targetFile}` };
  } catch {}

  // Strategy 3: Check root folder
  try {
    const targetFile = `${base}.md`;
    const fileHandle = await handle.getFileHandle(targetFile);
    const text = await readTextFileHandle(fileHandle);
    return { text, sourcePath: targetFile };
  } catch {}

  throw new Error(
    `Paper "${paper.title || base}" (${paper.id}) only exists as a raw PDF and has no companion Markdown notes file. ` +
      `For structured tabular data extraction directly from raw PDFs, invoke "extract_structured_rows({ paperId: "${paper.id}" })".`,
  );
}
