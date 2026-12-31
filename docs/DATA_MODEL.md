# Data Model

Code-accurate map of LitSift's persistent storage layers, runtime contracts, invariants, and migration rules.

- For layer boundaries and data flow, see [`ARCHITECTURE.md`](./ARCHITECTURE.md).
- For agent loop and extraction runtime types (`src/types/agent.ts`), see [`AGENT_SYSTEM.md`](./AGENT_SYSTEM.md).

## Persistence Map

| Layer | Location / Store | Contents | Scope & Sensitivity |
| --- | --- | --- | --- |
| Workspace manifest | `litsift.json` (workspace root) | `WorkspaceManifest` (`version: 1`, `id`, `name`, `papers`, `triage`, `activeExtractionTarget`) | Travels with folder; serialized via `withManifestLock()` in `fileSystemService.ts` |
| Portable state | `.litsift/state.json` | `PortableWorkspaceState` (`version: 1`, grid, triage, chat, layout, session, reader format, non-secret settings) | Travels with folder; serialized via `writeQueue`; `apiKey` stripped from presets |
| Recovery backups | `.litsift/backups/state-<ISO>.json` | Prior valid `.litsift/state.json` snapshots (max `5`) | Created by `savePortableWorkspaceState()`, `reinitializeWorkspaceState()`, and `resetWorkspaceStateFresh()` |
| Extracted assets | `.litsift/data/`, `.litsift/llm/`, `.litsift/assets/` | Optional structured JSON, `.llm.txt` context, and companion assets | Referenced by `ManifestPaperEntry` paths and `documentIngestionAdapter.ts` |
| IndexedDB (Dexie v4) | `litsiftDatabase` (`src/services/db.ts`, schema v3) | `workspaces` (incl. `FileSystemDirectoryHandle`), `paperTriage`, `paperOnlineMetadata` | Browser-local index; handles are structured-cloneable |
| `localStorage` | Browser origin (`litsift_*` keys) | Active workspace mirror (cleared on Close Workspace) + device-local credentials, presets, theme | **Secrets live here only** — never persisted into `.litsift/state.json` |

### Key `localStorage` Keys

- **Workspace-scoped** (cleared by `clearActiveBrowserWorkspaceState()`): `litsift_active_grid`, `litsift_triage_<workspaceId>`, `litsift_session_<workspaceId>`, `litsift_chat_sessions_v1`, `litsift_active_session_id_v1`, `litsift_workbench_layout`, `litsift_preferred_reader_format`, `litsift_active_workspace_id`.
- **Browser-local / preserved on close:** `litsift_gemini_api_key`, `litsift_openrouter_api_key`, `litsift_nvidia_api_key`, `litsift_custom_api_key`, `litsift_saved_model_presets_v3`, `litsift_active_preset_id_v2`, `litsift_meta_tooling_enabled`, `litsift_thinking_effort_v1`, `litsift_dedicated_extraction_v2`, `litsift_deleted_model_ids_v1`, `litsift_model_last_used_timestamps_v1`, `litsift_app_theme`.

## Portable Workspace State (`.litsift/state.json`)

Defined in `src/services/workspaceStateService.ts` (`PortableWorkspaceState`, validated by `isPortableState()`):

| Field | Type | Notes |
| --- | --- | --- |
| `version` | `1` | Checked strictly (`state.version === 1`). Unsupported/invalid JSON throws instead of overwriting. |
| `migratedAt` | `number` | Epoch ms written on initialization/reinitialization/reset. |
| `grid` | `ActiveGridState` | Required object with array `columns` and `rows` (validated by `isPortableState()`). |
| `triage` | `Record<string, string>` | Paper `fileBase` → status mirror. |
| `chatSessions` | `unknown[]` | Serialized `ChatSession[]`. |
| `activeChatSessionId` | `string \| null` | Active session ID in chat UI. |
| `workbenchLayout` | `Record<string, unknown> \| null` | Sole source of truth for shell visibility & active view (`isActivityBarVisible`, `isPrimarySidebarOpen`, `isSecondarySidebarOpen`, `isBottomPanelOpen`, `activeActivityItem`). `maximizedPane` is never persisted. |
| `workspaceSession` | `Record<string, unknown> \| null` | Editor tabs & active tab snapshot (`litsift_session_<workspaceId>`). Contains no duplicated layout fields. |
| `readerFormat` | `string \| null` | Preferred reader format (`litsift_preferred_reader_format`). |
| `settings` | `Record<string, unknown>` | Non-secret mirror: `savedModelPresets` (with `apiKey` stripped), `activePresetId`, `metaToolingEnabled`, `thinkingEffort`, `dedicatedExtraction`, `deletedModelIds`, `modelLastUsed`, `globalTypography`, `readerPreferences`. |

**Write & snapshot invariants:**
- `readJsonFile()` requests a fresh `File` snapshot via `file.getFile()` on every read to avoid stale-reference errors across writes.
- `savePortableWorkspaceState()` writes a backup before overwriting; `savePortableGrid()`, `savePortableSection()`, `savePortableSetting()`, and `prunePortableTriageKeys()` update on the serialized `writeQueue` without creating a backup per edit.
- `applyPortableWorkspaceState()` strips `apiKey` from `savedModelPresets` again before writing to `localStorage`, then dispatches `litsift-grid-state-changed` and `litsift-workspace-state-restored`.
- `clearActiveBrowserWorkspaceState()` dispatches `litsift-grid-state-changed` (empty grid) and `litsift-workspace-state-cleared`.

## Workspace Manifest & Paper Model

Defined in `src/services/fileSystemService.ts` (`WorkspaceManifest`, `version: 1`):
- Top-level fields: `version`, `id`, `name`, `createdAt`, `updatedAt`, optional `description`, `papers` (`Record<string, ManifestPaperEntry>`), `triage` (`Record<string, PaperTriageStatus>`), `activeExtractionTarget` (relative CSV/TSV path).
- `ManifestPaperEntry`: canonical `id`, `pdfPath`, optional companion paths (`mdPath`, `dataPath`, `llmPath`, `mineruJsonPath`), bibliographic IDs (`title`, `doi`, `pmcid`, `pmid`, `authors`, `year`), online metadata status (`isOpenAccess`, `hasOnlineJson`, `onlineCheckStatus`: `'unchecked' | 'resolved' | 'partial' | 'not_found' | 'no_identifier'`, `onlineCheckedAt`, `checkedDoi`, `bibliographicMetadata`), conversion flags (`isOfflineConverted`, `conversionSource`), `addedAt`, `updatedAt`.
- `CachedBibliographicMetadata`: optional `correspondingAuthor`, `authorEmail`, `authorInstitution`, `authorOrcid`, `journal`, `license`, and `source` (`'jats' | 'europepmc' | 'llm' | 'merged'`).

### Immutable Companion Markdown Forking

Handled by `src/services/markdownForkService.ts` and pure helpers in `src/utils/markdownForkUtils.ts`:
- Naming scheme: `<originBase>_edit_<n>.md` and optional `<originBase>_edit_<n>_assets/` (re-forking strips an existing `_edit_<n>` suffix; next index is re-computed right before write to avoid races).
- Destination: prefers the original PDF's parent directory; falls back to workspace root (`''`) if the path is unknown, missing, not writable, or under `APP_MANAGED_PREFIXES` (`'.litsift'`, `'markdown'`, or dotfiles).
- Frontmatter rewritten by `transformMarkdownForFork()`: sets `id`, `derivedFrom` (`originId || originBase`), `isUserEditedFork: true`, preserves `sourceDoi`/`sourcePmid`/`sourcePmcid` when present, and appends `(Edit N)` to `title`.

## Dexie Database (`src/services/db.ts`)

`LitSiftDatabase` (`'litsiftDatabase'`, Dexie schema version `3`):

| Table | Primary & Secondary Indexes | Purpose |
| --- | --- | --- |
| `workspaces` | `id`, `name`, `folderName`, `createdAt`, `updatedAt` | Workspace registry + persisted `FileSystemDirectoryHandle`. |
| `paperTriage` | `++id`, `workspaceId`, `fileBase`, `status`, `updatedAt`, `[workspaceId+fileBase]` | Indexed triage status (`'pending' \| 'done' \| 'review' \| 'deleted'`). |
| `paperOnlineMetadata` | `++id`, `workspaceId`, `fileBase`, `doi`, `pmid`, `pmcid`, `[workspaceId+fileBase]` | Cached online lookup & `bibliographicMetadata`. |

## Triage Model (`src/services/paperTriageService.ts`)

- Status values (`PaperTriageStatus`): `'pending' | 'done' | 'review' | 'deleted'` (default `'pending'`).
- Hydration precedence in `initWorkspaceTriage()`: `litsift.json` → Dexie `paperTriage` → in-memory cache / `localStorage`.
- `isNonPaperTriageKey()` rejects dotfiles, `~$*`, `litsift.json*`, `*.crswap`, `*.tmp`, `*.part`, `*.swp`, and `*.meta.json`.
- History: in-memory `undoStack`/`redoStack` capped at `MAX_UNDO_STACK = 50`; `removePaperTriageEntries()` purges keys from memory, `localStorage`, portable state, Dexie, `manifest.triage`, and both undo/redo stacks so undo cannot resurrect deleted papers.
- Broadcast event: `litsift-triage-updated`.

## Grid & Provenance Models

**Grid** (`src/services/gridStateService.ts`, `src/services/gridHistoryManager.ts`):
- `ActiveGridState`: `title`, optional `filePath`, `columns: GridColumn[]`, `rows: GridRow[]`, optional `columnVisibility`, `rowKeyColumnIds` (ordered user-configured row key IDs; unset triggers left-to-right inference in `schemaContractService.ts`), `rowGranularity` (`'per_combination' | 'one_per_primary'`).
- `GridColumn`: `id`, `name`, `type` (`'text' | 'number' | 'select' | 'doi' | 'date'`), optional `isMetadata`, `isEssential`.
- `GridRow`: `id`, optional `_provenance: Record<string, ProvenanceAnchor>`, plus `[columnId]: GridCellValue`.
- Saving a grid with `columns.length === 0` **removes** `litsift_active_grid` from `localStorage`.
- `gridHistoryManager` keeps up to `MAX_HISTORY_LENGTH = 50` transactions (`source: 'user' | 'agent'`, optional `affected` row/column IDs).

**Provenance** (`src/services/provenanceService.ts`):
- `ProvenanceAnchor`: optional `doi`, `fileBase`, `section`, `pageNumber`, `quote` (`{ exact: string } | string`), `cellValue`, `columnName`.
- Navigation dispatches `litsift-provenance-navigate` and `litsift-provenance-preview`, storing a `pendingNavigation` buffer (`maxAgeMs = 8000`) for newly mounted readers.

## Chat, Context & Model Config Models

- **Chat** (`src/types/chat.ts`): `ChatSession` (`id`, `title`, `createdAt`, `updatedAt`, `turns: TimelineTurn[]`, optional legacy `messages`). `TimelineTurn` is a union of `UserTurn` (`kind: 'user'`, `prompt`, `contextPills`, `attachedContextRecords`) and `AgentTurn` (`kind: 'agent'`, `status`, `toolSteps`, `reasoning` with `'main' | 'subagent'` `ThinkingSegment[]`, `content`, `followUpChips`, `metrics`).
- **Context** (`src/types/context.ts`): `AmbientContextSnapshot`, `StagedContextItem`, `ManualContextItem`, `TurnAttachmentRecord`, and `BuiltTurnContext` (consumed by `runAgentLoop`).
- **Model config** (`src/types/chat.ts`, `src/types/agent.ts`, `src/services/modelConfigService.ts`): `SavedModelPreset` / `AIModelOption` carry `id` (preset ID), `modelId` (wire ID), `tier` (`'frontier' | 'local'`), `provider` (`'gemini' | 'openai-compatible'`), `providerDialect` (`'gemini' | 'ollama' | 'lmstudio' | 'nvidia' | 'openrouter' | 'custom'`), optional `endpointUrl`, `contextWindow`, `reasoningCapability`. Entrypoints resolve once into an immutable `ResolvedModelTarget`.

## Migration, Recovery & Change Checklist

- **Absent `.litsift/state.json`:** `initializeWorkspaceState()` imports browser state (`triage` always from `litsift_triage_<workspaceId>`; grid, chat, layout, session, reader format, and non-secret settings only when `litsift_active_workspace_id === workspaceId`). If `extractionTarget` is set and the CSV exists, `reconcileGridWithCsv()` reconciles columns/rows and retains `_provenance` for matching row signatures.
- **Invalid/unsupported version:** `readPortableWorkspaceState()` throws without overwriting. Recovery options are `restoreWorkspaceStateBackup()` (latest valid snapshot from `.litsift/backups/`), `reinitializeWorkspaceState()` (backup + re-collect browser state), or `resetWorkspaceStateFresh()` (backup + empty v1 state).
- **Before changing any schema:**
  1. Keep `version: 1` backwards-compatible or define an explicit version bump and migration path.
  2. Never persist API keys or credentials into `litsift.json` or `.litsift/state.json`.
  3. Cover missing, valid, malformed, and unsupported-version inputs in tests (`tests/workspaceStateService.test.ts`, `tests/workspaceReconciliation.test.ts`, `tests/fileDeletionLifecycle.test.ts`, `tests/markdownForkUtils.test.ts`).
