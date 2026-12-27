/**
 * Async orchestration over the File System Access API for forking
 * immutable PDF-linked companion Markdown into a standalone user-owned file.
 */

import {
  buildForkNaming,
  computeNextEditIndex,
  extractForkOriginBase,
  extractRelativeAssetLinks,
  transformMarkdownForFork,
} from '../utils/markdownForkUtils';
import {
  createWorkspaceFile,
  readOrCreateWorkspaceManifest,
  readWorkspaceRelativeFile,
  verifyHandlePermission,
  writeBinaryWorkspaceFile,
} from './fileSystemService';

export interface ForkPreparation {
  originBase: string;
  originId?: string;
  originalPdfDir: string;
  sourceMdDir: string;
  targetDir: string;
  usedRootFallback: boolean;
  fallbackReason?: string;
  suggestedFileBase: string;
  suggestedFileName: string;
  suggestedAssetsDirName: string;
  editIndex: number;
  relativeAssets: string[];
  rawMarkdown: string;
}

export interface ForkExecutionResult {
  relativePath: string;
  fileName: string;
  handle: FileSystemFileHandle;
  content: string;
  copiedAssetCount: number;
  missingAssets: string[];
  usedRootFallback: boolean;
}

const APP_MANAGED_PREFIXES = ['.litsift', 'markdown'];

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, FileSystemHandle]>;
};

function getParentDir(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  const lastSlash = normalized.lastIndexOf('/');
  return lastSlash === -1 ? '' : normalized.slice(0, lastSlash);
}

function getBaseNameWithoutExt(relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/');
  const name = normalized.split('/').pop() || normalized;
  return name.replace(/\.[^.]+$/, '');
}

function getExtension(path: string): string {
  const match = path.match(/\.[^./\\]+$/);
  return match ? match[0] : '';
}

function isHiddenOrAppManagedDir(dirPath: string): boolean {
  if (!dirPath) return false;
  const lower = dirPath.replace(/\\/g, '/').toLowerCase();
  const firstSegment = lower.split('/')[0];
  if (firstSegment.startsWith('.')) return true;
  return APP_MANAGED_PREFIXES.includes(firstSegment);
}

async function getNestedDirectoryHandle(
  root: FileSystemDirectoryHandle,
  dirPath: string,
): Promise<FileSystemDirectoryHandle | null> {
  if (!dirPath) return root;
  const parts = dirPath.replace(/\\/g, '/').split('/').filter(Boolean);
  let current = root;
  for (const part of parts) {
    try {
      current = await current.getDirectoryHandle(part, { create: false });
    } catch {
      return null;
    }
  }
  return current;
}

async function listEntryNames(
  dirHandle: FileSystemDirectoryHandle,
): Promise<string[]> {
  const names: string[] = [];
  try {
    const iterable = dirHandle as IterableDirectoryHandle;
    for await (const [name] of iterable.entries()) {
      names.push(name);
    }
  } catch {
    // Directory iteration unsupported or denied
  }
  return names;
}

async function collectExistingForkNames(
  workspaceDirHandle: FileSystemDirectoryHandle,
  targetDir: string,
): Promise<string[]> {
  const names = new Set<string>();

  const targetHandle = await getNestedDirectoryHandle(
    workspaceDirHandle,
    targetDir,
  );
  if (targetHandle) {
    for (const name of await listEntryNames(targetHandle)) {
      names.add(name);
    }
  }

  try {
    const manifest = await readOrCreateWorkspaceManifest(workspaceDirHandle);
    for (const paper of Object.values(manifest.papers || {})) {
      if (paper.id) names.add(paper.id);
      if (paper.mdPath) names.add(getBaseNameWithoutExt(paper.mdPath));
      if (paper.pdfPath) names.add(getBaseNameWithoutExt(paper.pdfPath));
    }
  } catch {
    // Manifest unreadable — continue with directory entries only
  }

  return Array.from(names);
}

/**
 * Determine the target user-area directory for a fork.
 * Prefers the original PDF's parent directory; falls back to workspace root ''
 * when the original path is hidden/app-managed, missing, or not writable.
 */
export async function resolveDirectoryForFork(
  workspaceDirHandle: FileSystemDirectoryHandle,
  pdfPath?: string,
): Promise<{
  targetDir: string;
  usedRootFallback: boolean;
  fallbackReason?: string;
}> {
  if (!pdfPath) {
    return {
      targetDir: '',
      usedRootFallback: true,
      fallbackReason: 'Original PDF path is unknown; saving to workspace root.',
    };
  }

  const pdfParentDir = getParentDir(pdfPath);
  if (!pdfParentDir) {
    return { targetDir: '', usedRootFallback: false };
  }

  if (isHiddenOrAppManagedDir(pdfParentDir)) {
    return {
      targetDir: '',
      usedRootFallback: true,
      fallbackReason: `Original folder "${pdfParentDir}" is app-managed; saving to workspace root.`,
    };
  }

  const parentHandle = await getNestedDirectoryHandle(
    workspaceDirHandle,
    pdfParentDir,
  );
  if (!parentHandle) {
    return {
      targetDir: '',
      usedRootFallback: true,
      fallbackReason: `Original folder "${pdfParentDir}" was moved or deleted; saving to workspace root.`,
    };
  }

  const writable = await verifyHandlePermission(parentHandle, true, false);
  if (!writable) {
    return {
      targetDir: '',
      usedRootFallback: true,
      fallbackReason: `Original folder "${pdfParentDir}" is not writable; saving to workspace root.`,
    };
  }

  return { targetDir: pdfParentDir, usedRootFallback: false };
}

/**
 * Inspect the workspace, resolve destination, scan for relative assets,
 * and compute the next available `_edit_<n>` name.
 */
export async function prepareMarkdownFork(params: {
  workspaceDirHandle: FileSystemDirectoryHandle;
  filePath: string;
  pdfPath?: string;
  markdownContent: string;
  originId?: string;
}): Promise<ForkPreparation> {
  const { workspaceDirHandle, filePath, pdfPath, markdownContent, originId } =
    params;

  const baseFromFile = getBaseNameWithoutExt(pdfPath || filePath);
  const originBase = extractForkOriginBase(baseFromFile);
  const originalPdfDir = pdfPath ? getParentDir(pdfPath) : '';
  const sourceMdDir = getParentDir(filePath);

  const { targetDir, usedRootFallback, fallbackReason } =
    await resolveDirectoryForFork(workspaceDirHandle, pdfPath);

  const existingNames = await collectExistingForkNames(
    workspaceDirHandle,
    targetDir,
  );
  const editIndex = computeNextEditIndex(originBase, existingNames);
  const { fileBase, fileName, assetsDirName } = buildForkNaming(
    originBase,
    editIndex,
  );
  const relativeAssets = extractRelativeAssetLinks(markdownContent);

  return {
    originBase,
    originId,
    originalPdfDir,
    sourceMdDir,
    targetDir,
    usedRootFallback,
    fallbackReason,
    suggestedFileBase: fileBase,
    suggestedFileName: fileName,
    suggestedAssetsDirName: assetsDirName,
    editIndex,
    relativeAssets,
    rawMarkdown: markdownContent,
  };
}

async function findAssetFile(
  workspaceDirHandle: FileSystemDirectoryHandle,
  assetRelPath: string,
  preparation: ForkPreparation,
): Promise<File | null> {
  const candidates = [
    assetRelPath,
    preparation.sourceMdDir
      ? `${preparation.sourceMdDir}/${assetRelPath}`
      : null,
    preparation.originalPdfDir
      ? `${preparation.originalPdfDir}/${assetRelPath}`
      : null,
    `.litsift/assets/${preparation.originBase}/${assetRelPath}`,
    `.litsift/assets/${preparation.originBase}/${assetRelPath.split('/').pop()}`,
  ].filter((c): c is string => Boolean(c));

  for (const candidate of candidates) {
    const normalized = candidate.replace(/\\/g, '/').replace(/\/+/g, '/');
    const file = await readWorkspaceRelativeFile(
      workspaceDirHandle,
      normalized,
    );
    if (file) return file;
  }
  return null;
}

/**
 * Execute the fork: optionally copy relative assets into `<origin>_edit_<n>_assets/`,
 * transform frontmatter and image links, and write the new user-owned `.md` file.
 */
export async function executeMarkdownFork(params: {
  workspaceDirHandle: FileSystemDirectoryHandle;
  preparation: ForkPreparation;
  copyAssets: boolean;
}): Promise<ForkExecutionResult> {
  const { workspaceDirHandle, preparation, copyAssets } = params;
  const { originBase, originId, targetDir, relativeAssets, rawMarkdown } =
    preparation;

  // Re-validate next available edit index right before writing to avoid races
  const existingNames = await collectExistingForkNames(
    workspaceDirHandle,
    targetDir,
  );
  const finalEditIndex = computeNextEditIndex(originBase, existingNames);
  const { fileBase, fileName, assetsDirName } = buildForkNaming(
    originBase,
    finalEditIndex,
  );

  const targetRelPath = targetDir ? `${targetDir}/${fileName}` : fileName;
  const linkMap: Record<string, string> = {};
  let copiedAssetCount = 0;
  const missingAssets: string[] = [];

  if (copyAssets && relativeAssets.length > 0) {
    const usedNames = new Set<string>();
    const assetsDirRelPath = targetDir
      ? `${targetDir}/${assetsDirName}`
      : assetsDirName;

    for (const assetRelPath of relativeAssets) {
      const file = await findAssetFile(
        workspaceDirHandle,
        assetRelPath,
        preparation,
      );
      if (!file) {
        missingAssets.push(assetRelPath);
        continue;
      }

      const rawBase = assetRelPath.split('/').pop() || 'asset';
      const ext = getExtension(rawBase);
      const stem = ext ? rawBase.slice(0, -ext.length) : rawBase;
      let uniqueName = rawBase;
      let suffix = 2;
      while (usedNames.has(uniqueName.toLowerCase())) {
        uniqueName = `${stem}_${suffix}${ext}`;
        suffix++;
      }
      usedNames.add(uniqueName.toLowerCase());

      try {
        await writeBinaryWorkspaceFile(
          workspaceDirHandle,
          `${assetsDirRelPath}/${uniqueName}`,
          file,
        );
        linkMap[assetRelPath] = `./${assetsDirName}/${uniqueName}`;
        copiedAssetCount++;
      } catch {
        missingAssets.push(assetRelPath);
      }
    }
  }

  const transformedMd = transformMarkdownForFork(rawMarkdown, {
    forkId: fileBase,
    editIndex: finalEditIndex,
    originBase,
    originId,
    linkMap,
  });

  const created = await createWorkspaceFile(
    workspaceDirHandle,
    targetRelPath,
    transformedMd,
    {
      createIfMissing: true,
      source: 'user',
    },
  );

  return {
    relativePath: created.relativePath,
    fileName: created.name,
    handle: created.handle,
    content: transformedMd,
    copiedAssetCount,
    missingAssets,
    usedRootFallback: preparation.usedRootFallback,
  };
}
