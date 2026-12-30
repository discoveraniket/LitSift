import type { WorkspaceFileChangeDetail } from './types';

export const WORKSPACE_FILE_CHANGED_EVENT = 'litsift-workspace-file-changed';

export function notifyWorkspaceFileChanged(
  detail: WorkspaceFileChangeDetail,
): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(WORKSPACE_FILE_CHANGED_EVENT, { detail }),
    );
  }
}
