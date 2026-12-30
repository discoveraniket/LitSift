/**
 * litsift File System Service
 * Native W3C File System Access API integration for local-first research workspace folders.
 */

export * from './workspaceAccessService';
export type {
  CachedBibliographicMetadata,
  CreateWorkspaceFileOptions,
  DeletePaperOptions,
  ManifestPaperEntry,
  OnlineMetadataCheckStatus,
  PaperTriageStatus,
  WorkspaceFileChangeDetail,
  WorkspaceFileChangeSource,
  WorkspaceManifest,
} from './fileSystemService/types';
export {
  WORKSPACE_FILE_CHANGED_EVENT,
  notifyWorkspaceFileChanged,
} from './fileSystemService/events';
export {
  ensureWritePermission,
  fileExistsOnDisk,
  readBlobFileHandle,
  readTextFileHandle,
  readWorkspaceRelativeFile,
  removeFileByRelativePath,
  renameFileHandle,
  resolveDirectoryPath,
  writeBinaryWorkspaceFile,
  writeDelimitedFileHandle,
  writeWorkspaceFileContent,
} from './fileSystemService/handleIo';
export {
  getWorkspaceExtractionTarget,
  mutateWorkspaceManifest,
  readOrCreateWorkspaceManifest,
  saveWorkspaceManifest,
  setWorkspaceExtractionTarget,
} from './fileSystemService/manifestStore';
export {
  findPaperInManifestByPdf,
  registerPaperInManifest,
  syncWorkspacePdfRegistry,
  updatePaperInManifest,
} from './fileSystemService/paperRegistry';
export {
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspaceFileOrFolder,
  renameWorkspaceFileOrFolder,
} from './fileSystemService/workspaceFs';
export {
  deletePaperWithCascade,
  renamePaperWithCascade,
} from './fileSystemService/paperLifecycle';
