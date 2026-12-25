import { gridHistoryManager, type SaveGridOptions } from './gridHistoryManager';
import type { ProvenanceAnchor } from './provenanceService';
import { savePortableGrid } from './workspaceStateService';

export type ExtractionGranularityMode = 'per_combination' | 'one_per_primary';

export interface GridColumn {
  id: string;
  name: string;
  type: 'text' | 'number' | 'select' | 'doi' | 'date';
  isMetadata?: boolean;
  isEssential?: boolean;
}

export type GridCellValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | unknown[]
  | Record<string, unknown>;

export interface GridRow {
  id: string;
  _provenance?: Record<string, ProvenanceAnchor>;
  [columnId: string]: GridCellValue;
}

export interface ActiveGridState {
  title: string;
  filePath?: string;
  columns: GridColumn[];
  rows: GridRow[];
  columnVisibility?: Record<string, boolean>;
  /** User-configured ordered column IDs forming the schema rowKey; unset triggers auto-inference. */
  rowKeyColumnIds?: string[];
  /** Controls whether multi-entity observations split per rowKey combo or consolidate per primary entity. */
  rowGranularity?: ExtractionGranularityMode;
}

export const STORAGE_KEY = 'litsift_active_grid';
export const EVENT_NAME = 'litsift-grid-state-changed';
let portableWorkspace: FileSystemDirectoryHandle | null = null;
let portableWorkspaceId: string | null = null;

export function setPortableGridWorkspace(
  handle: FileSystemDirectoryHandle | null,
  workspaceId: string | null,
): void {
  portableWorkspace = handle;
  portableWorkspaceId = workspaceId;
}

export function resetGridHistoryForWorkspace(): void {
  gridHistoryManager.clearHistory();
}

export function loadActiveGridState(): ActiveGridState {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        title: parsed.title || 'Untitled Grid.csv',
        filePath: parsed.filePath || undefined,
        columns: Array.isArray(parsed.columns) ? parsed.columns : [],
        rows: Array.isArray(parsed.rows) ? parsed.rows : [],
        columnVisibility: parsed.columnVisibility || undefined,
        rowKeyColumnIds: Array.isArray(parsed.rowKeyColumnIds)
          ? parsed.rowKeyColumnIds
          : undefined,
        rowGranularity:
          parsed.rowGranularity === 'one_per_primary' ||
          parsed.rowGranularity === 'per_combination'
            ? parsed.rowGranularity
            : undefined,
      };
    }
  } catch (err) {
    console.warn('Failed to load active grid state:', err);
  }
  return {
    title: 'Untitled Grid.csv',
    columns: [],
    rows: [],
  };
}

export function saveActiveGridState(
  state: ActiveGridState,
  options?: SaveGridOptions,
): void {
  try {
    if (state.columns.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    if (portableWorkspace && portableWorkspaceId) {
      void savePortableGrid(portableWorkspace, state).catch((err: unknown) =>
        console.warn('Failed to persist workspace grid:', err),
      );
    }
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: state }));

    if (!options?.skipHistory) {
      gridHistoryManager.pushTransaction(
        state,
        options?.description || 'Edit table',
        options?.source || 'user',
        options?.affected,
      );
    }
  } catch (err) {
    console.warn('Failed to save active grid state:', err);
  }
}

export function subscribeToGridState(
  callback: (state: ActiveGridState) => void,
): () => void {
  const handler = (event: Event) => {
    const customEvent = event as CustomEvent<ActiveGridState>;
    if (customEvent.detail) {
      callback(customEvent.detail);
    } else {
      callback(loadActiveGridState());
    }
  };

  const storageHandler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) {
      callback(loadActiveGridState());
    }
  };

  window.addEventListener(EVENT_NAME, handler);
  window.addEventListener('storage', storageHandler);

  return () => {
    window.removeEventListener(EVENT_NAME, handler);
    window.removeEventListener('storage', storageHandler);
  };
}
