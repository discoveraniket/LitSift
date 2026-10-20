# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–60 (272 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-60.md`](docs/tasks/archive/completed-phases-1-to-60.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–60)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, and workspace paper deletion with cascade cleanup are fully implemented and verified.

---

## Active Phase: Ready for Next Feature
*(To begin the next phase, select from the roadmap below or define requirements.)*

- **Phase 61: Advanced Grid Structural Operations**: Granular selection, row splitting (child rows for multi-trial papers), and column merging.
- **Phase 62: Agent Mutation Highlighting**: Visual pulse and diff highlights on cells, columns, and rows updated or inserted by the AI agent.
- **Phase 63: Document Provenance Highlighting & Bi-directional Navigation**: Click cell to scroll paper reader directly to source section and highlight matching sentences/keywords in Markdown and PDF.
- **Phase 64: Advanced Corpus Export & Citation Formats**: Bulk BibTeX, RIS, and CSV export of selected corpus papers and extracted table columns.
