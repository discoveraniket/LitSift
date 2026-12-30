import type { WorkspaceFile } from '../../types/layout';
import { getPaperFileBase } from '../../utils/paperReaderUtils';
import { agentLogger } from '../../agent/telemetry/logger';
import type { ManifestPaperEntry, WorkspaceManifest } from './types';
import {
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
} from './manifestStore';

let pdfRegistrySyncInFlight: Promise<{
  addedCount: number;
  manifest: WorkspaceManifest;
}> | null = null;

/**
 * Locate a registered paper entry in manifest by its PDF filename or path.
 */
export function findPaperInManifestByPdf(
  manifest: WorkspaceManifest,
  pdfPathOrName: string,
): ManifestPaperEntry | undefined {
  if (!manifest.papers) return undefined;
  const target = pdfPathOrName.split(/[/\\]/).pop()?.toLowerCase();
  if (!target) return undefined;

  for (const entry of Object.values(manifest.papers)) {
    const entryPdf = entry.pdfPath.split(/[/\\]/).pop()?.toLowerCase();
    if (entryPdf === target) {
      return entry;
    }
  }
  return undefined;
}

/**
 * Register or update a paper entry in the workspace manifest.
 */
export function registerPaperInManifest(
  dirHandle: FileSystemDirectoryHandle,
  entry: Omit<ManifestPaperEntry, 'addedAt' | 'updatedAt'> & {
    addedAt?: number;
  },
): Promise<ManifestPaperEntry> {
  return mutateWorkspaceManifest(dirHandle, (manifest) => {
    if (!manifest.papers) {
      manifest.papers = {};
    }
    const now = Date.now();
    const existing = manifest.papers[entry.id];
    const fullEntry: ManifestPaperEntry = {
      ...entry,
      addedAt: existing?.addedAt || entry.addedAt || now,
      updatedAt: now,
    };
    manifest.papers[entry.id] = fullEntry;
    return { save: true, result: fullEntry };
  });
}

/**
 * Update a paper entry's dynamic paths (e.g. after rename).
 */
export function updatePaperInManifest(
  dirHandle: FileSystemDirectoryHandle,
  paperId: string,
  updates: Partial<ManifestPaperEntry>,
): Promise<ManifestPaperEntry | undefined> {
  return mutateWorkspaceManifest(dirHandle, (manifest) => {
    if (!manifest.papers || !manifest.papers[paperId]) {
      return { save: false, result: undefined };
    }
    const updatedEntry: ManifestPaperEntry = {
      ...manifest.papers[paperId],
      ...updates,
      updatedAt: Date.now(),
    };
    manifest.papers[paperId] = updatedEntry;
    return { save: true, result: updatedEntry };
  });
}

/**
 * Scans workspace files and auto-registers any unindexed root or papers/ PDFs into litsift.json.
 */
export async function syncWorkspacePdfRegistry(
  dirHandle: FileSystemDirectoryHandle,
  files: WorkspaceFile[],
): Promise<{ addedCount: number; manifest: WorkspaceManifest }> {
  if (pdfRegistrySyncInFlight) {
    return pdfRegistrySyncInFlight;
  }

  const run = (async () => {
    const manifest = await readOrCreateWorkspaceManifest(dirHandle);
    if (!manifest.papers) {
      manifest.papers = {};
    }

    let addedCount = 0;
    const now = Date.now();

    for (const file of files) {
      if (file.isDir) continue;
      const lowerName = file.name.toLowerCase();
      if (!lowerName.endsWith('.pdf')) continue;

      // Check if already registered in manifest
      const existing = findPaperInManifestByPdf(
        manifest,
        file.path || file.name,
      );
      if (!existing) {
        const fileBase = getPaperFileBase(file.path || file.name);
        const paperId = `paper-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;

        // Check if companion markdown file exists in files list
        const companionMd = files.find(
          (f) =>
            !f.isDir &&
            f.name.toLowerCase().endsWith('.md') &&
            getPaperFileBase(f.path || f.name) === fileBase,
        );

        manifest.papers[paperId] = {
          id: paperId,
          title: fileBase,
          pdfPath: file.path || file.name,
          mdPath: companionMd
            ? companionMd.path || companionMd.name
            : undefined,
          addedAt: now,
          updatedAt: now,
        };
        addedCount++;
      }
    }

    if (addedCount > 0) {
      await saveWorkspaceManifest(dirHandle, manifest);
      agentLogger.info(
        'Workspace',
        `Auto-registered ${addedCount} unindexed PDF(s) into workspace manifest`,
      );
    }

    return { addedCount, manifest };
  })();

  pdfRegistrySyncInFlight = run;
  try {
    return await run;
  } finally {
    if (pdfRegistrySyncInFlight === run) {
      pdfRegistrySyncInFlight = null;
    }
  }
}
