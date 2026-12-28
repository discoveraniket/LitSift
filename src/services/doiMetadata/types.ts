import type {
  ManifestPaperEntry,
  WorkspaceManifest,
  OnlineMetadataCheckStatus,
} from '../fileSystemService';

export interface ResolvedDoiMetadata {
  doi: string;
  title?: string;
  authors?: string[];
  correspondingAuthor?: string;
  authorEmail?: string;
  authorInstitution?: string;
  authorOrcid?: string;
  journal?: string;
  year?: number;
  license?: string;
  pmcid?: string;
  pmid?: string;
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
}

export interface ResolvePaperMetadataOptions {
  workspaceDirHandle?: FileSystemDirectoryHandle;
  workspaceId?: string;
  manifest?: WorkspaceManifest;
  paperEntry?: ManifestPaperEntry;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  title?: string;
  fileBase?: string;
  frontMatterText?: string;
  forceRefresh?: boolean;
  persistToManifest?: boolean;
}

export interface ResolvePaperMetadataResult {
  metadata: ResolvedDoiMetadata | null;
  status: OnlineMetadataCheckStatus;
  isOpenAccess?: boolean;
  hasOnlineJson?: boolean;
  networkCalled: boolean;
  manifestUpdated: boolean;
  paperEntry?: ManifestPaperEntry;
  error?: string;
}

export interface EuropePmcAuthor {
  corresponding?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
  affiliation?: string;
  authorAffiliationDetailsList?: {
    authorAffiliation?: Array<{ affiliation?: string }>;
  };
  authorId?: { type?: string; value?: string };
}

export interface BibliographicFieldDef {
  key: string;
  name: string;
  type: 'text' | 'number';
  getValue: (meta: ResolvedDoiMetadata) => string | undefined;
}
