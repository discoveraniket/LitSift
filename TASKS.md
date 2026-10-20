# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–64 (293 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-64.md`](docs/tasks/archive/completed-phases-1-to-64.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–64)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, advanced grid structural operations (selection, row splitting, column merging with modal, bulleted row merging), dedicated agent structural grid tools, real-time Agent Mutation Highlighting & Visual Diffs (subtle cell/row/column visual cues, hover tooltips showing previous values, and floating Accept/Reject buttons), and Document Provenance Highlighting & Bi-directional Navigation (mandatory evidence citations, Option A hidden storage, compass navigation affordance, and 4-tier pulse-highlighting across Markdown and PDF readers) are fully implemented and verified.

---

## Current Phase: Phase 65 — Advanced Corpus Export & Citation Formats

Goal: Enable bulk BibTeX, RIS, and CSV export of selected corpus papers and extracted table columns.

- [ ] Task 65.1: Implement bibliographic export utility (`src/utils/citationExporter.ts`) for BibTeX (`.bib`) and Research Information Systems (`.ris`) formats from corpus metadata.
- [ ] Task 65.2: Add bulk export dialog / action in `PrimarySideBar.tsx` and `PaperSearchCanvas.tsx` for selected papers.
- [ ] Task 65.3: Enhance DataGrid export to support combined CSV + Citation metadata bundles.
- [ ] Task 65.4: Verify export fidelity with reference managers (Zotero, Mendeley) and run production build (`tsc -b && vite build`).

---

## Next Phase: Phase 66 — Human-Agent Collaborative Artifacts & Workspace File Creation
- Goal: Enable creating, editing, and collaboratively modifying documents, notes, and artifacts directly inside the workbench UI.
