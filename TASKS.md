# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–65 (298 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-64.md`](docs/tasks/archive/completed-phases-1-to-64.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–65)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, advanced grid structural operations (selection, row splitting, column merging with modal, bulleted row merging), dedicated agent structural grid tools, real-time Agent Mutation Highlighting & Visual Diffs (subtle cell/row/column visual cues, hover tooltips showing previous values, and floating Accept/Reject buttons), Document Provenance Highlighting & Bi-directional Navigation (mandatory evidence citations, Option A hidden storage, compass navigation affordance, and 4-tier pulse-highlighting across Markdown and PDF readers), and Human-Agent Collaborative Artifacts & In-App File/Folder Management (minimalist right-click context menu, human `.txt` and agent `.md` defaults, `WorkspaceDocumentEditor` with Live/Preview toggle and Split View in `...` menu, debounced auto-save with `●` dirty tracking, and complete agent workspace file manipulation suite) are fully implemented and verified.

---

## Current Phase: Phase 66 — Advanced Corpus Export & Citation Formats

Goal: Enable bulk BibTeX, RIS, CSV, and Markdown export of selected corpus papers and extracted table columns.

- [ ] Task 66.1: Implement bibliographic export generator in `src/services/citationExportService.ts` producing BibTeX (`@article{...}`) and RIS format from paper metadata and manifest.
- [ ] Task 66.2: Implement tabular grid exporter in `src/services/gridExportService.ts` supporting CSV, TSV, and Markdown table output with column/row selection filtering.
- [ ] Task 66.3: Add Export modal and toolbar dropdown in `BottomPanelDataGrid.tsx` with format selection (BibTeX, RIS, CSV, Markdown) and direct download / clipboard copy.
- [ ] Task 66.4: Implement agent export tool `workspace_export_corpus` in `src/agent/tools/exportTools.ts` enabling agent-guided synthesis exports.
- [ ] Task 66.5: Verify export formats against academic standards, run end-to-end tests, and confirm production build (`tsc -b && vite build`).

---

## Next Phase: Phase 67 — Cross-Paper Synthesis & Evidence Matrix Generator
- Goal: Generate automated multi-paper comparison matrices, narrative executive summaries, and research gap identification artifacts.
