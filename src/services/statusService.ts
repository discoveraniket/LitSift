/**
 * Framework-free Status Bar notification service.
 * Decouples core services/agents from React UI components.
 */

export type StatusBarMessageKind = 'info' | 'loading' | 'success' | 'error';
export type StatusBarActionTarget = 'chat' | 'grid' | 'output';

export interface StatusBarMessageOptions {
  kind?: StatusBarMessageKind;
  /** Duration in ms before auto-dismiss. `0` keeps the message sticky until replaced. */
  duration?: number;
  actionTarget?: StatusBarActionTarget;
}

export interface StatusBarMessagePayload {
  message: string;
  kind: StatusBarMessageKind;
  duration: number;
  actionTarget?: StatusBarActionTarget;
}

type StatusMessageListener = (payload: StatusBarMessagePayload) => void;

const listeners = new Set<StatusMessageListener>();

export function setStatusBarMessage(
  message: string,
  durationOrOptions: number | StatusBarMessageOptions = 3000,
): void {
  const opts: StatusBarMessageOptions =
    typeof durationOrOptions === 'number'
      ? { duration: durationOrOptions, kind: 'success' }
      : durationOrOptions;

  const payload: StatusBarMessagePayload = {
    message,
    kind: opts.kind || 'success',
    duration: opts.duration ?? 3000,
    actionTarget: opts.actionTarget,
  };

  for (const listener of listeners) {
    listener(payload);
  }
}

export function subscribeStatusMessages(
  listener: StatusMessageListener,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
