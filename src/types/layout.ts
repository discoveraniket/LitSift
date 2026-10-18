export type ActivityBarItem = 
  | 'explorer' 
  | 'paper-search'
  | 'data-grid'
  | 'search' 
  | 'source-control' 
  | 'run-debug'
  | 'extensions'
  | 'settings';

export interface EditorTab {
  id: string;
  title: string;
  content?: string;
  isDirty?: boolean;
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
