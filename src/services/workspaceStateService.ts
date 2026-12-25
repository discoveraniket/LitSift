import type { ActiveGridState } from './gridStateService';
import { STORAGE_KEY } from './gridStateService';
import { createWorkspaceFile, resolveDirectoryPath } from './fileSystemService';
import { parseTabularText } from '../utils/csvGridParser';

export interface PortableWorkspaceState {
  version: 1;
  migratedAt: number;
  grid: ActiveGridState;
  triage: Record<string, string>;
  chatSessions: unknown[];
  activeChatSessionId: string | null;
  workbenchLayout: Record<string, unknown> | null;
  workspaceSession: Record<string, unknown> | null;
  readerFormat: string | null;
  settings: Record<string, unknown>;
}

export const WORKSPACE_STATE_RESTORED_EVENT =
  'litsift-workspace-state-restored';
export const WORKSPACE_STATE_CLEARED_EVENT = 'litsift-workspace-state-cleared';

const STATE_PATH = '.litsift/state.json';
const BACKUP_DIR = '.litsift/backups';
const MAX_BACKUPS = 5;
const CHAT_SESSIONS_KEY = 'litsift_chat_sessions_v1';
const ACTIVE_CHAT_SESSION_KEY = 'litsift_active_session_id_v1';
const WORKBENCH_LAYOUT_KEY = 'litsift_workbench_layout';
const READER_FORMAT_KEY = 'litsift_preferred_reader_format';
const ACTIVE_WORKSPACE_KEY = 'litsift_active_workspace_id';

let activeRoot: FileSystemDirectoryHandle | null = null;
let activeWorkspaceId: string | null = null;
let writeQueue = Promise.resolve();

export async function flushPortableWorkspaceWrites(): Promise<void> {
  try {
    await writeQueue;
  } catch {
    // Individual save callers already log or surface write failures.
  }
}

function enqueueWrite<T>(task: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(task, task);
  writeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readJsonFile(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<unknown | null> {
  try {
    let dir = root;
    for (const segment of path.split('/').slice(0, -1)) {
      dir = await dir.getDirectoryHandle(segment);
    }
    const leaf = path.split('/').pop();
    if (!leaf) throw new Error(`Invalid workspace state path: ${path}`);
    const file = await dir.getFileHandle(leaf);
    // Request a fresh File snapshot only after locating the handle. Retaining a
    // prior File object across writes can trigger a stale-reference read error.
    const snapshot = await file.getFile();
    return JSON.parse(await snapshot.text());
  } catch (error) {
    if (
      (error instanceof DOMException || error instanceof Error) &&
      error.name === 'NotFoundError'
    )
      return null;
    throw error;
  }
}

async function writeJsonFile(
  root: FileSystemDirectoryHandle,
  path: string,
  value: unknown,
): Promise<void> {
  await createWorkspaceFile(root, path, JSON.stringify(value, null, 2), {
    overwrite: true,
    silent: true,
    source: 'internal',
  });
}

function readLocal(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function collectBrowserState(workspaceId: string): PortableWorkspaceState {
  const mayMigrateBrowserState =
    localStorage.getItem('litsift_active_workspace_id') === workspaceId;
  const presets = readLocal('litsift_saved_model_presets_v3');
  const portablePresets = Array.isArray(presets)
    ? presets.map((preset) => {
        if (!preset || typeof preset !== 'object') return preset;
        const { apiKey: _secret, ...safePreset } = preset as Record<
          string,
          unknown
        >;
        return safePreset;
      })
    : [];
  const settings = {
    savedModelPresets: mayMigrateBrowserState ? portablePresets : [],
    activePresetId: mayMigrateBrowserState
      ? localStorage.getItem('litsift_active_preset_id_v2')
      : null,
    metaToolingEnabled: mayMigrateBrowserState
      ? localStorage.getItem('litsift_meta_tooling_enabled')
      : null,
    thinkingEffort: mayMigrateBrowserState
      ? localStorage.getItem('litsift_thinking_effort_v1')
      : null,
    dedicatedExtraction: mayMigrateBrowserState
      ? readLocal('litsift_dedicated_extraction_v2')
      : null,
    deletedModelIds: mayMigrateBrowserState
      ? readLocal('litsift_deleted_model_ids_v1')
      : null,
    modelLastUsed: mayMigrateBrowserState
      ? readLocal('litsift_model_last_used_timestamps_v1')
      : null,
    globalTypography: mayMigrateBrowserState
      ? readLocal('litsift_global_typography')
      : null,
    readerPreferences: mayMigrateBrowserState
      ? readLocal('litsift_reader_preferences')
      : null,
  };
  return {
    version: 1,
    migratedAt: Date.now(),
    grid: (mayMigrateBrowserState
      ? (readLocal(STORAGE_KEY) as ActiveGridState | null)
      : null) ?? {
      title: 'Untitled Grid.csv',
      columns: [],
      rows: [],
    },
    triage:
      (readLocal(`litsift_triage_${workspaceId}`) as Record<
        string,
        string
      > | null) ?? {},
    chatSessions:
      (mayMigrateBrowserState
        ? (readLocal('litsift_chat_sessions_v1') as unknown[] | null)
        : null) ?? [],
    activeChatSessionId: mayMigrateBrowserState
      ? localStorage.getItem('litsift_active_session_id_v1')
      : null,
    workbenchLayout: mayMigrateBrowserState
      ? (readLocal('litsift_workbench_layout') as Record<
          string,
          unknown
        > | null)
      : null,
    workspaceSession: mayMigrateBrowserState
      ? (readLocal(`litsift_session_${workspaceId}`) as Record<
          string,
          unknown
        > | null)
      : null,
    readerFormat: mayMigrateBrowserState
      ? localStorage.getItem('litsift_preferred_reader_format')
      : null,
    settings,
  };
}

export function isPortableState(
  value: unknown,
): value is PortableWorkspaceState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<PortableWorkspaceState>;
  return (
    state.version === 1 &&
    !!state.grid &&
    Array.isArray(state.grid.columns) &&
    Array.isArray(state.grid.rows) &&
    !!state.settings &&
    typeof state.settings === 'object'
  );
}

/**
 * Reads `.litsift/state.json` without creating or modifying it.
 * Returns `null` when the file does not exist; throws if present and unreadable/invalid.
 */
export async function readPortableWorkspaceState(
  root: FileSystemDirectoryHandle,
): Promise<PortableWorkspaceState | null> {
  const existing = await readJsonFile(root, STATE_PATH);
  if (existing === null) return null;
  if (!isPortableState(existing)) {
    throw new Error(
      'LitSift workspace data is invalid or uses an unsupported version. Preserve the .litsift folder and restore a valid backup before continuing.',
    );
  }
  return existing;
}

export async function initializeWorkspaceState(
  root: FileSystemDirectoryHandle,
  workspaceId: string,
  extractionTarget?: string,
): Promise<PortableWorkspaceState> {
  const existing = await readPortableWorkspaceState(root);
  if (existing !== null) {
    return existing;
  }

  const state = collectBrowserState(workspaceId);
  if (extractionTarget) {
    const csv = await readWorkspaceText(root, extractionTarget);
    if (csv !== null)
      state.grid = reconcileGridWithCsv(state.grid, csv, extractionTarget);
  }
  await writeJsonFile(root, STATE_PATH, state);
  return state;
}

async function readWorkspaceText(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<string | null> {
  try {
    const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
    const filename = parts.pop();
    if (!filename) return null;
    let dir = root;
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return await (await (await dir.getFileHandle(filename)).getFile()).text();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError')
      return null;
    throw error;
  }
}

export function reconcileGridWithCsv(
  browserGrid: ActiveGridState,
  csv: string,
  filename: string,
): ActiveGridState {
  const parsed = parseTabularText(csv, filename);
  if (parsed.columns.length === 0) return browserGrid;
  const oldColumnByName = new Map(
    browserGrid.columns.map((column) => [column.name, column]),
  );
  const signature = (
    row: Record<string, unknown>,
    columns: ActiveGridState['columns'],
    names = columns.map((column) => column.name),
  ) =>
    names
      .map((name) => {
        const column = columns.find((candidate) => candidate.name === name);
        return String(column ? (row[column.id] ?? '') : '')
          .trim()
          .toLocaleLowerCase();
      })
      .join('\u001f');
  const names = parsed.columns.map((column) => column.name);
  const previousRows = new Map(
    browserGrid.rows.map((row) => [
      signature(row, browserGrid.columns, names),
      row,
    ]),
  );
  const rows = parsed.gridRows.map((row) => {
    const previous = previousRows.get(signature(row, parsed.columns, names));
    if (!previous?._provenance) return row;
    const provenance: NonNullable<typeof previous._provenance> = {};
    for (const column of parsed.columns) {
      const oldColumn = oldColumnByName.get(column.name);
      const anchor = oldColumn && previous._provenance[oldColumn.id];
      if (anchor) provenance[column.id] = anchor;
    }
    return Object.keys(provenance).length
      ? { ...row, _provenance: provenance }
      : row;
  });
  return {
    ...browserGrid,
    title: filename,
    filePath: filename,
    columns: parsed.columns,
    rows,
  };
}

async function writeStateWithBackup(
  root: FileSystemDirectoryHandle,
  state: PortableWorkspaceState,
): Promise<void> {
  const current = await readJsonFile(root, STATE_PATH);
  if (current !== null && !isPortableState(current))
    throw new Error('Cannot save: .litsift/state.json is invalid.');
  if (current) await createBackup(root, current);
  await writeJsonFile(root, STATE_PATH, state);
}

export async function savePortableWorkspaceState(
  root: FileSystemDirectoryHandle,
  state: PortableWorkspaceState,
): Promise<void> {
  return enqueueWrite(() => writeStateWithBackup(root, state));
}

async function createBackup(
  root: FileSystemDirectoryHandle,
  value: unknown,
): Promise<void> {
  const dir = await resolveDirectoryPath(root, BACKUP_DIR, true);
  const names: string[] = [];
  const iterableDir = dir as FileSystemDirectoryHandle & {
    entries: () => AsyncIterable<
      [string, FileSystemFileHandle | FileSystemDirectoryHandle]
    >;
  };
  for await (const [name, entry] of iterableDir.entries()) {
    if (
      entry.kind === 'file' &&
      name.startsWith('state-') &&
      name.endsWith('.json')
    )
      names.push(name);
  }
  names.sort();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeJsonFile(root, `${BACKUP_DIR}/state-${stamp}.json`, value);
  const excess = names.slice(0, Math.max(0, names.length - MAX_BACKUPS + 1));
  for (const name of excess) await dir.removeEntry(name);
}

export async function savePortableGrid(
  root: FileSystemDirectoryHandle,
  grid: ActiveGridState,
): Promise<void> {
  await updatePortableState(root, (current) => ({ ...current, grid }));
}

async function updatePortableState(
  root: FileSystemDirectoryHandle,
  update: (current: PortableWorkspaceState) => PortableWorkspaceState,
): Promise<void> {
  return enqueueWrite(async () => {
    const current = await readJsonFile(root, STATE_PATH);
    if (!isPortableState(current))
      throw new Error('Workspace state is missing or invalid.');
    await writeJsonFile(root, STATE_PATH, update(current));
  });
}

export async function savePortableSection<
  K extends keyof PortableWorkspaceState,
>(section: K, value: PortableWorkspaceState[K]): Promise<void> {
  if (!activeRoot || !activeWorkspaceId) return;
  await updatePortableState(activeRoot, (current) => ({
    ...current,
    [section]: value,
  }));
}

/**
 * Removes specific keys directly from `.litsift/state.json`'s `triage` map
 * on the serialized write queue (independent of in-memory cache state).
 */
export async function prunePortableTriageKeys(
  root: FileSystemDirectoryHandle,
  keys: string[],
): Promise<boolean> {
  if (keys.length === 0) return false;
  return enqueueWrite(async () => {
    const current = await readJsonFile(root, STATE_PATH);
    if (!isPortableState(current) || !current.triage) return false;
    let dirty = false;
    const nextTriage = { ...current.triage };
    for (const key of keys) {
      if (key in nextTriage) {
        delete nextTriage[key];
        dirty = true;
      }
    }
    if (dirty) {
      await writeJsonFile(root, STATE_PATH, {
        ...current,
        triage: nextTriage,
      });
    }
    return dirty;
  });
}

export async function savePortableSetting(
  key: string,
  value: unknown,
): Promise<void> {
  if (!activeRoot || !activeWorkspaceId) return;
  await updatePortableState(activeRoot, (current) => ({
    ...current,
    settings: { ...current.settings, [key]: value },
  }));
}

export function setActivePortableWorkspace(
  root: FileSystemDirectoryHandle | null,
  workspaceId: string | null,
): void {
  activeRoot = root;
  activeWorkspaceId = workspaceId;
}

export async function restoreWorkspaceStateBackup(
  root: FileSystemDirectoryHandle,
): Promise<PortableWorkspaceState> {
  const dir = await resolveDirectoryPath(root, BACKUP_DIR);
  const backups: Array<{ name: string; state: PortableWorkspaceState }> = [];
  const iterableDir = dir as FileSystemDirectoryHandle & {
    entries: () => AsyncIterable<
      [string, FileSystemFileHandle | FileSystemDirectoryHandle]
    >;
  };
  for await (const [name, entry] of iterableDir.entries()) {
    if (
      entry.kind !== 'file' ||
      !name.startsWith('state-') ||
      !name.endsWith('.json')
    )
      continue;
    const raw = JSON.parse(await (await entry.getFile()).text());
    if (isPortableState(raw)) backups.push({ name, state: raw });
  }
  backups.sort((a, b) => b.name.localeCompare(a.name));
  const latest = backups[0]?.state;
  if (!latest) throw new Error('No valid LitSift backup was found.');
  await writeJsonFile(root, STATE_PATH, latest);
  return latest;
}

export async function reinitializeWorkspaceState(
  root: FileSystemDirectoryHandle,
  workspaceId: string,
): Promise<PortableWorkspaceState> {
  const current = await readJsonFile(root, STATE_PATH).catch(() => null);
  if (current && isPortableState(current)) await createBackup(root, current);
  const state = collectBrowserState(workspaceId);
  await writeJsonFile(root, STATE_PATH, state);
  return state;
}

/**
 * Backs up any existing valid `.litsift/state.json` and writes a clean empty
 * portable workspace state (empty chat, triage, grid, and session).
 * Used when `litsift.json` was deleted and the user chooses "Start fresh".
 */
export async function resetWorkspaceStateFresh(
  root: FileSystemDirectoryHandle,
): Promise<PortableWorkspaceState> {
  const current = await readJsonFile(root, STATE_PATH).catch(() => null);
  if (current && isPortableState(current)) await createBackup(root, current);
  const fresh: PortableWorkspaceState = {
    version: 1,
    migratedAt: Date.now(),
    grid: {
      title: 'Untitled Grid.csv',
      columns: [],
      rows: [],
    },
    triage: {},
    chatSessions: [],
    activeChatSessionId: null,
    workbenchLayout: null,
    workspaceSession: null,
    readerFormat: null,
    settings: {},
  };
  await writeJsonFile(root, STATE_PATH, fresh);
  return fresh;
}

export function applyPortableWorkspaceState(
  state: PortableWorkspaceState,
  workspaceId: string,
): void {
  if (state.grid.columns.length > 0) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.grid));
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
  window.dispatchEvent(
    new CustomEvent('litsift-grid-state-changed', { detail: state.grid }),
  );
  localStorage.setItem(
    `litsift_triage_${workspaceId}`,
    JSON.stringify(state.triage),
  );
  localStorage.setItem(CHAT_SESSIONS_KEY, JSON.stringify(state.chatSessions));
  if (state.activeChatSessionId) {
    localStorage.setItem(ACTIVE_CHAT_SESSION_KEY, state.activeChatSessionId);
  } else {
    localStorage.removeItem(ACTIVE_CHAT_SESSION_KEY);
  }
  if (state.workbenchLayout) {
    localStorage.setItem(
      WORKBENCH_LAYOUT_KEY,
      JSON.stringify(state.workbenchLayout),
    );
  } else {
    localStorage.removeItem(WORKBENCH_LAYOUT_KEY);
  }
  if (state.workspaceSession) {
    localStorage.setItem(
      `litsift_session_${workspaceId}`,
      JSON.stringify(state.workspaceSession),
    );
  } else {
    localStorage.removeItem(`litsift_session_${workspaceId}`);
  }
  if (state.readerFormat) {
    localStorage.setItem(READER_FORMAT_KEY, state.readerFormat);
  } else {
    localStorage.removeItem(READER_FORMAT_KEY);
  }
  const {
    savedModelPresets,
    activePresetId,
    metaToolingEnabled,
    thinkingEffort,
    dedicatedExtraction,
  } = state.settings;
  if (Array.isArray(savedModelPresets)) {
    const sanitized = savedModelPresets.map((preset) => {
      if (!preset || typeof preset !== 'object') return preset;
      const { apiKey: _secret, ...safePreset } = preset as Record<
        string,
        unknown
      >;
      return safePreset;
    });
    localStorage.setItem(
      'litsift_saved_model_presets_v3',
      JSON.stringify(sanitized),
    );
  }
  if (typeof activePresetId === 'string')
    localStorage.setItem('litsift_active_preset_id_v2', activePresetId);
  if (typeof metaToolingEnabled === 'string')
    localStorage.setItem('litsift_meta_tooling_enabled', metaToolingEnabled);
  if (typeof thinkingEffort === 'string')
    localStorage.setItem('litsift_thinking_effort_v1', thinkingEffort);
  if (dedicatedExtraction)
    localStorage.setItem(
      'litsift_dedicated_extraction_v2',
      JSON.stringify(dedicatedExtraction),
    );
  if (state.settings.deletedModelIds)
    localStorage.setItem(
      'litsift_deleted_model_ids_v1',
      JSON.stringify(state.settings.deletedModelIds),
    );
  if (state.settings.modelLastUsed)
    localStorage.setItem(
      'litsift_model_last_used_timestamps_v1',
      JSON.stringify(state.settings.modelLastUsed),
    );
  if (state.settings.globalTypography)
    localStorage.setItem(
      'litsift_global_typography',
      JSON.stringify(state.settings.globalTypography),
    );
  if (state.settings.readerPreferences)
    localStorage.setItem(
      'litsift_reader_preferences',
      JSON.stringify(state.settings.readerPreferences),
    );
  window.dispatchEvent(
    new CustomEvent(WORKSPACE_STATE_RESTORED_EVENT, { detail: state }),
  );
}

/**
 * Clears workspace-scoped browser state on Close Workspace while preserving
 * global credentials, model presets, and device-level preferences.
 */
export function clearActiveBrowserWorkspaceState(workspaceId?: string): void {
  const activeId = workspaceId || localStorage.getItem(ACTIVE_WORKSPACE_KEY);
  const emptyGrid: ActiveGridState = {
    title: 'Untitled Grid.csv',
    columns: [],
    rows: [],
  };
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CHAT_SESSIONS_KEY);
  localStorage.removeItem(ACTIVE_CHAT_SESSION_KEY);
  localStorage.removeItem(WORKBENCH_LAYOUT_KEY);
  localStorage.removeItem(READER_FORMAT_KEY);
  localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
  if (activeId) {
    localStorage.removeItem(`litsift_triage_${activeId}`);
    localStorage.removeItem(`litsift_session_${activeId}`);
  }
  window.dispatchEvent(
    new CustomEvent('litsift-grid-state-changed', { detail: emptyGrid }),
  );
  window.dispatchEvent(new CustomEvent(WORKSPACE_STATE_CLEARED_EVENT));
}
