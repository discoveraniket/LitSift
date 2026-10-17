import Dexie from 'dexie';

/**
 * LitSift2 Dexie.js v4 Database Container
 * Clean blank slate ready for custom schema definition.
 */
export class LitSiftDatabase extends Dexie {
  constructor() {
    super('LitSift2Database');
    // Tables will be registered here when custom schema is specified
    this.version(1).stores({});
  }
}

export const db = new LitSiftDatabase();
