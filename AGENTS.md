# Agent Instructions

LitSift is a React/TypeScript research workbench for paper discovery, triage, reading, structured extraction, and AI-assisted synthesis. The browser entrypoint is `src/main.tsx`; the root layout is `src/App.tsx`.

## Commands

```bash
npm ci
npm run dev
npm run build
npm run lint
npm run format
npm run format:check
npm run typecheck
npm test
npm test -- tests/filenameSanitizer.test.ts
npx playwright install chromium
npm run test:e2e
```

Use Node.js 20 or newer. Copy `.env.example` to `.env.local` only when testing model providers. Never commit `.env.local`, API keys, PDFs, user workspaces, or generated artifacts.

## Architecture

- `src/components/`: UI for the workbench, ingestion, reader, grid, chat, and settings.
- `src/agent/`: agent loop, strategies, tools, extraction, and telemetry.
- `src/services/`: persistence, providers, PDF/open-access handling, provenance, and domain services.
- `src/hooks/`: stateful workbench, workspace, chat, and grid behavior.
- `src/utils/`: deterministic parsing, export, formatting, and data transformation helpers.
- `src/types/`: shared TypeScript contracts.

## Guardrails

- Audit before editing and preserve the Vite/Render entrypoints.
- Keep provider calls and browser-only APIs behind testable boundaries.
- Do not fabricate features, test results, metrics, or deployment claims.
- Keep structural refactors separate from behavior changes.
- Do not change workspace persistence formats or model payloads without an explicit migration plan.
- Run formatting, linting, tests, and the production build after code changes.
- Use `npm test -- tests/<file>.test.ts` or `npm test -- -t "test name"` to target one test.
- Mock provider calls; use isolated OPFS fixtures for browser smoke tests rather than user workspaces.
  Unit tests must not require credentials or network access.
- See `docs/DEPLOYMENT.md` for Render and environment-variable guidance.
- Use `--vs-*` theme tokens instead of hardcoded `#rrggbb` or `text-white`/`bg-black`/`bg-white` (`--vs-fg-on-accent` for text on solid colored buttons). Run `node scripts/check-hardcoded-theme.mjs` to audit.
- Theme state lives in `src/utils/themeManager.ts`; light-theme overrides and temporary `--vs-*` tokens live in `src/index.css` (see `docs/WORKBENCH_UI_UPSTREAM.md`).
- Memoize `items` passed to `@discoveraniket/workbench-ui`'s `TabBar`, and keep `onDirtyChange` callbacks stable (or ref-backed) with no-op bailouts in `setOpenTabs` to prevent `Maximum update depth exceeded` loops.
