# Contributing

> Contribution standards for code, documentation, and product changes.

## Before starting

- Read `AGENTS.md`.
- Check the existing issues or task context.
- Inspect the relevant architecture and service boundaries.
- Avoid changing persistence formats without a migration plan.

## Development setup

```bash
npm ci
npm run dev
```

## Change guidelines

- Keep behavior changes separate from broad structural refactors.
- Prefer small, reviewable commits.
- Preserve provider and browser boundaries.
- Keep deterministic logic testable.
- Do not commit secrets, PDFs, user workspaces, or generated artifacts.
- Keep accessibility behavior explicit.
- Update documentation when user workflows change.

## Code style & architecture boundaries

- TypeScript and React conventions; formatting and linting use **Biome** (`biome.json`: 2 spaces, single quotes, LF, `organizeImports: false`).
- Respect architectural boundaries enforced by `tests/coreBoundary.test.ts` (`services`/`agent`/`hooks` never import `components`; pure shell presenters never import `services`; `src/shell/` stays free of React, icons, `workbench-ui`, and hex classes; migrated menus use `@discoveraniket/workbench-ui`).
- Use `--vs-*` theme tokens from `@discoveraniket/workbench-ui/theme.css` (`--vs-fg-on-accent` on solid accent buttons; theme state lives in `src/utils/themeManager.ts`) instead of hardcoded hex or `text-white`/`bg-black`/`bg-white` classes.
- Memoize `items` passed to `@discoveraniket/workbench-ui`'s `TabBar` and keep `onDirtyChange` callbacks stable (or ref-backed) with no-op bailouts in `setOpenTabs` to prevent `Maximum update depth exceeded` loops.
- Explicit types at domain boundaries, reusable services for external integrations, and clear error handling for async workflows.

## Testing requirements

Exact CI order (see [TESTING.md](TESTING.md) for details; note `npm run typecheck` checks `tsconfig.tools.json` only, while `npm run build` runs `tsc -b` on `src/`):

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium   # once locally, before test:e2e
npm run test:e2e                  # required for UI/shell changes
npm run build
```

## Commit guidance

- Use clear imperative commit messages.
- Keep one logical change per commit.
- Mention tests or verification in the pull request.

## Pull requests

- Explain the user or engineering problem.
- Summarize the implementation.
- Include screenshots for UI changes.
- List tests run.
- Call out provider, persistence, or migration impact.

## Review checklist

- [ ] No credentials or local artifacts are included.
- [ ] Theme uses `--vs-*` tokens and `tests/coreBoundary.test.ts` passes.
- [ ] Tests cover new deterministic behavior (plus `npm run test:e2e` for UI/shell changes).
- [ ] Accessibility is considered.
- [ ] Documentation is updated.
- [ ] `format:check`, `lint`, `typecheck`, `test`, and `build` pass.
