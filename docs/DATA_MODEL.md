# Data Model

> Outline of the persistent and runtime data contracts used by LitSift.

## Workspace model

- Workspace identity.
- Directory handle.
- Workspace files.
- Workspace manifest.
- Active extraction target.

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

- Local workspace files.
- Workspace manifest.
- IndexedDB/Dexie.
- Browser local storage.

## Compatibility and migration

<!-- TODO: Document versioned storage keys and migration procedures. -->

## Sensitive data

- API keys.
- Local document contents.
- Workspace metadata.
- Provider responses.
