import type { ResolvedDoiMetadata } from './types';
import { db, type PaperOnlineMetadataRecord } from '../db';
import {
  mutateWorkspaceManifest,
  verifyHandlePermission,
  type ManifestPaperEntry,
  type WorkspaceManifest,
} from '../fileSystemService';
import {
  getPaperFileBase,
  normalizePaperKey,
} from '../../utils/paperReaderUtils';
import { normalizeDoi } from './identifiers';
import { findManifestPaperEntry } from './manifestAdapters';

export const sessionCache = new Map<string, ResolvedDoiMetadata | null>();

export function resolveWorkspaceId(
  manifest?: WorkspaceManifest,
  explicitId?: string,
): string {
  if (explicitId) return explicitId;
  if (manifest?.id) return manifest.id;
  try {
    return localStorage.getItem('litsift_active_workspace_id') || 'default';
  } catch {
    return 'default';
  }
}

export async function getCachedOnlineMetadataFromDb(params: {
  workspaceId: string;
  fileBase?: string;
  doi?: string;
  pmcid?: string;
  pmid?: string;
}): Promise<PaperOnlineMetadataRecord | undefined> {
  try {
    const fileKey = params.fileBase ? normalizePaperKey(params.fileBase) : '';
    if (fileKey) {
      const byBase = await db.paperOnlineMetadata
        .where('[workspaceId+fileBase]')
        .equals([params.workspaceId, fileKey])
        .first();
      if (byBase) return byBase;
    }
    const normDoi = params.doi ? normalizeDoi(params.doi).toLowerCase() : '';
    if (normDoi) {
      const candidates = await db.paperOnlineMetadata
        .where('doi')
        .equals(normDoi)
        .toArray();
      const match =
        candidates.find((c) => c.workspaceId === params.workspaceId) ||
        candidates[0];
      if (match) return match;
    }
    if (params.pmcid) {
      const candidates = await db.paperOnlineMetadata
        .where('pmcid')
        .equals(params.pmcid.toUpperCase())
        .toArray();
      const match =
        candidates.find((c) => c.workspaceId === params.workspaceId) ||
        candidates[0];
      if (match) return match;
    }
    if (params.pmid) {
      const candidates = await db.paperOnlineMetadata
        .where('pmid')
        .equals(params.pmid.trim())
        .toArray();
      const match =
        candidates.find((c) => c.workspaceId === params.workspaceId) ||
        candidates[0];
      if (match) return match;
    }
  } catch {
    // IndexedDB unavailable in non-browser/SSR environments
  }
  return undefined;
}

export async function saveOnlineMetadataToDb(
  record: Omit<PaperOnlineMetadataRecord, 'id' | 'updatedAt'>,
): Promise<void> {
  try {
    const fileKey = record.fileBase ? normalizePaperKey(record.fileBase) : '';
    const normDoi = record.doi
      ? normalizeDoi(record.doi).toLowerCase()
      : undefined;
    const normCheckedDoi = record.checkedDoi
      ? normalizeDoi(record.checkedDoi).toLowerCase()
      : undefined;
    const normPmcid = record.pmcid ? record.pmcid.toUpperCase() : undefined;
    const existing = await getCachedOnlineMetadataFromDb({
      workspaceId: record.workspaceId,
      fileBase: fileKey,
      doi: normDoi,
      pmcid: normPmcid,
      pmid: record.pmid,
    });

    const payload: PaperOnlineMetadataRecord = {
      ...existing,
      ...record,
      fileBase: fileKey || existing?.fileBase || '',
      doi: normDoi || existing?.doi,
      checkedDoi: normCheckedDoi || existing?.checkedDoi,
      pmcid: normPmcid || existing?.pmcid,
      pmid: record.pmid || existing?.pmid,
      updatedAt: Date.now(),
    };

    if (existing?.id !== undefined) {
      await db.paperOnlineMetadata.update(existing.id, payload);
    } else {
      await db.paperOnlineMetadata.add(payload);
    }
  } catch {
    // Ignore Dexie persistence errors in non-browser environments
  }
}

/**
 * Deletes cached online metadata records for permanently deleted papers.
 */
export async function removePaperOnlineMetadata(
  workspaceId: string,
  fileBases: string[],
): Promise<void> {
  const uniqueKeys = Array.from(
    new Set(fileBases.map((b) => normalizePaperKey(b)).filter(Boolean)),
  );
  if (uniqueKeys.length === 0) return;

  try {
    await db.transaction('rw', db.paperOnlineMetadata, async () => {
      for (const key of uniqueKeys) {
        const rows = await db.paperOnlineMetadata
          .where('[workspaceId+fileBase]')
          .equals([workspaceId, key])
          .toArray();
        const ids = rows
          .map((r) => r.id)
          .filter((id): id is number => id !== undefined);
        if (ids.length > 0) {
          await db.paperOnlineMetadata.bulkDelete(ids);
        }
      }
    });
  } catch {
    // Ignore Dexie errors in non-browser environments
  }
}

export function mergeManifestEntryWithDbRecord(
  entry: ManifestPaperEntry | undefined,
  dbRec: PaperOnlineMetadataRecord,
  fallbackFileBase: string,
): ManifestPaperEntry {
  const now = Date.now();
  return {
    id: entry?.id || fallbackFileBase || dbRec.fileBase || `paper-${now}`,
    pdfPath: entry?.pdfPath || `${fallbackFileBase || dbRec.fileBase}.pdf`,
    mdPath: entry?.mdPath,
    dataPath: entry?.dataPath,
    llmPath: entry?.llmPath,
    mineruJsonPath: entry?.mineruJsonPath,
    isOfflineConverted: entry?.isOfflineConverted,
    conversionSource: entry?.conversionSource,
    title: entry?.title || dbRec.title || fallbackFileBase,
    doi: entry?.doi || dbRec.doi,
    pmcid: entry?.pmcid || dbRec.pmcid,
    pmid: entry?.pmid || dbRec.pmid,
    authors: entry?.authors,
    year: entry?.year,
    isOpenAccess: dbRec.isOpenAccess ?? entry?.isOpenAccess,
    hasOnlineJson: dbRec.hasOnlineJson ?? entry?.hasOnlineJson,
    onlineCheckStatus: dbRec.onlineCheckStatus,
    onlineCheckedAt: dbRec.onlineCheckedAt ?? entry?.onlineCheckedAt,
    checkedDoi: dbRec.checkedDoi ?? entry?.checkedDoi,
    bibliographicMetadata:
      dbRec.bibliographicMetadata || entry?.bibliographicMetadata,
    addedAt: entry?.addedAt || now,
    updatedAt: entry?.updatedAt || dbRec.updatedAt || now,
  };
}

/**
 * Hydrates a paper manifest entry with Dexie's persistent online check cache
 * so PMC status survives restarts even when litsift.json was not yet writable.
 */
export async function hydrateManifestEntryWithOnlineCache(options: {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  workspaceId?: string;
  entry?: ManifestPaperEntry | null;
  fileBase?: string;
  doi?: string;
}): Promise<ManifestPaperEntry | null> {
  const entry = options.entry || undefined;
  const fileBase =
    options.fileBase ||
    (entry ? getPaperFileBase(entry.pdfPath || entry.id) : '');
  const workspaceId = resolveWorkspaceId(undefined, options.workspaceId);
  const entryHasStatus = Boolean(
    entry?.onlineCheckStatus && entry.onlineCheckStatus !== 'unchecked',
  );

  // Mirror authoritative manifest entry into Dexie if present
  if (entry && entryHasStatus) {
    void saveOnlineMetadataToDb({
      workspaceId,
      fileBase,
      doi: entry.doi || options.doi,
      pmcid: entry.pmcid,
      pmid: entry.pmid,
      title: entry.title,
      checkedDoi: entry.checkedDoi,
      isOpenAccess: entry.isOpenAccess,
      hasOnlineJson: entry.hasOnlineJson,
      onlineCheckStatus: entry.onlineCheckStatus || 'unchecked',
      onlineCheckedAt: entry.onlineCheckedAt || entry.updatedAt || Date.now(),
      bibliographicMetadata: entry.bibliographicMetadata,
    });
    return entry;
  }

  const dbRec = await getCachedOnlineMetadataFromDb({
    workspaceId,
    fileBase,
    doi: options.doi || entry?.doi,
    pmcid: entry?.pmcid,
    pmid: entry?.pmid,
  });
  if (!dbRec || dbRec.onlineCheckStatus === 'unchecked') {
    return entry || null;
  }

  const hydrated = mergeManifestEntryWithDbRecord(entry, dbRec, fileBase);

  // Best-effort backfill into litsift.json if write permission is already granted
  if (options.workspaceDirHandle) {
    const canWrite = await verifyHandlePermission(
      options.workspaceDirHandle,
      true,
      false,
    ).catch(() => false);
    if (canWrite) {
      await mutateWorkspaceManifest(
        options.workspaceDirHandle,
        (latestManifest) => {
          const target = findManifestPaperEntry(latestManifest, {
            paperEntry: entry,
            doi: hydrated.doi,
            fileBase,
            title: hydrated.title,
          });
          if (
            !target ||
            (target.onlineCheckStatus &&
              target.onlineCheckStatus !== 'unchecked')
          ) {
            return { save: false, result: undefined };
          }
          target.isOpenAccess = hydrated.isOpenAccess;
          target.hasOnlineJson = hydrated.hasOnlineJson;
          target.onlineCheckStatus = hydrated.onlineCheckStatus;
          target.onlineCheckedAt = hydrated.onlineCheckedAt;
          target.checkedDoi = hydrated.checkedDoi;
          if (hydrated.doi && !target.doi) target.doi = hydrated.doi;
          if (hydrated.pmcid && !target.pmcid) target.pmcid = hydrated.pmcid;
          if (hydrated.pmid && !target.pmid) target.pmid = hydrated.pmid;
          if (hydrated.bibliographicMetadata && !target.bibliographicMetadata) {
            target.bibliographicMetadata = hydrated.bibliographicMetadata;
          }
          target.updatedAt = Date.now();
          return { save: true, result: undefined };
        },
      ).catch(() => {});
    }
  }

  return hydrated;
}
