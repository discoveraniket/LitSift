# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–61 (278 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-61.md`](docs/tasks/archive/completed-phases-1-to-61.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–61)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, and advanced grid structural operations (selection, Option A row splitting, column merging with modal, bulleted row merging) are fully implemented and verified.

---

## Current Phase: Phase 62 — Agent Mutation Highlighting

Goal: Provide subtle visual cues, pulse diff highlights, and review states whenever the AI agent creates, updates, or deletes cells, columns, or rows.

- [ ] Task 62.1: Extend `gridHistoryManager` / transaction metadata with structured mutation descriptors (`affected: { rowIds: string[], columnIds: string[], type: 'insert' | 'update' | 'delete' }`).
- [ ] Task 62.2: Add reactive mutation highlight state manager / hook (`useAgentDiffHighlights.ts`) with configurable decay timer and manual dismissal.
- [ ] Task 62.3: Visual pulse / glow styling for agent-modified cells, newly inserted rows, and columns in `BottomPanelDataGrid` and `DataGridTable`.
- [ ] Task 62.4: Add "Agent Changes" review pill in the bottom panel header with one-click "Dismiss Highlights" / "Revert Agent Actions" trigger.

---

## Next Phase: Phase 63 — Document Provenance Highlighting & Bi-directional Navigation
- Goal: Click cell to scroll paper reader directly to source section and highlight matching sentences/keywords in Markdown and PDF.
