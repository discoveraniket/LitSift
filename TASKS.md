# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–63 (288 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-63.md`](docs/tasks/archive/completed-phases-1-to-63.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–63)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, advanced grid structural operations (selection, row splitting, column merging with modal, bulleted row merging), dedicated agent structural grid tools, and real-time Agent Mutation Highlighting & Visual Diffs (subtle cell/row/column visual cues, hover tooltips showing previous values, and floating Accept/Reject buttons) are fully implemented and verified.

---

## Current Phase: Phase 64 — Document Provenance Highlighting & Bi-directional Navigation

Goal: Click a data grid cell to smooth-scroll the active paper reader directly to its source section and highlight matching sentences/keywords in Markdown and PDF viewers.

- [ ] Task 64.1: Extend extraction cell model and row metadata to store provenance coordinates (`sectionHeading`, `charRange`, `pdfPage`, `quoteSnippet`).
- [ ] Task 64.2: Add bi-directional navigation click handler from grid cells to reader views dispatching navigation events.
- [ ] Task 64.3: Implement text query / sentence pulse highlighting in `MarkdownViewer` and `PdfReaderView`.
- [ ] Task 64.4: Add "Scroll to Source" icon affordance on active/focused grid cells and verify bi-directional navigation.

---

## Next Phase: Phase 65 — Advanced Corpus Export & Citation Formats
- Goal: Enable bulk BibTeX, RIS, and CSV export of selected corpus papers and extracted table columns.
