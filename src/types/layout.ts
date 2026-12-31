export type ActivityBarItem =
  | 'explorer'
  | 'paper-search'
  | 'data-grid'
  | 'pdf-sync'
  | 'settings';

/** Canonical mutually exclusive maximized pane state from `@discoveraniket/workbench-ui`. */
export type { WorkbenchMaximizedPane as MaximizedPane } from '@discoveraniket/workbench-ui';

export interface ActivePaperContext {
  doi?: string;
  title?: string;
  fileBase: string;
}

export interface EditorTab {
  id: string;
  title: string;
  content?: string;
  isDirty?: boolean;
  /** Ephemeral in-memory flag (never persisted): true when the backing file is gone from disk. */
  isDeletedOnDisk?: boolean;
  path?: string;
  handle?: FileSystemFileHandle;
}

export interface WorkspaceFile {
  name: string;
  isDir?: boolean;
  path?: string;
  size?: number;
  extension?: string;
  handle?: FileSystemFileHandle | FileSystemDirectoryHandle;
}

export interface WorkspaceFolder {
  id?: string;
  name: string;
  path: string;
  handle?: FileSystemDirectoryHandle;
  files: WorkspaceFile[];
}
