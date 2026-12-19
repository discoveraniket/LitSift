# Data Model

> Outline of the persistent and runtime data contracts used by LitSift.

## Workspace model

- Workspace identity.
- Directory handle.
- Workspace files.
- Workspace manifest.
- Active extraction target.
- Portable workspace-state snapshot.

## Portable workspace state

`.litsift/state.json` uses schema version 1 and stores workspace-scoped state that should travel with the selected directory:

- Active grid, including columns, rows, and provenance.
- Triage statuses.
- Chat sessions and active session ID.
- Workbench layout and editor session.
- Reader format and portable, non-secret settings.

Model preset API keys are stripped from the portable settings. Credentials remain browser-local.

## Paper model

- File base and source paths.
- PDF/Markdown relationships.
- DOI and PMID identifiers.
- Bibliographic metadata.
- Cached metadata.
- Triage status.

## Triage model

- Triage statuses.
- Change records.
- Batch actions.
- Undo/redo history.
- Manifest persistence.

## Grid model

- Active grid state.
- Columns and schema keys.
- Rows and cell values.
- Evidence/provenance values.
- Grid history transactions.

## Provenance model

- Source file.
- Quote text.
- Page or location.
- Anchor/range.
- Preview and navigation events.

## Chat and agent model

- Chat sessions.
- Timeline turns.
- Tool steps.
- Thinking segments.
- Performance metrics.
- Follow-up chips.

## Model configuration

- Provider.
- Dialect.
- Endpoint.
- Model ID.
- Preset ID.
- Thinking effort.
- Extraction target.

## Persistence locations

- Selected workspace files, including its manifest and `.litsift/state.json`.
- IndexedDB/Dexie, including workspace handles and indexed metadata.
- Browser local storage, including credentials and active application state.

## Compatibility and migration

- When `.litsift/state.json` is absent, initialization can import matching legacy browser state. Grid and settings migration requires the active browser workspace ID to match.
- If a designated CSV exists, migrated grid data is reconciled against it; provenance is retained for matching rows.
- Existing state must use a supported version. Invalid or unsupported state is not silently overwritten.
- Recovery can restore a valid snapshot from `.litsift/backups/` or explicitly reinitialize state. Up to five recovery snapshots are retained.
- Changes to the portable-state schema require a versioning and migration decision, plus tests for current, missing, malformed, and unsupported state.

## Sensitive data

- Provider API keys (browser-local; excluded from portable model presets).
- Local document contents.
- Workspace metadata.
- Provider responses.
