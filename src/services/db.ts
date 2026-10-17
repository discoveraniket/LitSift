import Dexie, { type EntityTable } from 'dexie';

export interface WorkspaceRecord {
  id: string;                      // Unique ID, e.g. "ws-1738..."
  name: string;                    // Project display name (e.g. folder name or custom)
  folderName: string;              // Directory name on disk
  createdAt: number;
  updatedAt: number;
  handle?: FileSystemDirectoryHandle; // Persisted structured-cloneable directory handle
}

/**
 * LitSift2 Dexie.js v4 Database Container
 */
export class LitSiftDatabase extends Dexie {
  workspaces!: EntityTable<WorkspaceRecord, 'id'>;

  constructor() {
    super('LitSift2Database');
    this.version(1).stores({
      workspaces: 'id, name, folderName, createdAt, updatedAt',
    });
  }
}

export const db = new LitSiftDatabase();
