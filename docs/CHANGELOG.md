# Changelog

All notable changes to LitSift should be documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases should follow Semantic Versioning where versioned releases are introduced.

## [Unreleased]

### Added

- Light/Dark theme toggle powered by `--vs-*` tokens (`src/utils/themeManager.ts`) and `@discoveraniket/workbench-ui/theme.css` (`--vs-fg-on-accent` for solid accent buttons).
- Immutable companion Markdown forking (`markdownForkService.ts`, `<originBase>_edit_<n>.md` + optional `_assets/`) and auto-staged standalone Markdown context.
- Playwright Chromium E2E smoke tests (`tests/e2e/shell-smoke.spec.ts`, `tests/e2e/workspace-reader.spec.ts`) using isolated OPFS fixtures.

### Changed

- Upgraded `@discoveraniket/workbench-ui` to `^0.6.0` and migrated shell state (`workbenchStateReducer`, `isPrimarySideBarVisible`), theme management (`useWorkbenchTheme`, `resolveTheme`, `applyWorkbenchTheme`, with Dark / Light / System and pre-paint script), `FloatingSurface` (removing `FloatingMenu.tsx`, `floatingPosition.ts`, and `tests/floatingPosition.test.ts`), and remaining `ActionButton` controls (including `ref`-forwarded `ChatHeader` history button and `BottomPanel` close button).
- Consolidated layout persistence to `workbenchLayout` as the single source of truth (removed dead `primaryWidth`/`secondaryWidth`/`panelHeight` and stopped persisting `maximizedPane`).
- Updated `AGENTS.md` and `docs/` reference documentation to match current source contracts, CI order, and verified known issues/smells.

### Fixed

- Fixed infinite update loop when opening Markdown files by stabilizing `TabBar` / `onDirtyChange` callbacks.

## Release template

### Added

- New user-facing features.
- New integrations or providers.

### Changed

- Behavior changes.
- Configuration changes.

### Fixed

- Bug fixes.
- Reliability and compatibility fixes.

### Deprecated

- Features or APIs scheduled for removal.

### Removed

- Removed features or integrations.

### Security

- Security fixes and dependency updates.

## Release checklist

- [ ] Update the version if applicable.
- [ ] Summarize user-visible changes.
- [ ] Record migration notes.
- [ ] Run `format:check`, `lint`, `typecheck`, `test`, `test:e2e`, and `build`.
- [ ] Link relevant issues or pull requests.
