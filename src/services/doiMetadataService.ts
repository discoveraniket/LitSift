/**
 * DOI & Bibliographic Metadata Resolver Service
 * Resolves metadata locally from .litsift/data/ + litsift.json, performs at most
 * one lifetime Europe PMC core lookup per paper/identifier, and persists both
 * hits and closed-access/not-found misses into litsift.json.
 */

export type {
  BibliographicFieldDef,
  ResolvePaperMetadataOptions,
  ResolvePaperMetadataResult,
  ResolvedDoiMetadata,
} from './doiMetadata/types';

export {
  extractDoiFromFrontMatter,
  extractPmidFromFileBase,
  normalizeDoi,
} from './doiMetadata/identifiers';

export {
  BIBLIOGRAPHIC_FIELDS,
  applyMetadataToRow,
  getUnresolvedMetadataColumns,
  resolveMetadataValueForColumn,
} from './doiMetadata/gridMetadata';

export {
  cacheLlmMetadataInManifest,
  getWorkspacePaperSuggestions,
} from './doiMetadata/manifestAdapters';

export {
  hydrateManifestEntryWithOnlineCache,
  removePaperOnlineMetadata,
} from './doiMetadata/onlineCache';

export {
  resolveDoiMetadata,
  resolvePaperMetadataWithCache,
} from './doiMetadata/resolver';
