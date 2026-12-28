# Testing

Testing strategy, CI pipeline order, test inventory, and boundaries for LitSift.

## CI Verification Matrix

Exact step order from `.github/workflows/ci.yml`:

| Step | Command | What It Checks |
| --- | --- | --- |
| 1 | `npm run format:check` | Biome formatting (`biome.json`: 2 spaces, single quotes, LF, `organizeImports: false`) |
| 2 | `npm run lint` | Biome lint across `src`, `tests`, `vite.config.ts`, `scripts`, `vitest.config.ts`, `playwright.config.ts` |
| 3 | `npm run typecheck` | `tsc --noEmit -p tsconfig.tools.json` (**only** `vite.config.ts`, `scripts/`, `playwright.config.ts`, `tests/e2e/`, `src/vite-env.d.ts` — **not** `src/`) |
| 4 | `npm test` | Vitest (`vitest.config.ts`, `environment: 'node'`, no jsdom; 22 files in `tests/*.test.ts`) |
| 5 | `npm run test:e2e` | Playwright Chromium on `http://127.0.0.1:4173` (requires `npx playwright install --with-deps chromium`) |
| 6 | `npm run build` | `tsc -b` (typechecks `src/`) + `vite build` |

Helpful local commands:

```bash
npm test -- tests/filenameSanitizer.test.ts
npm test -- -t "test name"
npm run test:watch
npx playwright install chromium
```

## Unit Test Inventory (`tests/*.test.ts`, 22 files)

- **Architecture & build:** `coreBoundary.test.ts`, `viteRevealPlugin.test.ts`
- **Workspace & persistence:** `workspaceStateService.test.ts`, `workspaceReconciliation.test.ts`, `workspaceAccessService.test.ts`, `workspaceRegistryService.test.ts`, `workspaceDeletionService.test.ts`, `fileDeletionLifecycle.test.ts`, `markdownForkUtils.test.ts`
- **Agent, context & providers:** `contextAndProviders.test.ts`, `documentIngestionAdapter.test.ts`, `structuredExtractionTool.test.ts`
- **Grid, parsing & export:** `gridOperations.test.ts`, `schemaAndParsing.test.ts`, `citationExport.test.ts`, `filenameSanitizer.test.ts`, `pdfTextExtractor.test.ts`, `markdownMathRendering.test.ts`
- **Shell & UI helpers:** `shellContributions.test.ts`, `shellServices.test.ts`, `floatingPosition.test.ts`, `workspaceShortcuts.test.ts`

Use `tests/helpers/memoryStorage.ts` (`createMemoryStorage()`) when stubbing `localStorage` in Node-environment unit tests.

## Architectural Boundary Tests (`tests/coreBoundary.test.ts`)

Five automated assertions enforce repo structure on every `npm test` run:
1. `src/services`, `src/agent`, and `src/hooks` never import `src/components`.
2. Pure shell presenters (`TitleBar`, `ActivityBar`, `EditorTabBar`, `WorkbenchTiles`, `StatusBar`) never import `src/services`.
3. Legacy ad-hoc workbench event strings and dual maximize flags stay removed from `src/`.
4. `src/shell/` stays pure (no `react`, `lucide-react`, `@discoveraniket/workbench-ui`, `src/components`, or Tailwind hex color classes).
5. Migrated menus route through `@discoveraniket/workbench-ui` (no raw `role="menuitem"` or `role="menuitemcheckbox"`).

## Playwright E2E Smoke Suite (`tests/e2e/`)

`playwright.config.ts` starts Vite on `127.0.0.1:4173` automatically (`reuseExistingServer: !process.env.CI`). Both specs abort `https://**/*` requests and require no API keys or real user folders:
- `shell-smoke.spec.ts` — workbench shell layout toggles, application menu, Activity Bar switching, maximize exclusivity, and shortcuts.
- `workspace-reader.spec.ts` — isolated Origin Private File System (OPFS) workspace with mocked `window.showDirectoryPicker`, Markdown reader, split view, and raw Markdown toggle.

## Test Boundaries

- Never require live API keys, paid endpoints, or external network access in unit or E2E tests.
- Mock provider transports and browser-only APIs behind clean boundaries.
- Never use real user workspaces as test fixtures; use isolated OPFS directories for browser tests.

## Known Test Gaps

- HTTP transport mock tests for `geminiService.ts` and `openAiCompatibleService.ts` (streaming SSE, 429 retry, and `response_format` downgrade paths) are not yet covered directly in `tests/` (`contextAndProviders.test.ts` covers budget/capability logic).
- `npm run typecheck` does not check `tests/*.test.ts` (`tsconfig.tools.json` includes `tests/e2e/**/*.ts` only).
