# LitSift2 Product Specification

## 1. Product Summary
LitSift2 is a modern, high-performance research literature screening and synthesis workbench. It provides researchers with an interactive tabular literature review environment, integrated continuous PDF inspection, local-first IndexedDB persistence, KaTeX math rendering, and AI-assisted screening capabilities.

---

## 2. Target Users
- Academic researchers, postdocs, and graduate students conducting systematic reviews or meta-analyses.
- R&D scientists synthesizing large corpora of technical papers.
- Independent scholars needing an offline-first, high-density literature evaluation tool.

---

## 3. Core Tech Stack & Architecture Invariants
- **UI Framework**: React 19 (`react`, `react-dom`)
- **Language**: TypeScript 5.7+ (strict typing, no loose `any` fallbacks)
- **Bundler & Dev Server**: Vite 6 (`vite`, `@vitejs/plugin-react`)
- **Styling**: Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`)
- **Tabular Engine**: TanStack Table v8 (`@tanstack/react-table`)
- **Document Viewing**: PDF.js (`pdfjs-dist`) with `IntersectionObserver` virtualization (strictly for visual rendering)
- **PDF Text & LLM Context Extraction**: PyMuPDF4LLM via a local companion helper (`127.0.0.1:8765`), launched on-demand via a 1-click custom URL protocol (`litsift://start-helper`), with general-purpose text cleanup and page provenance preservation.
- **Multimodal Raw PDF Ingestion (Frontier Models)**: Google Gemini models directly ingest root PDFs via `inlineData` Base64 transfer without requiring prior markdown conversion or generating disk artifacts. Root PDFs remain strictly PDF-only unless companion markdown is explicitly requested.
- **Explorer Triage State Coherence**: Workspace papers are classified into 4 synchronized triage states (`pending`, `done`, `review`, `deleted`). Extraction tools (`extract_structured_rows`) automatically advance papers to `done` strictly on `'clean'` extractions (1+ valid rows inserted/matched and 0 rows quarantined), or `review` on `'partial'`, `'blocked_by_schema'`, `'empty'`, or `'failed'` outcomes, updating UI accordions in real time across both frontier and local models.
- **Abstract-Only Paper Handling**: When online lookup yields an abstract without full text, retain it and offer user-triggered local PDF extraction that adds non-duplicate extracted text.
- **On-Demand LLM Context**: Locally extracted PDF Markdown remains the human-readable source; generate a separate page-aware semantic LLM context lazily for the reader's LLM view and agent requests.
- **Markdown & Math Pipeline**: Unified AST pipeline (`react-markdown`, `remark-gfm`, `remark-math`, `rehype-raw`, `rehype-sanitize`, `rehype-katex`) + KaTeX (`katex`, `@types/katex`) with sanitized HTML support (`<table>` spans, `<details>`, `<small>`).
- **Persistence**: Dexie.js v4 (clean local-first container) + File System Access API

---

## 4. Modular Domain Specifications
Detailed functional specifications and invariant models are modularized by domain. Coding agents should load only the relevant domain spec for their active task:

1. [`docs/specs/01-workspace-storage.md`](docs/specs/01-workspace-storage.md): Tri-format storage, root PDF organization, File System Access API.
2. [`docs/specs/02-reader-pdf.md`](docs/specs/02-reader-pdf.md): Markdown & continuous PDF viewer, selectable text layer, table of contents.
3. [`docs/specs/03-data-grid.md`](docs/specs/03-data-grid.md): TanStack Table v8 bottom panel grid, cell editing, column management.
4. [`docs/specs/04-agent-pipeline.md`](docs/specs/04-agent-pipeline.md): LLM provider abstraction, NVIDIA NIM proxy, streaming telemetry, tool registry.
5. [`docs/specs/05-ui-layout.md`](docs/specs/05-ui-layout.md): VS Code dark theme, full-width bottom panel, non-destructive font scaling.
6. [`docs/specs/06-collaborative-artifacts.md`](docs/specs/06-collaborative-artifacts.md): In-app file/folder lifecycle, right-click context actions, editable document canvas, human-agent co-authoring.

---

## 5. Explicit Out-of-Scope (MVP)
- Premature database schema enforcement (Dexie database is kept in a clean blank state until custom schema is provided).
- Multi-user collaboration with cloud backend sync (PostgreSQL/Supabase) — deferred to post-MVP.
- Paid external bibliographic API integrations (Crossref, Semantic Scholar, OpenAlex).

---

## 6. Historical Archive
- Complete 55-story narrative archive: [`docs/specs/archive/historical-user-stories-phases-1-to-55.md`](docs/specs/archive/historical-user-stories-phases-1-to-55.md).
