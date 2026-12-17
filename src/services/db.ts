import Dexie, { type EntityTable } from 'dexie';
import type {
  CachedBibliographicMetadata,
  OnlineMetadataCheckStatus,
} from './fileSystemService';

export interface WorkspaceRecord {
  id: string;                      // Unique ID, e.g. "ws-1738..."
  name: string;                    // Project display name (e.g. folder name or custom)
  folderName: string;              // Directory name on disk
  createdAt: number;
  updatedAt: number;
  handle?: FileSystemDirectoryHandle; // Persisted structured-cloneable directory handle
}

export type PaperTriageStatus = 'pending' | 'done' | 'review' | 'deleted';

export interface PaperTriageRecord {
  id?: number;
  workspaceId: string;
  fileBase: string;
  status: PaperTriageStatus;
  updatedAt: number;
}

export interface PaperOnlineMetadataRecord {
  id?: number;
  workspaceId: string;
  fileBase: string;
  doi?: string;
  pmcid?: string;
  pmid?: string;
  title?: string;
  checkedDoi?: string;
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
  onlineCheckStatus: OnlineMetadataCheckStatus;
  onlineCheckedAt: number;
  bibliographicMetadata?: CachedBibliographicMetadata;
  updatedAt: number;
}

/**
 * LitSift2 Dexie.js v4 Database Container
 */
export class LitSiftDatabase extends Dexie {
  workspaces!: EntityTable<WorkspaceRecord, 'id'>;
  paperTriage!: EntityTable<PaperTriageRecord, 'id'>;
  paperOnlineMetadata!: EntityTable<PaperOnlineMetadataRecord, 'id'>;

  constructor() {
    super('LitSift2Database');
    this.version(1).stores({
      workspaces: 'id, name, folderName, createdAt, updatedAt',
    });
    this.version(2).stores({
      workspaces: 'id, name, folderName, createdAt, updatedAt',
      paperTriage: '++id, workspaceId, fileBase, status, updatedAt, [workspaceId+fileBase]',
    });
    this.version(3).stores({
      workspaces: 'id, name, folderName, createdAt, updatedAt',
      paperTriage: '++id, workspaceId, fileBase, status, updatedAt, [workspaceId+fileBase]',
      paperOnlineMetadata: '++id, workspaceId, fileBase, doi, pmid, pmcid, [workspaceId+fileBase]',
    });
  }
}

export const db = new LitSiftDatabase();
