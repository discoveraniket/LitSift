export type WritableFileHandle = FileSystemFileHandle & {
  createWritable: () => Promise<FileSystemWritableFileStream>;
};

export type RemovableDirectoryHandle = FileSystemDirectoryHandle & {
  removeEntry: (
    name: string,
    options?: { recursive?: boolean },
  ) => Promise<void>;
};

export type OnlineMetadataCheckStatus =
  | 'unchecked'
  | 'resolved'
  | 'partial'
  | 'not_found'
  | 'no_identifier';

export interface CachedBibliographicMetadata {
  correspondingAuthor?: string;
  authorEmail?: string;
  authorInstitution?: string;
  authorOrcid?: string;
  journal?: string;
  license?: string;
  source?: 'jats' | 'europepmc' | 'llm' | 'merged';
}

export interface ManifestPaperEntry {
  id: string; // Persistent canonical ID (e.g. "p_..." or DOI hash)
  pdfPath: string; // e.g. "Attention_Is_All_You_Need.pdf"
  mdPath?: string; // e.g. "markdown/Attention_Is_All_You_Need.md"
  dataPath?: string; // e.g. ".litsift/data/{id}.json"
  llmPath?: string; // e.g. ".litsift/llm/{id}.llm.txt"
  title?: string;
  doi?: string;
  pmcid?: string;
  pmid?: string;
  authors?: string[];
  year?: number;
  isOfflineConverted?: boolean;
  conversionSource?: string;
  mineruJsonPath?: string; // e.g. ".litsift/data/{id}.mineru.json"
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
  onlineCheckStatus?: OnlineMetadataCheckStatus;
  onlineCheckedAt?: number;
  checkedDoi?: string;
  bibliographicMetadata?: CachedBibliographicMetadata;
  addedAt: number;
  updatedAt: number;
}

export type PaperTriageStatus = 'pending' | 'done' | 'review' | 'deleted';

export interface WorkspaceManifest {
  version: number;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  description?: string;
  papers?: Record<string, ManifestPaperEntry>;
  triage?: Record<string, PaperTriageStatus>;
  activeExtractionTarget?: string; // Relative path to target tabular file e.g. "phages.csv"
}

export interface DeletePaperOptions {
  /** Additional known workspace-relative paths (e.g. pdfFile.path, mdFile.path). */
  knownPaths?: string[];
  /** Prompt browser for write permission if missing (default: true for user actions). */
  requestPermission?: boolean;
}

export type WorkspaceFileChangeSource =
  | 'user'
  | 'agent'
  | 'editor'
  | 'manifest'
  | 'internal'
  | 'mineru-import';

export interface WorkspaceFileChangeDetail {
  action: 'create' | 'write' | 'delete' | 'rename';
  path: string;
  isDir?: boolean;
  source?: WorkspaceFileChangeSource;
}

export interface CreateWorkspaceFileOptions {
  defaultExtension?: '.txt' | '.md' | string;
  overwrite?: boolean;
  /** When false, throws NotFoundError instead of recreating a missing file (for auto-save). */
  createIfMissing?: boolean;
  /** Prompt browser for write permission if needed (default: false). */
  requestPermission?: boolean;
  /** Originating actor for the change event. */
  source?: WorkspaceFileChangeSource;
  /** Suppress emitting litsift-workspace-file-changed (e.g. internal .litsift writes). */
  silent?: boolean;
}
