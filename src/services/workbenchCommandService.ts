/**
 * Framework-free typed workbench command bus.
 * Decouples services, agents, and views from shell navigation and settings actions.
 */

export type WorkbenchNavigationTarget =
  | 'bottom_data_grid'
  | 'bottom_output'
  | 'full_data_grid'
  | 'search_sidebar'
  | 'papers_sidebar'
  | 'close_bottom_panel'
  | 'toggle_primary_sidebar'
  | 'chat_sidebar';

export type WorkbenchCommand =
  | { type: 'navigate'; target: WorkbenchNavigationTarget }
  | { type: 'open_settings' };

type WorkbenchCommandListener = (command: WorkbenchCommand) => void;

const listeners = new Set<WorkbenchCommandListener>();

export function dispatchWorkbenchCommand(command: WorkbenchCommand): void {
  for (const listener of listeners) {
    listener(command);
  }
}

export function navigateWorkbench(target: WorkbenchNavigationTarget): void {
  dispatchWorkbenchCommand({ type: 'navigate', target });
}

export function openWorkbenchSettings(): void {
  dispatchWorkbenchCommand({ type: 'open_settings' });
}

export function subscribeWorkbenchCommands(
  listener: WorkbenchCommandListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
