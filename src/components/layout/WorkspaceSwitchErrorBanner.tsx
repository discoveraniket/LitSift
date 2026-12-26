import type React from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { WorkspaceSwitchError } from '../../hooks/useWorkspaceManager';

interface WorkspaceSwitchErrorBannerProps {
  error: WorkspaceSwitchError;
  onRemoveRecent?: (workspaceId: string) => void;
  onOpenFolder?: () => void;
  onDismiss?: () => void;
  className?: string;
}

export const WorkspaceSwitchErrorBanner: React.FC<
  WorkspaceSwitchErrorBannerProps
> = ({ error, onRemoveRecent, onOpenFolder, onDismiss, className = '' }) => {
  const errorWorkspaceId = error.workspaceId;
  const hasActions = Boolean(
    (errorWorkspaceId && onRemoveRecent) || onOpenFolder,
  );

  return (
    <div
      role="alert"
      className={`flex items-start gap-2 rounded-md border border-[var(--vs-fg-danger)]/50 bg-[var(--vs-fg-danger)]/10 p-2.5 text-left text-[11px] text-[var(--vs-fg-danger)] ${className}`}
    >
      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="leading-4">{error.message}</p>
        {hasActions && (
          <div className="mt-1.5 flex items-center gap-2">
            {errorWorkspaceId && onRemoveRecent && (
              <button
                type="button"
                onClick={() => onRemoveRecent(errorWorkspaceId)}
                className="rounded bg-[var(--vs-bg-danger-hover)] px-2 py-0.5 text-[11px] text-[var(--vs-fg-on-accent)] hover:opacity-90 cursor-pointer"
              >
                Remove from Recent
              </button>
            )}
            {onOpenFolder && (
              <button
                type="button"
                onClick={onOpenFolder}
                className="rounded bg-[var(--vs-bg-hover)] px-2 py-0.5 text-[11px] text-[var(--vs-fg-active)] hover:bg-[var(--vs-bg-active)] cursor-pointer"
              >
                Open Folder…
              </button>
            )}
          </div>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          title="Dismiss"
          className="text-[var(--vs-fg-danger)]/70 hover:text-[var(--vs-fg-active)] p-0.5 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
