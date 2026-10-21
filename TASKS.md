# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–64 (293 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-64.md`](docs/tasks/archive/completed-phases-1-to-64.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–64)
All foundation, workspace storage, reader, data grid, agent pipeline, typography systems, UI navigation (`ui_navigate`), DOI-only extraction architecture, modular workbench architecture (`App.tsx` refactoring), universal data grid Undo/Redo transaction stack, workspace paper deletion with cascade cleanup, advanced grid structural operations (selection, row splitting, column merging with modal, bulleted row merging), dedicated agent structural grid tools, real-time Agent Mutation Highlighting & Visual Diffs (subtle cell/row/column visual cues, hover tooltips showing previous values, and floating Accept/Reject buttons), and Document Provenance Highlighting & Bi-directional Navigation (mandatory evidence citations, Option A hidden storage, compass navigation affordance, and 4-tier pulse-highlighting across Markdown and PDF readers) are fully implemented and verified.

---

## Current Phase: Phase 65 — Human-Agent Collaborative Artifacts & In-App File/Folder Management

Goal: Enable creating, editing, and collaboratively co-authoring project documents, notes, and artifacts with minimalist UI right-click context actions and an in-app document editor.

- [x] Task 65.1: Implement filesystem operations in `src/services/fileSystemService.ts` (`createWorkspaceFile`, `createWorkspaceFolder`, `deleteWorkspaceFileOrFolder`, `renameWorkspaceFile`) with `.txt` default for user creation and `.md` default for agent creation.
- [ ] Task 65.2: Add minimalist right-click context menu in `PrimarySideBar.tsx` for Explorer items (`New File`, `New Folder`, `Rename`, `Delete`) without cluttering header.
- [ ] Task 65.3: Build `WorkspaceDocumentEditor.tsx` in `src/components/editor/` with Live Edit / Preview single-button toggle, Split View inside `...` menu, Ctrl+S & debounced auto-save, and dirty indicator (`●`).
- [ ] Task 65.4: Implement agent collaborative tools in `src/agent/tools/workspaceTools.ts` (`workspace_create_file`, `workspace_write_file`, `workspace_append_file`, `workspace_create_folder`, `workspace_delete_file`) with real-time UI synchronization.
- [ ] Task 65.5: Wire `WorkspaceDocumentEditor` into `EditorArea.tsx`, verify human-agent co-authoring end-to-end, and run production build (`tsc -b && vite build`).

---

## Next Phase: Phase 66 — Advanced Corpus Export & Citation Formats
- Goal: Enable bulk BibTeX, RIS, and CSV export of selected corpus papers and extracted table columns.
