# `gridTools.ts` Structural Split Plan

> **Execution Rules for Coding Agent:**
> - **Pure structural refactor only:** NO behavior changes, NO bug fixes (report any found bugs at the end without fixing them), NO renames of public exports.
> - **Copy moved code verbatim:** Do NOT change operators/conditions, add/remove array entries, or rewrite logic inside large functions.
> - **Locate by symbol, NOT fixed line numbers:** Offsets shift after earlier phases. Run `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts` before each move.
> - **Preserve facade:** Keep `src/agent/tools/gridTools.ts` as a thin re-export facade so **zero external callers** need edits.
> - **Target directory:** All new files live under `src/agent/tools/grid/`.
> - **Strict DAG (leaf → root):** `helpers` → tool modules (`readTools`, `insertRowsTool`, `columnTools`, `rowMutationTools`, `tableTransformTools`) → `index` → `gridTools.ts` (facade). Always use `import type` for type-only imports (critical for `../registry`).
> - **Repo conventions (`AGENTS.md` & `biome.json`):** 2 spaces, single quotes, LF, `organizeImports: false`; `src/agent/` must never import `src/components/` (`tests/coreBoundary.test.ts`); `tsconfig.json` enforces `noUnusedLocals: true` and `noUnusedParameters: true`.
> - **Typechecking note:** `npm run typecheck` checks `tsconfig.tools.json` only — `src/` is typechecked by `npm run build` (`tsc -b`).
> - **Ownership & handoff:** `phase-coder` edits only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*`, runs verification, and stops via `attempt_completion` (no `git commit`, no edits to `docs/prompts/split-plan.md` checkboxes). `phase-dispatcher` inspects `git status` / `git diff --stat` / `git diff`, marks `[x]`, and commits with a Conventional Commit `refactor:` message before starting the next phase.

---

## 1. Frozen Public Contract

`src/agent/tools/gridTools.ts` must continue to export these exact **15 public symbols** (0 types/interfaces, 1 function re-export, 14 constants) with identical names, types, and runtime values:

### Re-exported from `./structuredExtractionTool` (3)
- `export function buildRejectedSummary` (re-export)
- `export const extractStructuredRowsTool: AgentTool` (re-export)
- `export const REJECTED_DIAGNOSTICS_CAP: number` (re-export)

### Exported Tool Constants (11)
- `export const gridGetSchemaTool: AgentTool` (~79 lines)
- `export const gridGetRowsTool: AgentTool` (~90 lines)
- `export const gridAddColumnsTool: AgentTool` (~103 lines)
- `export const gridInsertRowsTool: AgentTool` (~341 lines)
- `export const gridUpdateCellTool: AgentTool` (~125 lines)
- `export const gridDeleteRowsTool: AgentTool` (~90 lines)
- `export const gridClearTool: AgentTool` (~136 lines)
- `export const gridSplitRowsTool: AgentTool` (~101 lines)
- `export const gridMergeRowsTool: AgentTool` (~99 lines)
- `export const gridMergeColumnsTool: AgentTool` (~129 lines)
- `export const gridDeleteColumnsTool: AgentTool` (~124 lines)

### Exported Tool Array (1)
- `export const GRID_TOOLS: AgentTool[]` (~16 lines; **must preserve exact 12-element order:** `[gridGetSchemaTool, gridGetRowsTool, gridAddColumnsTool, gridInsertRowsTool, gridUpdateCellTool, gridDeleteRowsTool, gridClearTool, gridSplitRowsTool, gridMergeRowsTool, gridMergeColumnsTool, gridDeleteColumnsTool, extractStructuredRowsTool]`)

### External Callers (Do NOT Edit — 3 files)
- `src/agent/tools/registry.ts` (imports `GRID_TOOLS`)
- `src/services/quickExtractService.ts` (dynamic `import('../agent/tools/gridTools')` for `extractStructuredRowsTool`)
- `tests/structuredExtractionTool.test.ts` (imports `buildRejectedSummary`, `extractStructuredRowsTool`, `GRID_TOOLS`)

*(Note: `src/agent/tools/structuredExtractionTool.ts` only uses `'gridTools'` as a log source string — it does not import `gridTools.ts`.)*

### Internal-Only Symbols (Do NOT Re-Export from `gridTools.ts`)
- `revealBottomDataGrid` (function → `src/agent/tools/grid/helpers.ts` in Phase 1; exported for sibling tool modules only, NOT one of the 15 public exports)
- `DirectoryHandleWithEntries` (type → `src/agent/tools/grid/readTools.ts` in Phase 2; keep non-exported inside `readTools.ts`)

---

## 2. File Map & Dependency Graph

| Target File | ~Lines | Responsibility | Allowed Imports (Strict One-Way DAG) | Vitest `node` Env Testability |
| :--- | :---: | :--- | :--- | :--- |
| `src/agent/tools/grid/helpers.ts` | ~10 | Shared internal UI-reveal helper (`revealBottomDataGrid`) | `../../../services/workbenchCommandService` | **Pure / zero mocks** (in-memory listener `Set` only) |
| `src/agent/tools/grid/readTools.ts` | ~195 | Read-only tools (`gridGetSchemaTool`, `gridGetRowsTool`) + private `DirectoryHandleWithEntries` type | `import type` from `../registry`; value imports from `../../../services/gridStateService`, `../../../utils/gridRowProjection`, `../../../services/schemaContractService`, `../../../utils/csvGridParser`, `../../telemetry/logger` | Safe to import in Node; `definition` is pure; `execute()` needs `gridStateService` / `localStorage` / FS handle mocks |
| `src/agent/tools/grid/insertRowsTool.ts` | ~355 | Manual row insertion tool (`gridInsertRowsTool`, kept intact verbatim) | `import type` from `../registry`, `../../../services/provenanceService`; value imports from `../../../services/gridStateService`, `../../../utils/gridOperations`, `./helpers` | Safe to import in Node; `definition` is pure; `execute()` needs `gridStateService` / `localStorage` + `window` mocks |
| `src/agent/tools/grid/columnTools.ts` | ~370 | Column tools (`gridAddColumnsTool`, `gridMergeColumnsTool`, `gridDeleteColumnsTool`) | `import type` from `../registry`; value imports from `../../../services/gridStateService`, `../../../utils/gridOperations`, `./helpers` | Safe to import in Node; `definition` is pure; `execute()` needs `gridStateService` / `localStorage` + `window` mocks |
| `src/agent/tools/grid/rowMutationTools.ts` | ~225 | Row/cell mutation tools (`gridUpdateCellTool`, `gridDeleteRowsTool`) | `import type` from `../registry`, `../../../services/provenanceService`; value imports from `../../../services/gridStateService`, `./helpers` | Safe to import in Node; `definition` is pure; `execute()` needs `gridStateService` / `localStorage` + `window` mocks |
| `src/agent/tools/grid/tableTransformTools.ts` | ~355 | Grid reset & structural row tools (`gridClearTool`, `gridSplitRowsTool`, `gridMergeRowsTool`) | `import type` from `../registry`; value imports from `../../../services/gridStateService`, `../../../utils/gridOperations`, `./helpers` | Safe to import in Node; `definition` is pure; `execute()` needs `gridStateService` / `localStorage` + `window` mocks |
| `src/agent/tools/grid/index.ts` | ~35 | Assembles and exports `GRID_TOOLS` in exact 12-item order | `import type` from `../registry`; value imports from `../structuredExtractionTool`, `./readTools`, `./columnTools`, `./insertRowsTool`, `./rowMutationTools`, `./tableTransformTools` | Safe to import in Node with zero mocks (verified by `tests/structuredExtractionTool.test.ts`) |
| `src/agent/tools/gridTools.ts` | ~25 | Thin re-export facade matching Section 1 verbatim | Re-exports only from `./structuredExtractionTool`, `./grid/*`, `./grid` | N/A (facade) |

```text
../registry (type-only: AgentTool)
helpers.ts
  ├── insertRowsTool.ts
  ├── columnTools.ts
  ├── rowMutationTools.ts
  └── tableTransformTools.ts
readTools.ts
../structuredExtractionTool.ts (extractStructuredRowsTool)
  └── index.ts (imports all 11 tools + extractStructuredRowsTool -> exports GRID_TOOLS)
        └── ../gridTools.ts (thin facade re-exporting all 15 public symbols)
```

---

## 3. Mutable State & Risk Callouts

1. **Module-level mutable state in `gridTools.ts`:**
   - **None.** `src/agent/tools/gridTools.ts` defines zero module-level mutable variables, caches, locks, or singletons.
   - All runtime state lives in imported singletons owned **outside** `src/agent/tools/grid/`:
     - `src/services/gridStateService.ts` (`portableWorkspace`, `portableWorkspaceId`; accesses `localStorage` and `window.dispatchEvent` inside functions only)
     - `src/services/gridHistoryManager.ts` (instantiates `export const gridHistoryManager = new GridHistoryManager()` at import time; fields initialized to empty array/`null`/`false`, no browser API calls at import time)
     - `src/services/workspaceStateService.ts` (`activeRoot`, `activeWorkspaceId`, `writeQueue`; no browser API calls at import time)
     - `src/services/workbenchCommandService.ts` (`listeners = new Set()`; pure in-memory)
     - `src/agent/telemetry/logger.ts` (instantiates `export const agentLogger = new AgentTelemetryLogger()` at import time; pure in-memory)
2. **Circular-import trap with `registry.ts`:**
   - `src/agent/tools/registry.ts` value-imports `{ GRID_TOOLS } from './gridTools'` at top level.
   - Every file under `src/agent/tools/grid/` **must** use `import type { AgentTool } from '../registry';` — never a runtime import from `../registry`.
3. **Internal sibling export vs. public facade exports:**
   - `revealBottomDataGrid` is exported from `src/agent/tools/grid/helpers.ts` for sibling tool modules only. Do **NOT** re-export `revealBottomDataGrid` from `src/agent/tools/gridTools.ts`.
   - `DirectoryHandleWithEntries` is used only by `gridGetSchemaTool` — keep it non-exported inside `src/agent/tools/grid/readTools.ts`.
4. **Local-scope re-exports & strict unused checks (Phases 2–6):**
   - `export { foo } from './grid/...'` does **not** bind `foo` in `gridTools.ts`'s local scope. Because `GRID_TOOLS` still lives in `gridTools.ts` until Phase 7, every moved tool must be **both** imported into `gridTools.ts` and re-exported (`import { ... } from './grid/...';` + `export { ... };`) during Phases 2–6.
   - Remove imports that become unused in `gridTools.ts` in the same phase, otherwise Biome `lint` and `tsc -b` (`noUnusedLocals: true`) fail.
5. **Relative import depth:**
   - Moving code from `src/agent/tools/gridTools.ts` into `src/agent/tools/grid/*.ts` adds one directory level (`./` → `../`, `../` → `../../`, `../../` → `../../../`). Double-check every import path.
6. **Existing quirks to preserve verbatim (do NOT fix during this refactor — report at end):**
   - `gridClearTool`: checks undeclared `args.standalone` alongside `args.standaloneTable`; empty/whitespace `newTitle` yields `'.csv'`; duplicate names in `initialColumns` are not deduplicated.
   - `gridSplitRowsTool`: accepts undeclared singular `args.rowId` fallback.
   - `gridDeleteColumnsTool`: accepts undeclared singular `args.column` fallback; populates `missingCols` without reporting partial misses when `matchedCols.length > 0`.
   - `gridAddColumnsTool` / `gridDeleteRowsTool` / `gridInsertRowsTool`: call `saveActiveGridState(...)` and `revealBottomDataGrid()` even when 0 columns/rows changed.
   - `gridInsertRowsTool`: checks `isDuplicate` against `state.rows` only (not duplicates within the same `inputRows` batch); `skippedDuplicates` also counts skipped non-object entries.
   - `gridGetRowsTool` (`filterByDoi`) and `gridDeleteRowsTool` (`paperDoi`): match substring across all row values (`Object.values(r)`), not only DOI columns.

---

## 4. Phased Checklist (Leaf → Root)

### Phase 1: Extract `helpers.ts`
- [x] Locate `revealBottomDataGrid` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [x] Create `src/agent/tools/grid/helpers.ts` (~10 lines):
  - Import: `import { navigateWorkbench } from '../../../services/workbenchCommandService';`
  - Move verbatim: `function revealBottomDataGrid(): void` (change to `export function revealBottomDataGrid(): void`).
- [x] Update `src/agent/tools/gridTools.ts`:
  - Remove `revealBottomDataGrid` definition.
  - Remove `import { navigateWorkbench } from '../../services/workbenchCommandService';`.
  - Add `import { revealBottomDataGrid } from './grid/helpers';` (do **NOT** re-export it — Internal-Only, NOT one of the 15 public exports).
- [x] **Do NOT touch:** Any file outside `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/helpers.ts`. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 2.
- [x] **Coder self-check (before `attempt_completion`):**
  - [x] No behavior, condition, entry, or public signature changed
  - [x] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [x] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [x] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [x] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
  - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 2: Extract `readTools.ts`
- [x] Locate `DirectoryHandleWithEntries`, `gridGetSchemaTool`, and `gridGetRowsTool` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [x] Create `src/agent/tools/grid/readTools.ts` (~195 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { loadActiveGridState } from '../../../services/gridStateService';`
    - `import { projectGridRowsForLlm } from '../../../utils/gridRowProjection';`
    - `import { resolveSchemaContract, describeContract } from '../../../services/schemaContractService';`
    - `import { parseTabularText } from '../../../utils/csvGridParser';`
    - `import { agentLogger } from '../../telemetry/logger';`
  - Move verbatim:
    - `type DirectoryHandleWithEntries` (keep non-exported — Internal-Only)
    - `export const gridGetSchemaTool: AgentTool` (with preceding JSDoc)
    - `export const gridGetRowsTool: AgentTool` (with preceding JSDoc)
- [x] Update `src/agent/tools/gridTools.ts`:
  - Remove `DirectoryHandleWithEntries`, `gridGetSchemaTool`, and `gridGetRowsTool`.
  - Add `import { gridGetSchemaTool, gridGetRowsTool } from './grid/readTools';` and `export { gridGetSchemaTool, gridGetRowsTool };` (needed in local scope for `GRID_TOOLS`).
  - Remove now-unused imports:
    - `import { projectGridRowsForLlm } from '../../utils/gridRowProjection';`
    - `import { resolveSchemaContract, describeContract } from '../../services/schemaContractService';`
    - `import { parseTabularText } from '../../utils/csvGridParser';`
    - `import { agentLogger } from '../telemetry/logger';`
- [x] **Do NOT touch:** `src/agent/tools/grid/helpers.ts` or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 3.
- [x] **Coder self-check (before `attempt_completion`):**
  - [x] No behavior, condition, entry, or public signature changed
  - [x] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [x] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [x] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [x] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
  - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 3: Extract `insertRowsTool.ts`
- [x] Locate `gridInsertRowsTool` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [x] Create `src/agent/tools/grid/insertRowsTool.ts` (~355 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { loadActiveGridState, saveActiveGridState, type GridColumn, type GridRow, type ActiveGridState } from '../../../services/gridStateService';`
    - `import { isMeaningfulCellValue } from '../../../utils/gridOperations';`
    - `import type { ProvenanceAnchor } from '../../../services/provenanceService';`
    - `import { revealBottomDataGrid } from './helpers';`
  - Move verbatim:
    - `export const gridInsertRowsTool: AgentTool` (with preceding JSDoc; do NOT split or rewrite its `execute` body)
- [x] Update `src/agent/tools/gridTools.ts`:
  - Remove `gridInsertRowsTool`.
  - Add `import { gridInsertRowsTool } from './grid/insertRowsTool';` and `export { gridInsertRowsTool };` (needed in local scope for `GRID_TOOLS`).
  - Remove now-unused imports:
    - `type GridRow` from `../../services/gridStateService`
    - `isMeaningfulCellValue` from `../../utils/gridOperations`
  - Keep `type ProvenanceAnchor` (still used by `gridUpdateCellTool`), `type GridColumn`, `type ActiveGridState`, `loadActiveGridState`, `saveActiveGridState`, and `revealBottomDataGrid`.
- [x] **Do NOT touch:** `helpers.ts`, `readTools.ts`, or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 4.
- [x] **Coder self-check (before `attempt_completion`):**
  - [x] No behavior, condition, entry, or public signature changed
  - [x] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [x] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [x] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [x] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
  - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 4: Extract `columnTools.ts`
- [ ] Locate `gridAddColumnsTool`, `gridMergeColumnsTool`, and `gridDeleteColumnsTool` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [ ] Create `src/agent/tools/grid/columnTools.ts` (~370 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { loadActiveGridState, saveActiveGridState, type GridColumn, type ActiveGridState } from '../../../services/gridStateService';`
    - `import { mergeColumns, deleteColumns, isMetadataColumn } from '../../../utils/gridOperations';`
    - `import { revealBottomDataGrid } from './helpers';`
  - Move verbatim (with preceding JSDoc):
    - `export const gridAddColumnsTool: AgentTool`
    - `export const gridMergeColumnsTool: AgentTool`
    - `export const gridDeleteColumnsTool: AgentTool`
- [ ] Update `src/agent/tools/gridTools.ts`:
  - Remove `gridAddColumnsTool`, `gridMergeColumnsTool`, and `gridDeleteColumnsTool`.
  - Add `import { gridAddColumnsTool, gridMergeColumnsTool, gridDeleteColumnsTool } from './grid/columnTools';` and `export { gridAddColumnsTool, gridMergeColumnsTool, gridDeleteColumnsTool };` (needed in local scope for `GRID_TOOLS`).
  - Remove now-unused imports:
    - `mergeColumns`, `deleteColumns`, `isMetadataColumn` from `../../utils/gridOperations` (keep `splitRows`, `mergeRows`)
  - Keep `type GridColumn` (still used by `gridClearTool`).
- [ ] **Do NOT touch:** `helpers.ts`, `readTools.ts`, `insertRowsTool.ts`, or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 5.
- [ ] **Coder self-check (before `attempt_completion`):**
  - [ ] No behavior, condition, entry, or public signature changed
  - [ ] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [ ] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [ ] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [ ] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
    - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 5: Extract `rowMutationTools.ts`
- [ ] Locate `gridUpdateCellTool` and `gridDeleteRowsTool` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [ ] Create `src/agent/tools/grid/rowMutationTools.ts` (~225 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { loadActiveGridState, saveActiveGridState, type ActiveGridState } from '../../../services/gridStateService';`
    - `import type { ProvenanceAnchor } from '../../../services/provenanceService';`
    - `import { revealBottomDataGrid } from './helpers';`
  - Move verbatim (with preceding JSDoc):
    - `export const gridUpdateCellTool: AgentTool`
    - `export const gridDeleteRowsTool: AgentTool`
- [ ] Update `src/agent/tools/gridTools.ts`:
  - Remove `gridUpdateCellTool` and `gridDeleteRowsTool`.
  - Add `import { gridUpdateCellTool, gridDeleteRowsTool } from './grid/rowMutationTools';` and `export { gridUpdateCellTool, gridDeleteRowsTool };` (needed in local scope for `GRID_TOOLS`).
  - Remove now-unused import: `import type { ProvenanceAnchor } from '../../services/provenanceService';`.
  - Keep `loadActiveGridState`, `saveActiveGridState`, `type GridColumn`, `type ActiveGridState`, `splitRows`, `mergeRows`, and `revealBottomDataGrid`.
- [ ] **Do NOT touch:** `helpers.ts`, `readTools.ts`, `insertRowsTool.ts`, `columnTools.ts`, or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 6.
- [ ] **Coder self-check (before `attempt_completion`):**
  - [ ] No behavior, condition, entry, or public signature changed
  - [ ] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [ ] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [ ] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [ ] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
    - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 6: Extract `tableTransformTools.ts`
- [ ] Locate `gridClearTool`, `gridSplitRowsTool`, and `gridMergeRowsTool` in `src/agent/tools/gridTools.ts` via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts`.
- [ ] Create `src/agent/tools/grid/tableTransformTools.ts` (~355 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { loadActiveGridState, saveActiveGridState, type GridColumn, type ActiveGridState } from '../../../services/gridStateService';`
    - `import { splitRows, mergeRows } from '../../../utils/gridOperations';`
    - `import { revealBottomDataGrid } from './helpers';`
  - Move verbatim (with preceding JSDoc):
    - `export const gridClearTool: AgentTool`
    - `export const gridSplitRowsTool: AgentTool`
    - `export const gridMergeRowsTool: AgentTool`
- [ ] Update `src/agent/tools/gridTools.ts`:
  - Remove `gridClearTool`, `gridSplitRowsTool`, and `gridMergeRowsTool`.
  - Add `import { gridClearTool, gridSplitRowsTool, gridMergeRowsTool } from './grid/tableTransformTools';` and `export { gridClearTool, gridSplitRowsTool, gridMergeRowsTool };` (needed in local scope for `GRID_TOOLS`).
  - Remove now-unused imports:
    - `import { loadActiveGridState, saveActiveGridState, type GridColumn, type ActiveGridState } from '../../services/gridStateService';`
    - `import { splitRows, mergeRows } from '../../utils/gridOperations';`
    - `import { revealBottomDataGrid } from './grid/helpers';`
- [ ] **Do NOT touch:** `helpers.ts`, `readTools.ts`, `insertRowsTool.ts`, `columnTools.ts`, `rowMutationTools.ts`, or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT start Phase 7.
- [ ] **Coder self-check (before `attempt_completion`):**
  - [ ] No behavior, condition, entry, or public signature changed
  - [ ] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [ ] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [ ] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [ ] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
    - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

### Phase 7: Create `index.ts` & Collapse `gridTools.ts` to Thin Facade
- [ ] Confirm via `grep -nE "^(export |function |type )" src/agent/tools/gridTools.ts` that only `GRID_TOOLS` remains defined in `src/agent/tools/gridTools.ts`.
- [ ] Create `src/agent/tools/grid/index.ts` (~35 lines):
  - Imports:
    - `import type { AgentTool } from '../registry';`
    - `import { extractStructuredRowsTool } from '../structuredExtractionTool';`
    - `import { gridGetSchemaTool, gridGetRowsTool } from './readTools';`
    - `import { gridInsertRowsTool } from './insertRowsTool';`
    - `import { gridAddColumnsTool, gridMergeColumnsTool, gridDeleteColumnsTool } from './columnTools';`
    - `import { gridUpdateCellTool, gridDeleteRowsTool } from './rowMutationTools';`
    - `import { gridClearTool, gridSplitRowsTool, gridMergeRowsTool } from './tableTransformTools';`
  - Move verbatim (with preceding JSDoc): `export const GRID_TOOLS: AgentTool[]` preserving the exact 12-element order from Section 1.
- [ ] Replace `src/agent/tools/gridTools.ts` body with a pure re-export facade (keep top file JSDoc comment, remove all local imports and runtime code):
  ```ts
  export {
    buildRejectedSummary,
    extractStructuredRowsTool,
    REJECTED_DIAGNOSTICS_CAP,
  } from './structuredExtractionTool';
  export { gridGetRowsTool, gridGetSchemaTool } from './grid/readTools';
  export { gridInsertRowsTool } from './grid/insertRowsTool';
  export {
    gridAddColumnsTool,
    gridDeleteColumnsTool,
    gridMergeColumnsTool,
  } from './grid/columnTools';
  export {
    gridDeleteRowsTool,
    gridUpdateCellTool,
  } from './grid/rowMutationTools';
  export {
    gridClearTool,
    gridMergeRowsTool,
    gridSplitRowsTool,
  } from './grid/tableTransformTools';
  export { GRID_TOOLS } from './grid';
  ```
- [ ] **Do NOT touch:** `helpers.ts`, `readTools.ts`, `insertRowsTool.ts`, `columnTools.ts`, `rowMutationTools.ts`, `tableTransformTools.ts`, or any external files. Do NOT edit `docs/prompts/split-plan.md` checkboxes or run `git commit`. Do NOT run Section 5 cleanup/deletion in this phase.
- [ ] **Coder self-check (before `attempt_completion`):**
  - [ ] No behavior, condition, entry, or public signature changed
  - [ ] Only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*` were edited (and all required imports are present in the new file)
  - [ ] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build`
  - [ ] Verify no circular imports were introduced and stop via `attempt_completion` (do NOT commit or edit checkboxes)
- [ ] **Dispatcher gate (after `attempt_completion`):**
  - [x] Inspect `git status`, `git diff --stat`, and `git diff` to confirm scope and zero external caller edits
    - [x] Mark this phase `[x]` in `docs/prompts/split-plan.md` and commit with a Conventional Commit `refactor:` message (imperative subject + brief body) before next phase

---

## 5. Final Facade Verification & Cleanup Checklist

- [ ] Confirm `src/agent/tools/gridTools.ts` is only a clean re-export facade matching Section 1 verbatim (all 15 public exports, no runtime logic, no leftover state, no internal helper re-exports).
- [ ] Confirm zero external caller files were modified (`git diff --stat` against the pre-refactor commit shows only `src/agent/tools/gridTools.ts` and `src/agent/tools/grid/*`).
- [ ] Confirm `src/agent/tools/grid/` imports form a strict acyclic DAG (with `import type` for `../registry`) and `tests/coreBoundary.test.ts` passes.
- [ ] Run `npm run format:check && npm run lint && npm run typecheck && npm test && npm run build` and verify all pass.
- [ ] Delete `docs/prompts/split-plan.md` after final diff review (or keep only if requested).
- [ ] Report the existing quirks noted in Section 3 item 6 in the final summary without fixing them.