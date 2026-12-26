import { useEffect, useRef, useState } from 'react';
import {
  readOrCreateWorkspaceManifest,
  WORKSPACE_FILE_CHANGED_EVENT,
  type WorkspaceFileChangeDetail,
} from '../services/fileSystemService';
import {
  ACTIVE_MODEL_CHANGE_EVENT,
  MODEL_CONFIG_CHANGE_EVENT,
  SAVED_MODELS_CHANGE_EVENT,
  getActiveModelTarget,
} from '../services/modelConfigService';
import {
  subscribeStatusMessages,
  type StatusBarActionTarget,
  type StatusBarMessageKind,
} from '../services/statusService';
import {
  navigateWorkbench,
  openWorkbenchSettings,
} from '../services/workbenchCommandService';

export interface StatusBarNotificationState {
  message: string;
  kind: StatusBarMessageKind;
  actionTarget?: StatusBarActionTarget;
}

export function useStatusBarState(
  workspaceDirHandle?: FileSystemDirectoryHandle,
) {
  const [extractionTarget, setExtractionTarget] = useState<string | null>(null);
  const [activeModel, setActiveModel] = useState<string>(
    () => getActiveModelTarget().name,
  );
  const [notification, setNotification] =
    useState<StatusBarNotificationState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeStatusMessages((payload) => {
      if (!payload.message) return;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      setNotification({
        message: payload.message,
        kind: payload.kind,
        actionTarget: payload.actionTarget,
      });

      if (payload.duration > 0) {
        timerRef.current = setTimeout(() => {
          setNotification(null);
          timerRef.current = null;
        }, payload.duration);
      }
    });

    return () => {
      unsubscribe();
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    const syncModel = () => {
      setActiveModel(getActiveModelTarget().name);
    };

    syncModel();
    window.addEventListener(ACTIVE_MODEL_CHANGE_EVENT, syncModel);
    window.addEventListener(MODEL_CONFIG_CHANGE_EVENT, syncModel);
    window.addEventListener(SAVED_MODELS_CHANGE_EVENT, syncModel);
    return () => {
      window.removeEventListener(ACTIVE_MODEL_CHANGE_EVENT, syncModel);
      window.removeEventListener(MODEL_CONFIG_CHANGE_EVENT, syncModel);
      window.removeEventListener(SAVED_MODELS_CHANGE_EVENT, syncModel);
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;

    const loadTarget = async () => {
      if (!workspaceDirHandle) {
        setExtractionTarget(null);
        return;
      }
      try {
        const manifest =
          await readOrCreateWorkspaceManifest(workspaceDirHandle);
        if (!isCancelled) {
          setExtractionTarget(manifest.activeExtractionTarget || null);
        }
      } catch {
        if (!isCancelled) {
          setExtractionTarget(null);
        }
      }
    };

    void loadTarget();

    const handleFileChanged = (e: Event) => {
      const detail = (e as CustomEvent<WorkspaceFileChangeDetail>).detail;
      if (
        !detail ||
        detail.path === 'litsift.json' ||
        detail.source === 'manifest'
      ) {
        void loadTarget();
      }
    };

    window.addEventListener(WORKSPACE_FILE_CHANGED_EVENT, handleFileChanged);
    return () => {
      isCancelled = true;
      window.removeEventListener(
        WORKSPACE_FILE_CHANGED_EVENT,
        handleFileChanged,
      );
    };
  }, [workspaceDirHandle]);

  const handleNotificationClick = () => {
    if (!notification?.actionTarget) return;
    if (notification.actionTarget === 'grid') {
      navigateWorkbench('bottom_data_grid');
    } else if (notification.actionTarget === 'output') {
      navigateWorkbench('bottom_output');
    } else if (notification.actionTarget === 'chat') {
      navigateWorkbench('chat_sidebar');
    }
  };

  return {
    extractionTarget,
    activeModel,
    notification,
    openPapersSidebar: () => navigateWorkbench('papers_sidebar'),
    openFullDataGrid: () => navigateWorkbench('full_data_grid'),
    openSettings: () => openWorkbenchSettings(),
    handleNotificationClick,
  };
}
