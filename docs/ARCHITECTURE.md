# LitSift Architecture

LitSift is a browser-based React/TypeScript workbench for literature research. It combines local document management, paper discovery, PDF/Markdown reading, AI-assisted extraction, provenance review, and an agent tool system in one client application.

This document describes the architecture that exists in the repository today. It is intended for contributors, reviewers, and coding agents who need to understand where behavior belongs before making a change.

## Architectural goals

1. Keep research documents under the user’s local workspace control.
2. Support hosted and local model providers through one application workflow.
3. Make agent actions visible and inspectable.
4. Keep extracted values editable and traceable to source evidence.
5. Separate deterministic document logic from model-dependent behavior.

## System context

```mermaid
flowchart LR
    User[Researcher]
    Browser[LitSift browser application]
    Workspace[Local workspace folder]
    BrowserDB[(IndexedDB / Dexie)]
    Providers[Model providers]
    Metadata[DOI / PMID / open-access services]

    User --> Browser
    Browser <--> Workspace
    Browser <--> BrowserDB
    Browser --> Providers
    Browser --> Metadata
```

LitSift is primarily a client-side application. The static application is built with Vite and can be deployed to a static hosting environment such as Render. The browser communicates directly with the selected model provider and external metadata services; this repository does not contain an application server that proxies all requests.

PDF viewing and last-resort text-layer extraction use PDF.js in the browser. Text extracted for a local model is passed in memory and is not saved as a Markdown companion file.

## Runtime entrypoint and composition

The runtime starts in `src/main.tsx`:

1. `@discoveraniket/workbench-ui/theme.css`, `@discoveraniket/workbench-ui/style.css`, `./index.css`, and `katex/dist/katex.min.css` are loaded.
2. `applyStoredWorkbenchTheme()` (`src/utils/themeManager.ts`, backed by `@discoveraniket/workbench-ui`'s `resolveTheme` / `applyWorkbenchTheme`) and `applyGlobalTypography()` (`src/utils/typographyManager.ts`) run synchronously before first paint (with an inline pre-paint script in `index.html`).
3. React mounts the application under `React.StrictMode`.
4. `src/App.tsx` composes the top-level workbench hooks and layout components.

`App` coordinates three main workflow hooks:

- `useWorkbenchLayout()` — shell visibility, maximize state, active sidebar item, and shortcuts (delegating standard transitions to `@discoveraniket/workbench-ui`'s `workbenchStateReducer`).
- `useWorkspaceManager()` — local folder selection, scanning, manifest operations, and workspace lifecycle.
- `useEditorTabs()` — open tabs, active documents, reader formats, and paper context.

The resulting state is passed into `WorkbenchTiles`, which composes the activity bar, primary sidebar, editor area, secondary sidebar, and evidence viewer. The bottom panel, status bar, and folder modal are composed directly by `App`.

```mermaid
flowchart TD
    Main[src/main.tsx] --> App[src/App.tsx]
    App --> Layout[useWorkbenchLayout]
    App --> Workspace[useWorkspaceManager]
    App --> Tabs[useEditorTabs]
    App --> Tiles[WorkbenchTiles]
    App --> Bottom[BottomPanel]
    App --> Status[StatusBar]
    App --> Modal[FolderModal]
    Layout --> Tiles
    Workspace --> Tiles
    Tabs --> Tiles
```

## Repository structure

| Path | Responsibility | Change guidance |
| --- | --- | --- |
| `src/main.tsx` | Browser bootstrap and global initialization | Keep startup side effects minimal. |
| `src/App.tsx` | Top-level composition and cross-workflow coordination | Keep domain logic in hooks/services. |
| `src/components/` | React UI surfaces | Keep rendering and interaction concerns here. |
| `src/components/layout/` | Workbench shell, sidebars, editor area, bottom panel, status bar | Coordinate layout without provider implementations. |
| `src/components/reader/` | PDF, Markdown, evidence, and provenance views | Keep source display separate from storage/extraction. |
| `src/components/grid/` | Structured extraction grid and controls | Preserve cell, schema, selection, and history contracts. |
| `src/components/chat/` | Chat, context, timeline, tools, reasoning, and metrics | Present agent state; do not duplicate the agent loop. |
| `src/shell/` | Pure shell descriptors (`badges.ts`, `menus.ts`, `navigation.ts`, `statusBar.ts`, `tabs.ts`) | Keep free of React, `lucide-react`, `@discoveraniket/workbench-ui`, and hex color classes. |
| `src/hooks/` | Stateful UI workflows and orchestration | Own React state/effects; delegate durable operations. |
| `src/agent/` | Agent loop, strategies, tools, registry, extraction, telemetry | Add tools through the registry. |
| `src/prompts/` | Versioned prompt registry (`registry.ts`), system prompts, and extraction prompts | Keep metadata in `registry.ts` synced with templates. |
| `src/services/` | Integrations, persistence, document operations, and providers | Isolate side effects here. |
| `src/utils/` | Deterministic parsing, normalization, formatting, export, projections | Prefer pure functions and unit tests. |
| `src/types/` | Shared domain contracts | Update contracts deliberately. |
| `tests/` | Credential-free deterministic tests | Avoid network and real user workspaces. |
| `public/` | Static public assets | Keep runtime-independent assets here. |
| `scripts/` | Development and maintenance scripts | Document platform-specific behavior. |
| `docs/` | Product, architecture, deployment, and contributor documentation | Update docs when boundaries change. |

## Layer responsibilities

### UI components

Components render the workbench and translate user actions into callbacks. They own local presentation state such as menus, transient inputs, selection visuals, and modal visibility. Larger workflow state is received through props or focused hooks.

Major UI areas include the layout shell, ingestion, readers, grid, chat, and settings.

### Shell, adapters, and theme boundaries

- `WorkbenchTiles.tsx` wraps `@discoveraniket/workbench-ui`'s `WorkbenchShell`.
- `src/components/layout/workbenchUiAdapters.tsx` adapts pure descriptors from `src/shell/*.ts` into `@discoveraniket/workbench-ui` `MenuEntry[]` and `TabBarItem[]` contracts.
- Memoize `items` passed to `@discoveraniket/workbench-ui`'s `TabBar` and keep `onDirtyChange` callbacks stable (or ref-backed) with no-op bailouts in `setOpenTabs` to prevent `Maximum update depth exceeded` loops.
- Theme state uses `@discoveraniket/workbench-ui`'s `useWorkbenchTheme` (`'dark' | 'light' | 'system'`, default `'dark'`), with `THEME_STORAGE_KEY` and pre-paint bootstrap in `src/utils/themeManager.ts`. UI colors must use `--vs-*` theme tokens from `@discoveraniket/workbench-ui/theme.css` (and `--vs-fg-on-accent` for text on solid accent buttons) instead of hardcoded hex or `text-white`/`bg-black`/`bg-white` classes.
- `tests/coreBoundary.test.ts` enforces these architectural boundaries in CI (`services`/`agent`/`hooks` never import `components`; pure shell presenters never import `services`; `src/shell` stays pure; migrated menus use `@discoveraniket/workbench-ui`).

### Workflow hooks

Hooks coordinate React state with domain services:

- `useWorkspaceManager` bridges UI actions to the File System Access API, manifests, Dexie, and workspace callbacks.
- `useEditorTabs` manages tab identity, reader format, active paper context, sessions, and provenance navigation.
- `useWorkbenchLayout` delegates shell visibility, maximize/restore, and drag-to-collapse transitions to `workbenchStateReducer`, adding LitSift's 3-state primary cycle, portable persistence (excluding `maximizedPane`), and shortcuts.
- `useChat` manages sessions, active model selection, messages, and chat events.
- `useAgent` starts and cancels agent turns and maps loop events into UI updates.
- `useGridHistory` coordinates reversible grid changes.
- `usePaperTriage` coordinates paper status and triage history.

If an operation reads or writes files, calls a provider, changes persistence, or is shared by multiple surfaces, it belongs in a service rather than only in a component hook.

### Domain and integration services

Important service boundaries are:

- `workspaceAccessService.ts` — File System Access API support, directory selection, permission checks, ignored-name filtering, and recursive scans.
- `fileSystemService.ts` — workspace manifests, paper registration/cascade operations, relative-path file operations, and workspace change events. It re-exports workspace access helpers for existing callers.
- `workspaceStateService.ts` — portable workspace snapshots, legacy browser-state migration, and recovery.
- `db.ts` — Dexie database and browser-persisted workspace, triage, and online metadata records.
- `modelConfigService.ts` — presets, credentials, active model, reasoning, and extraction configuration.
- `geminiService.ts` — Gemini transport and content/tool requests.
- `openAiCompatibleService.ts` — OpenAI-compatible transport and message/tool conversion.
- `providerCapabilities.ts` — provider/model capability differences.
- `doiMetadataService.ts` — DOI/PMID resolution, caching, and metadata application.
- `openAccessService.ts` — paper search, identifier resolution, and downloads.
- `paperTriageService.ts` — triage state, batch actions, and undo/redo.
- `gridStateService.ts` and `gridHistoryManager.ts` — active grid persistence and reversible changes.
- `provenanceService.ts` — quotes, anchors, normalization, preview, and navigation events.
- `workbenchCommandService.ts` — framework-free typed command bus (`WorkbenchNavigationTarget`, `WorkbenchCommand`, `navigateWorkbench`, `openWorkbenchSettings`, `subscribeWorkbenchCommands`).
- `services/context/` — ambient context, staged attachments, snapshots, and token budgets.
- `quickExtractService.ts` — direct extraction state, cancellation, session updates, and agent handoff.

### Deterministic utilities

Utilities handle transformations that should not require a model or network: CSV/TSV parsing, Markdown and abstract parsing, filename sanitization, citation export, PDF outline handling, quote matching, rate limiting, performance calculations, and tab transformations.

## Workspace and persistence

LitSift uses three persistence layers:

1. The selected workspace directory stores source documents, manifests, tables, and portable workspace state.
2. IndexedDB/Dexie stores browser workspace handles and indexed metadata.
3. Browser local storage stores device-local credentials and settings, plus state used by the active UI.

These layers are not interchangeable: portable workspace state travels with the selected directory, while provider API keys remain on the device.

### Local workspace

The File System Access API provides a `FileSystemDirectoryHandle`. `workspaceAccessService.ts` owns browser support checks, directory selection, handle permissions, and workspace scanning. `fileSystemService.ts` owns manifest and file operations, including paper cascades and change notifications; it re-exports the access helpers to preserve existing import paths.

The workspace manifest stores relationships for papers, metadata, extraction targets, and workspace-specific information. Paper file operations can use cascade helpers to keep related references synchronized.

### Portable workspace state

`workspaceStateService.ts` stores a versioned snapshot at `.litsift/state.json` in the selected workspace. Version 1 includes the active grid and provenance, workspace triage, chat sessions, workbench layout, editor session, reader format, and portable non-secret settings. The active application also hydrates this state into browser storage for existing UI and service workflows.

When the state file is absent, initialization can seed it from matching legacy browser state. Grid data is migrated only when the browser's active workspace ID matches the workspace being opened. If the workspace has a designated CSV, its rows are reconciled with the migrated grid while preserving provenance for matching rows.

Recovery snapshots are stored under `.litsift/backups/`; up to five are retained. If the state is invalid or uses an unsupported version, initialization stops rather than silently replacing it. The user can restore a valid backup or explicitly reinitialize the workspace state.

Model presets are included without their `apiKey` values. Provider API keys remain browser-local and are not written to the portable workspace snapshot.

### Dexie database

`src/services/db.ts` defines the `litsiftDatabase` IndexedDB database. Current tables are:

- `workspaces` — workspace identity, folder name, timestamps, and persisted directory handle.
- `paperTriage` — workspace-scoped paper status and update time.
- `paperOnlineMetadata` — workspace-scoped DOI/PMID/PMCID and cached bibliographic metadata.

Schema changes use Dexie version upgrades. New persistent fields require an explicit migration decision.

### Browser local storage

Local storage contains device-local values such as provider credentials and settings, as well as active UI/session state. Some workspace state is mirrored here while a workspace is open; `.litsift/state.json` is the portable snapshot. Sensitive values must never be logged or committed.

## Agent architecture

The agent runtime is separate from the React rendering tree. The UI starts a turn through `useAgent`; `runAgentLoop()` coordinates inference, tools, context, limits, and events.

```mermaid
sequenceDiagram
    participant U as User
    participant C as Chat UI
    participant H as useAgent
    participant L as Agent Loop
    participant S as Strategy
    participant P as Provider
    participant R as Tool Registry
    participant T as Tool

    U->>C: Submit request
    C->>H: Start turn
    H->>L: Prompt, target, context
    L->>S: Select strategy and tools
    L->>P: Send model request
    P-->>L: Text, thinking, or tool call
    L->>R: Resolve tool
    R->>T: Execute with context
    T-->>R: Structured result
    R-->>L: Normalized result
    L-->>C: Stream timeline event
    L->>P: Continue if needed
    L-->>C: Completion or error
```

### Agent loop

`src/agent/loop/agentLoop.ts` resolves the strategy, calculates a safe context budget, compacts history, builds the current turn, selects tools, dispatches to provider transports, executes tools, prunes loop messages, enforces iteration limits, emits progress events, and returns a classified result.

The loop supports `completed`, `max_iterations`, `blocked`, and `aborted` finish reasons.

### Strategy layer

`FrontierDenseStrategy` targets larger-context frontier models and exposes domain tools broadly. `LocalIterativeStrategy` targets local or smaller-context models and can expose a smaller core tool set or load suites dynamically. Both implement `AgentPipelineStrategy`, keeping tier-specific decisions out of the main loop.

### Tool registry

`src/agent/tools/registry.ts` registers workspace, paper, grid, UI, and meta tools. Each tool has a model-facing definition and execution function. `executeToolCall()` resolves the tool, executes it with context, normalizes success/error results, extracts optional sideband metrics, and converts thrown exceptions into structured failures.

When adding a tool:

1. Define its parameter schema.
2. Implement execution in the correct domain module.
3. Use the narrowest appropriate context.
4. Register it in the correct suite.
5. Decide which strategies expose it.
6. Add deterministic tests for validation/transformation logic.
7. Update the tool documentation if the contract changes.

## Context architecture

Context is assembled in layers:

- Ambient pointers describe the current workspace, paper, tabs, and grid without embedding all source content.
- Staged attachments represent papers, files, or grids intentionally included in a turn.
- Manual context items represent user-selected references.
- Built turn context contains text blocks, PDF parts, context pills, attachment records, and estimated tokens.

Context services handle deduplication, source selection, token estimation, safe budgets, history compaction, and loop pruning. The agent loop receives `BuiltTurnContext` rather than reaching into UI state directly.

## Document and extraction architecture

```mermaid
flowchart LR
    Input[PDF / Markdown / DOI / PMID] --> Ingest[Ingestion services]
    Ingest --> Normalize[Parsing and metadata normalization]
    Normalize --> Reader[PDF or Markdown reader]
    Normalize --> Context[Context assembler]
    Context --> Model[Selected model provider]
    Model --> Validate[Schema and extraction validation]
    Validate --> Grid[Editable data grid]
    Validate --> Evidence[Provenance anchors and quotes]
    Evidence --> Reader
```

Deterministic services handle file reading, parsing, metadata normalization, CSV/TSV handling, quote matching, and export. Models handle interpretation, synthesis, and semantic extraction. Results remain reviewable in the grid rather than being treated as immutable truth.

## Provenance architecture

Provenance represents the relationship between an extracted value and a source location. The service normalizes text, stores quote/anchor information, and dispatches navigation or preview events.

Typical flow:

1. Extraction produces a value and evidence metadata.
2. The grid displays the value and evidence affordance.
3. The user requests preview or navigation.
4. `provenanceService` dispatches a browser event.
5. `App` or a reader surface receives the event.
6. The reader opens or highlights the source location.

This avoids coupling grid components directly to PDF or Markdown implementation details.

## UI state ownership

| State | Primary owner | Persistence/event boundary |
| --- | --- | --- |
| Panel visibility and active view | `useWorkbenchLayout` | `workbenchLayout` persistence and `workbenchStateReducer` |
| Workspace folder and files | `useWorkspaceManager` + `fileSystemService` | File System Access API, Dexie, manifest |
| Open and active tabs | `useEditorTabs` | Session utilities and browser events |
| Chat sessions | `useChat` | Local storage and chat update events |
| Agent execution state | `useAgent` + agent loop | Abort controller and streamed events |
| Grid state | Grid hooks/components + `gridStateService` | Local persistence and grid events |
| Grid history | `gridHistoryManager` | In-memory reversible transactions |
| Triage state | `usePaperTriage` + `paperTriageService` | Dexie and manifest |
| Model settings | Settings + `modelConfigService` | Local storage and configuration events |
| Evidence preview | `App` + `provenanceService` | Transient browser events |

The application uses explicit props, `workbenchCommandService.ts`, and focused browser events instead of one global state container. Active browser events include `litsift-grid-state-changed`, `litsift-grid-history-changed`, `litsift-agent-diff-changed`, `litsift-triage-updated`, `litsift-workspace-state-restored`, `litsift-workspace-state-cleared`, `litsift-workspace-file-changed`, `litsift-provenance-navigate`, `litsift-provenance-preview`, `litsift-chat-sessions-updated`, `litsift-chat-run-prompt`, `litsift_app_theme_changed`, `litsift_model_config_changed`, `litsift_saved_models_changed`, `litsift_active_model_changed`, and `litsift_thinking_effort_changed`. Event names and payloads act as cross-component APIs and must remain stable.

## Provider architecture

The application resolves a `ResolvedModelTarget` before agent execution. It contains provider type, dialect, model ID, tier, endpoint, reasoning capability, and execution settings.

- `geminiService.ts` handles Gemini-specific content and function-call formats.
- `openAiCompatibleService.ts` handles OpenAI-compatible messages and tool calls.
- `modelConfigService.ts` resolves presets, credentials, endpoints, and active settings.
- `providerCapabilities.ts` describes capability differences.

The agent loop consumes provider-neutral types and dispatches only at the transport boundary. New providers should follow this pattern instead of adding provider conditionals across UI components and tools.

## Error, cancellation, and reliability boundaries

Failures can occur in browser permissions, local files, metadata services, model providers, tool execution, parsing, or validation. The architecture uses explicit permission checks, structured tool results, `try/catch` boundaries, `AbortController`, in-flight refresh deduplication, provider error normalization, undo/redo, and visible error/performance events.

Errors should become user-actionable messages at the nearest appropriate boundary. Low-level services should preserve technical context; UI components should provide clear next steps without swallowing the original failure.

## Build, test, and deployment architecture

The project is a Vite application with TypeScript compilation and a static production bundle:

```bash
npm run dev
npm run format
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

GitHub Actions (`.github/workflows/ci.yml`) runs `npm ci`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npx playwright install --with-deps chromium`, `npm run test:e2e`, and `npm run build`. `npm run typecheck` checks `tsconfig.tools.json` only; `src/` is typechecked by `tsc -b` inside `npm run build`. Deployment details are maintained in [DEPLOYMENT.md](DEPLOYMENT.md).

Automated unit tests cover deterministic logic and architectural boundaries (`tests/coreBoundary.test.ts`). Playwright E2E tests cover the shell and an isolated OPFS workspace reader with external HTTPS blocked. Live provider calls and real user-folder filesystem permissions remain outside CI.

## Extension guidelines

### Add a UI feature

1. Identify the owning workflow hook or create a focused one.
2. Keep external operations in a service.
3. Pass commands and state through explicit props.
4. Add keyboard and label behavior for interactive controls.
5. Add deterministic tests for non-visual logic.
6. Update the relevant documentation.

### Add a provider

1. Define the provider/dialect capability model.
2. Implement the transport adapter.
3. Normalize messages, tool calls, streaming, and errors.
4. Add model configuration and endpoint handling.
5. Test conversion and failure behavior without live credentials.
6. Verify chat and extraction paths.

### Add an agent tool

1. Define a strict tool schema.
2. Implement it in the appropriate domain module.
3. Register it in the tool registry.
4. Limit exposure through the correct strategy or suite.
5. Return structured success/error results.
6. Add tests and update tool documentation.

### Change persistence

1. Decide whether data belongs in the workspace, manifest, Dexie, or local storage.
2. Define the contract and compatibility behavior.
3. Add an explicit migration where required.
4. Test empty, old, malformed, and current records.
5. Update `DATA_MODEL.md` and the changelog.

## Non-obvious constraints

- File System Access is browser- and permission-dependent.
- A local workspace is distinct from browser metadata persistence.
- Provider capabilities differ for PDF input, tools, reasoning, and context size.
- Tool definitions consume model context and should not be exposed indiscriminately.
- Model output is not verified until the user reviews evidence.
- PDF, Markdown, and grid behavior share paper identity and provenance contracts.
- Browser event names and payloads are cross-component APIs.
- External provider and filesystem tests should not be mandatory for basic CI.

## Related documentation

- [Getting Started](GETTING_STARTED.md)
- [Agent System](AGENT_SYSTEM.md)
- [Data Model](DATA_MODEL.md)
- [API and Providers](API_AND_PROVIDERS.md)
- [Testing](TESTING.md)
- [Deployment](DEPLOYMENT.md)
- [Tool Development Guide](TOOL_DEVELOPMENT_GUIDE.md)
- [AGENTS.md](../AGENTS.md)

## Maintenance checklist

- [ ] Update this document when a top-level boundary changes.
- [ ] Keep diagrams aligned with the current runtime.
- [ ] Record persistence migrations.
- [ ] Record new provider or tool boundaries.
- [ ] Link new architecture documents from this page.
