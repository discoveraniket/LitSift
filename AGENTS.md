# Agent Instructions

LitSift is a React/TypeScript research workbench for paper discovery, triage, reading, structured extraction, and AI-assisted synthesis. Browser entrypoint: `src/main.tsx`; root layout: `src/App.tsx`.

## Commands

```bash
npm ci
npm run dev
npm run format              # Biome write
npm run format:check        # CI step 1
npm run lint                # CI step 2 (Biome)
npm run typecheck           # CI step 3 (tsconfig.tools.json only)
npm test                    # CI step 4 (Vitest, node env)
npm run test:e2e            # CI step 5 (Playwright on 127.0.0.1:4173)
npm run build               # CI step 6 (tsc -b for src/ + vite build)
```

Target a single unit test with `npm test -- tests/<file>.test.ts` or `npm test -- -t "test name"`. Run `npx playwright install chromium` once before E2E tests.

- **Node.js ≥ 20.** Formatting/linting uses **Biome** (`biome.json`: 2 spaces, single quotes, LF, `organizeImports: false`), not ESLint/Prettier.
- `npm run typecheck` covers `vite.config.ts`, `scripts/`, `playwright.config.ts`, `tests/e2e/`, and `src/vite-env.d.ts` — **`src/` is typechecked by `npm run build` (`tsc -b`)**.
- Vitest runs in the `node` environment (no jsdom).
- Copy `.env.example` to `.env.local` only when testing model providers. Never commit `.env.local`, API keys, PDFs, user workspaces, or generated artifacts.

## Architecture

- `src/components/`: UI for the workbench, ingestion, reader, grid, chat, and settings.
- `src/shell/`: pure shell specs (badges, menus, navigation, status bar, tabs).
- `src/agent/`: agent loop, strategies, tools, extraction, and telemetry.
- `src/prompts/`: prompt registry, system prompts, and extraction prompts.
- `src/services/`: persistence, providers, PDF/open-access handling, provenance, and domain services.
- `src/hooks/`: stateful workbench, workspace, chat, and grid behavior.
- `src/utils/`: deterministic parsing, export, formatting, and data transformation helpers.
- `src/types/`: shared TypeScript contracts.

## Guardrails

- Audit before editing, preserve Vite/Render entrypoints, and keep structural refactors separate from behavior changes.
- Respect the boundaries enforced by `tests/coreBoundary.test.ts` (`services`/`agent`/`hooks` never import `components`; pure shell presenters never import `services`; `src/shell` stays free of React/icons/`workbench-ui`/hex classes; migrated menus use `@discoveraniket/workbench-ui`; no legacy event/maximize tokens).
- Keep provider calls and browser-only APIs behind testable boundaries. Unit tests must mock providers and need no credentials or network; use isolated OPFS fixtures for browser smoke tests.
- Do not change workspace persistence formats (`.litsift/state.json`) or model payloads without an explicit migration plan.
- Use `--vs-*` theme tokens instead of hardcoded `#rrggbb` or `text-white`/`bg-black`/`bg-white` (`--vs-fg-on-accent` for text on solid colored buttons). Theme state lives in `src/utils/themeManager.ts`; tokens come from `@discoveraniket/workbench-ui/theme.css`.
- Memoize `items` passed to `@discoveraniket/workbench-ui`'s `TabBar`, and keep `onDirtyChange` callbacks stable (or ref-backed) with no-op bailouts in `setOpenTabs` to prevent `Maximum update depth exceeded` loops.
- After code changes, run `format:check`, `lint`, `typecheck`, `test`, and `build` (plus `test:e2e` for UI/shell changes). Do not fabricate features, test results, metrics, or deployment claims.

## Docs

- `docs/ARCHITECTURE.md` — system overview and layer responsibilities
- `docs/DATA_MODEL.md` — workspace, paper, and `.litsift/state.json` contracts
- `docs/AGENT_SYSTEM.md` — agent loop, strategies, and tool runtime
- `docs/TOOL_DEVELOPMENT_GUIDE.md` — schema and error conventions for adding tools
- `docs/TESTING.md` — test layers and verification strategy
- `docs/DEPLOYMENT.md` — Render static-site config and environment variables
