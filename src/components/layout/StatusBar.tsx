import type React from 'react';
import { useState, useEffect, useRef } from 'react';
import {
  Folder,
  Target,
  Cpu,
  Sparkles,
  CheckCircle2,
  CircleDot,
  Check,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  checkHelperStatus,
  launchHelper,
} from '../../services/pdfHelperClient';
import { readOrCreateWorkspaceManifest } from '../../services/fileSystemService';
import {
  ACTIVE_MODEL_CHANGE_EVENT,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
  getActiveModelTarget,
} from '../../services/modelConfigService';

export const STATUS_MESSAGE_EVENT = 'litsift-status-message';

export type StatusBarMessageKind = 'info' | 'loading' | 'success' | 'error';
export type StatusBarActionTarget = 'chat' | 'grid' | 'output';

export interface StatusBarMessageOptions {
  kind?: StatusBarMessageKind;
  duration?: number; // 0 = sticky until replaced
  actionTarget?: StatusBarActionTarget;
}

interface StatusBarMessageState {
  message: string;
  kind: StatusBarMessageKind;
  actionTarget?: StatusBarActionTarget;
}

export function setStatusBarMessage(
  message: string,
  durationOrOptions: number | StatusBarMessageOptions = 3000,
) {
  const opts: StatusBarMessageOptions =
    typeof durationOrOptions === 'number'
      ? { duration: durationOrOptions, kind: 'success' }
      : durationOrOptions;

  window.dispatchEvent(
    new CustomEvent(STATUS_MESSAGE_EVENT, {
      detail: {
        message,
        kind: opts.kind || 'success',
        duration: opts.duration ?? 3000,
        actionTarget: opts.actionTarget,
      },
    }),
  );
}

interface StatusBarProps {
  folderName?: string;
  workspaceDirHandle?: FileSystemDirectoryHandle;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  folderName,
  workspaceDirHandle,
}) => {
  const [isHelperOnline, setIsHelperOnline] = useState<boolean | null>(null);
  const [extractionTarget, setExtractionTarget] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string>(
    () => getActiveModelTarget().name,
  );
  const [statusState, setStatusState] = useState<StatusBarMessageState | null>(
    null,
  );
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Listen for global status bar feedback messages
  useEffect(() => {
    const handleStatusMessage = (e: Event) => {
      const customEvent = e as CustomEvent<{
        message: string;
        kind?: StatusBarMessageKind;
        duration?: number;
        actionTarget?: StatusBarActionTarget;
      }>;
      if (!customEvent.detail?.message) return;

      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
        statusTimerRef.current = null;
      }

      setStatusState({
        message: customEvent.detail.message,
        kind: customEvent.detail.kind || 'success',
        actionTarget: customEvent.detail.actionTarget,
      });

      const duration = customEvent.detail.duration ?? 3000;
      if (duration > 0) {
        statusTimerRef.current = setTimeout(() => {
          setStatusState(null);
          statusTimerRef.current = null;
        }, duration);
      }
    };

    window.addEventListener(STATUS_MESSAGE_EVENT, handleStatusMessage);
    return () => {
      window.removeEventListener(STATUS_MESSAGE_EVENT, handleStatusMessage);
      if (statusTimerRef.current) {
        clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  // Probe PyMuPDF4LLM local companion helper
  useEffect(() => {
    let isMounted = true;
    const probeHelper = async () => {
      try {
        const online = await checkHelperStatus(500);
        if (isMounted) setIsHelperOnline(online);
      } catch {
        if (isMounted) setIsHelperOnline(false);
      }
    };

    probeHelper();
    const interval = setInterval(probeHelper, 12000);
    window.addEventListener('focus', probeHelper);

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('focus', probeHelper);
    };
  }, []);

  // Sync active extraction target from workspace manifest
  useEffect(() => {
    let isMounted = true;
    const loadTarget = async () => {
      if (!workspaceDirHandle) {
        if (isMounted) setExtractionTarget(null);
        return;
      }
      try {
        const manifest =
          await readOrCreateWorkspaceManifest(workspaceDirHandle);
        if (isMounted) {
          setExtractionTarget(manifest.activeExtractionTarget || null);
        }
      } catch {
        if (isMounted) setExtractionTarget(null);
      }
    };

    loadTarget();
    window.addEventListener('litsift-workspace-file-changed', loadTarget);
    return () => {
      isMounted = false;
      window.removeEventListener('litsift-workspace-file-changed', loadTarget);
    };
  }, [workspaceDirHandle]);

  // Sync active model provider configuration
  useEffect(() => {
    const handleModelChange = () => {
      setActiveModel(getActiveModelTarget().name);
    };

    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, handleModelChange);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, handleModelChange);
    window.addEventListener(ACTIVE_MODEL_CHANGE_EVENT, handleModelChange);
    return () => {
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, handleModelChange);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, handleModelChange);
      window.removeEventListener(ACTIVE_MODEL_CHANGE_EVENT, handleModelChange);
    };
  }, []);

  return (
    <footer className="h-[22px] bg-[#181818] border-t border-[#2b2b2b] text-[#858585] flex items-center justify-between px-3 text-[11px] select-none flex-shrink-0 z-30 font-sans">
      {/* Left: LitSift Workspace & Target Telemetry */}
      <div className="flex items-center space-x-3 h-full">
        {/* Workspace Folder Name */}
        <div
          className="flex items-center space-x-1.5 text-[#cccccc] hover:text-white transition-colors cursor-pointer"
          title={
            folderName
              ? `Workspace Folder: ${folderName}`
              : 'No Workspace Folder Open'
          }
          onClick={() => {
            window.dispatchEvent(
              new CustomEvent('litsift-workbench-navigate', {
                detail: { target: 'papers_sidebar' },
              }),
            );
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.currentTarget.click();
            }
          }}
          // biome-ignore lint/a11y/useSemanticElements: compact status telemetry control is intentionally styled as a div
          role="button"
          tabIndex={0}
        >
          <Folder className="w-3 h-3 text-[#38bdf8]" />
          <span className="font-medium truncate max-w-[200px]">
            {folderName || 'No Folder Open'}
          </span>
        </div>

        {/* Active Extraction Target */}
        {extractionTarget && (
          <div
            className="flex items-center space-x-1 text-[#4ec9b0] hover:text-[#5eead4] transition-colors cursor-pointer"
            title={`Active Extraction Target: ${extractionTarget}`}
            onClick={() => {
              window.dispatchEvent(
                new CustomEvent('litsift-workbench-navigate', {
                  detail: { target: 'bottom_data_grid' },
                }),
              );
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                event.currentTarget.click();
              }
            }}
            // biome-ignore lint/a11y/useSemanticElements: compact status telemetry control is intentionally styled as a div
            role="button"
            tabIndex={0}
          >
            <Target className="w-3 h-3" />
            <span className="font-mono text-[10.5px] truncate max-w-[180px]">
              {extractionTarget}
            </span>
          </div>
        )}
      </div>

      {/* Center: Global Status / Feedback Message (flat VS Code status style) */}
      {statusState && (
        <div
          onClick={() => {
            if (!statusState.actionTarget) return;
            const targetMap: Record<StatusBarActionTarget, string> = {
              chat: 'chat_sidebar',
              grid: 'bottom_data_grid',
              output: 'bottom_output',
            };
            window.dispatchEvent(
              new CustomEvent('litsift-workbench-navigate', {
                detail: { target: targetMap[statusState.actionTarget] },
              }),
            );
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.currentTarget.click();
            }
          }}
          role={statusState.actionTarget ? 'button' : undefined}
          tabIndex={statusState.actionTarget ? 0 : undefined}
          title={
            statusState.actionTarget === 'chat'
              ? 'Click to open Agent panel'
              : statusState.actionTarget
                ? `Click to open ${statusState.actionTarget}`
                : undefined
          }
          className={`flex items-center space-x-1.5 truncate max-w-[460px] px-1.5 py-0.5 rounded transition-colors ${
            statusState.actionTarget
              ? 'cursor-pointer hover:bg-[#222222] hover:text-white'
              : ''
          } ${
            statusState.kind === 'error' ? 'text-rose-300' : 'text-[#cccccc]'
          }`}
        >
          {statusState.kind === 'loading' ? (
            <Loader2 className="w-3 h-3 text-[#858585] animate-spin flex-shrink-0" />
          ) : statusState.kind === 'error' ? (
            <AlertCircle className="w-3 h-3 text-rose-400 flex-shrink-0" />
          ) : (
            <Check className="w-3 h-3 text-[#4ec9b0] flex-shrink-0" />
          )}
          <span className="truncate text-[10.5px]">{statusState.message}</span>
        </div>
      )}

      {/* Right: Companion Helper & Active AI Model */}
      <div className="flex items-center space-x-3 h-full">
        {/* Local PDF Companion Helper Status */}
        <div
          onClick={() => {
            if (!isHelperOnline) {
              launchHelper();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.currentTarget.click();
            }
          }}
          // biome-ignore lint/a11y/useSemanticElements: compact helper status control is intentionally styled as a div
          role="button"
          tabIndex={0}
          className={`flex items-center space-x-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
            isHelperOnline
              ? 'text-emerald-400 hover:bg-[#222222]'
              : 'text-[#888888] hover:text-amber-400 hover:bg-[#222222]'
          }`}
          title={
            isHelperOnline
              ? 'PyMuPDF4LLM Companion Helper: Connected (127.0.0.1:8765)'
              : 'PyMuPDF4LLM Helper: Standby (Click to 1-Click Launch)'
          }
        >
          {isHelperOnline ? (
            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          ) : (
            <CircleDot className="w-3 h-3 text-amber-500/70" />
          )}
          <span className="text-[10.5px]">
            {isHelperOnline ? 'Helper Online' : 'Helper Standby'}
          </span>
        </div>

        {/* Active AI Model */}
        <div
          onClick={() => {
            window.dispatchEvent(new CustomEvent('litsift_open_settings'));
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              event.currentTarget.click();
            }
          }}
          // biome-ignore lint/a11y/useSemanticElements: compact model status control is intentionally styled as a div
          role="button"
          tabIndex={0}
          className="flex items-center space-x-1 text-[#858585] hover:text-[#cccccc] transition-colors cursor-pointer font-mono text-[10.5px]"
          title={`Active Model: ${activeModel} (Click to configure)`}
        >
          {activeModel.includes('gemini') ? (
            <Sparkles className="w-3 h-3 text-[#58a6ff]" />
          ) : (
            <Cpu className="w-3 h-3 text-[#e5c07b]" />
          )}
          <span className="truncate max-w-[160px]">{activeModel}</span>
        </div>
      </div>
    </footer>
  );
};

export default StatusBar;
