# LitSift2 Implementation Checklist

> **Historical Archive**: All completed Phases 1–65.1 (303 tasks) are archived in [`docs/tasks/archive/completed-phases-1-to-64.md`](docs/tasks/archive/completed-phases-1-to-64.md).  
> **Upcoming Roadmap**: Long-term items are tracked in [`docs/tasks/backlog.md`](docs/tasks/backlog.md).

---

## Current Status: Milestone Complete (Phases 1–65.1)
All foundation, storage, reader, grid, agent loop, typography, provenance grounding, collaborative artifacts, Citation Grounding (line-level scrolling & highlighting across PDF/Markdown), Unified Turn Performance Metrics (sub-agent token aggregation without $t/s$ drop), and Agent Extraction Priority (`extract_structured_rows`) are fully implemented and verified.

---

> **Active experiment:** Markdown grid-cell navigation uses only an LLM-provided verbatim quote, matched against the rendered Markdown and highlighted directly. This supersedes earlier Markdown sentence-expansion and fallback behavior during the experiment; PDF behavior is unchanged.

## Current Phase: Phase 66 — Advanced Corpus Export & Citation Formats

Goal: Enable bulk BibTeX, RIS, CSV, and Markdown export of selected corpus papers and extracted table columns.

- [ ] Task 66.1: Replace Markdown grid-cell navigation with the quote-only provenance experiment: require verbatim evidence, resolve and highlight the quote itself in rendered Markdown, and verify matching and failure cases. Keep PDF navigation unchanged.
- [ ] Task 66.2: Implement bibliographic export generator in `src/services/citationExportService.ts` producing BibTeX (`@article{...}`) and RIS format from paper metadata and manifest.
- [ ] Task 66.3: Implement tabular grid exporter in `src/services/gridExportService.ts` supporting CSV, TSV, and Markdown table output with column/row selection filtering.
- [ ] Task 66.4: Add Export modal and toolbar dropdown in `BottomPanelDataGrid.tsx` with format selection (BibTeX, RIS, CSV, Markdown) and direct download / clipboard copy.
- [ ] Task 66.5: Implement agent export tool `workspace_export_corpus` in `src/agent/tools/exportTools.ts` enabling agent-guided synthesis exports.
- [ ] Task 66.6: Verify export formats against academic standards, run end-to-end tests, and confirm production build (`tsc -b && vite build`).

---

## Next Phase: Phase 67 — Cross-Paper Synthesis & Evidence Matrix Generator
- Goal: Generate automated multi-paper comparison matrices, narrative executive summaries, and research gap identification artifacts.
