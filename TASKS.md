# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–62 (283 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-62.md`](docs/tasks/archive/completed-phases-1-to-62.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–62)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, advanced grid structural operations (selection, row splitting, column merging with modal, bulleted row merging), and dedicated agent structural grid tools (`grid_split_rows`, `grid_merge_rows`, `grid_merge_columns`, `grid_delete_columns`) are fully implemented and verified.

---

## Current Phase: Phase 63 — Agent Mutation Highlighting

Goal: Provide subtle visual cues, pulse diff highlights, and review states whenever the AI agent creates, updates, or deletes cells, columns, or rows.

- [ ] Task 63.1: Extend `gridHistoryManager` / transaction metadata with structured mutation descriptors (`affected: { rowIds: string[], columnIds: string[], type: 'insert' | 'update' | 'delete' }`).
- [ ] Task 63.2: Add reactive mutation highlight state manager / hook (`useAgentDiffHighlights.ts`) with configurable decay timer and manual dismissal.
- [ ] Task 63.3: Visual pulse / glow styling for agent-modified cells, newly inserted rows, and columns in `BottomPanelDataGrid` and `DataGridTable`.
- [ ] Task 63.4: Add "Agent Changes" review pill in the bottom panel header with one-click "Dismiss Highlights" / "Revert Agent Actions" trigger.

---

## Next Phase: Phase 64 — Document Provenance Highlighting & Bi-directional Navigation
- Goal: Click cell to scroll paper reader directly to source section and highlight matching sentences/keywords in Markdown and PDF.
