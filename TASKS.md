# LitSift2 Implementation Checklist

## Phase 1: Project Rebranding & Scaffolding Cleanup
- [x] Task 1.1: Rebrand package metadata and HTML shell (`package.json`, `index.html`, favicon).
- [x] Task 1.2: Rebrand brand components and UI text (`DialecticLogo.tsx` -> `LitSiftLogo.tsx`, references in `TitleBar.tsx`, `WelcomePage.tsx`, `ActivityBar.tsx`).
- [x] Task 1.3: Update service prompts, telemetry, and storage keys (`geminiService.ts`, `useChat.ts`, `useAgent.ts`, `agent.ts`).

## Phase 2: Tech Stack Dependencies & Build Tooling
- [x] Task 2.1: Install TanStack Table v8 (`@tanstack/react-table`) with React 19 compatibility.
- [x] Task 2.2: Install Dexie.js v4 (`dexie`, `dexie-react-hooks`).
- [x] Task 2.3: Install PDF.js (`pdfjs-dist`) and configure Vite 6 worker resolution.
- [x] Task 2.4: Verify KaTeX, Tailwind CSS v4, TypeScript 5.7+, and Vite 6 configuration.

## Phase 3: Core UI Integration & Execution Verification
- [x] Task 3.1: Initialize Dexie.js v4 database service (`src/services/db.ts`) with core schema.
- [x] Task 3.2: Create baseline TanStack Table Literature Grid component (`src/components/grid/LiteratureGrid.tsx`).
- [x] Task 3.3: Wire the Literature Table and Dexie integration into the workbench layout.
- [x] Task 3.4: Verify complete build (`tsc -b && vite build`) and confirm UI runs smoothly on dev server.

## Phase 4: Real Data Operations & Clean Slate
- [x] Task 4.1: Purge automatic sample seeding and placeholder references (`App.tsx`, `db.ts`, `FolderModal.tsx`).
- [x] Task 4.2: Implement Real Paper Input & Batch Import (Add Paper modal, JSON/CSV paper importer, and Clear Library action).
- [x] Task 4.3: Verify complete build (`tsc -b && vite build`) and test clean real-data ingestion workflow.

## Phase 5: Full-Width Bottom Panel & Blank Slate
- [x] Task 5.1: Reset Dexie database (`src/services/db.ts`) to a clean blank state and reset EditorArea initial tabs to Welcome page.
- [x] Task 5.2: Refactor `App.tsx` layout so `BottomPanel` spans the full bottom width of the viewport underneath the sidebars and editor area.
- [x] Task 5.3: Verify layout rendering, panel toggles, resizers, and build (`tsc -b && vite build`).

## Phase 6: Bottom Panel Header Consolidation & Multi-Tab Filtered Grid
- [x] Task 6.1: Consolidate `BottomPanel` header into a unified single-row compact header bar (`h-[30px]`) with tab switcher (`Output / Telemetry` and `Filtered Grid`) and window controls.
- [x] Task 6.2: Create `FilteredDataGridPlaceholder` component for the bottom panel with clean UI scaffolding ready for future filtered data.
- [x] Task 6.3: Refactor `AgentTelemetryConsole` to remove the redundant utility bar and connect actions (filter level, copy, clear) to the unified `BottomPanel` header.
- [x] Task 6.4: Verify complete build (`tsc -b && vite build`), tab switching, responsive spacing, and dev server rendering.

## Phase 7: VS Code Bottom Panel Styling & Full-Width Rounded Box Realignment
- [x] Task 7.1: Style `BottomPanel` as a full-width rounded card container (`rounded-lg border border-[#2b2b2b] mx-1 mb-1`) and add a horizontal resize sash above it featuring a centered horizontal triple-dot (`···`) cursor handle.
- [x] Task 7.2: Implement authentic VS Code tab styling in `BottomPanel.tsx` (title case: `Output`, `Filtered Grid`, no tab icons, rounded dark grey pill for active tab, flat subdued text for inactive tabs) and clean icon-only controls on the right (Option B) that collapse into a `...` (More Actions) popup menu when space is constrained.
- [x] Task 7.3: Unify background color theme across Left Sidebar (`PrimarySideBar`), Right Sidebar (`SecondarySideBar`), Bottom Panel (`BottomPanel`), Editor Area container, and Status Bar (`StatusBar`) to `#181818`.
- [x] Task 7.4: Verify layout rendering, horizontal sash resize drag, tab switching, and complete build (`tsc -b && vite build`).

## Phase 8: Bottom Panel Visual Refinements & Uniform Spacing
- [x] Task 8.1: Make inter-panel gutters and outer window margins uniformly 4px (`px-1`, `pt-1`, `pb-1`, `h-[4px]` sash) so the bottom panel spacing matches the sidebars and screen edges.
- [x] Task 8.2: Remove the internal dividing line (`border-b border-[#2b2b2b]`) beneath the tab row in `BottomPanel.tsx`.
- [x] Task 8.3: Verify visual uniformity, seamless body flow, and complete build (`tsc -b && vite build`).

## Phase 9: Git Repository Initialization & Initial Commit
- [x] Task 9.1: Initialize fresh git repository on `main` branch with clean `.gitignore`.
- [x] Task 9.2: Stage all project files and create the 1st initial commit for LitSift2.
- [x] Task 9.3: Verify git log and repository status.

## Phase 10: Minimal Welcome Page & Local Folder-Driven Workspace Flow
- [x] Task 10.1: Refactor `WelcomePage.tsx` into an ultra-minimal landing screen with a single, centered "Open Workspace" action button.
- [x] Task 10.2: Implement File System Access Service (`src/services/fileSystemService.ts`) to open directory picker, read/write `litsift.json`, and scan local PDFs/CSVs.
- [x] Task 10.3: Update Dexie schema (`src/services/db.ts`) and wire folder onboarding in `App.tsx` (auto-name project from folder, store directory handle, allow project renaming from UI).
- [x] Task 10.4: Verify complete build (`tsc -b && vite build`) and test selecting a folder, scanning contents, and project renaming.

## Phase 11: Decouple Extraction Grid & Paper Search Ingestion Canvas
- [x] Task 11.1: Remove `Filtered Grid` tab from `BottomPanel.tsx` and retire grid placeholder, focusing the bottom panel purely on Output / Telemetry.
- [x] Task 11.2: Align and finalize Paper Ingestion UI/UX requirements (Omnibox, compact list rows with collapsible details, batch Success/Failure groups, drag-and-drop zone, stay on search page).
- [x] Task 11.3: Implement Open Access & Bibliographic API Service (`src/services/openAccessService.ts`) to query Europe PMC / OpenAlex for keywords and resolve DOIs, PMIDs, and PMCIDs.
- [x] Task 11.4: Implement the ultra-minimal `PaperSearchCanvas.tsx` component with Omnibox, collapsible row details, batch Success/Failure grouping, and drag & drop file import.
- [x] Task 11.5: Wire `PaperSearchCanvas` into `App.tsx` and `EditorArea.tsx` when a workspace is active, test local folder streaming (`papers/`), and verify complete build (`tsc -b && vite build`).

## Phase 12: Search Page Ingestion UX Polish & Activity Bar Integration
- [x] Task 12.1: Fix empty folder auto-open logic in `App.tsx` and `fileSystemService.ts` to ensure `litsift.json` is never auto-opened and the Search & Import canvas defaults as visible.
- [x] Task 12.2: Integrate Paper Search as a dedicated top-level Activity Bar item in `App.tsx` and `PrimarySideBar.tsx` with dedicated sidebar view and canvas tab activation.
- [x] Task 12.3: Restyle and format search results in `PaperSearchCanvas.tsx` with structured abstract sections, interactive metadata badge pills (DOI, PMC, PMID, XML), and refined card typography.
- [x] Task 12.4: Verify complete build (`tsc -b && vite build`) and confirm UI behavior.

## Phase 13: Batch Selection & Multi-Paper Import Checkboxes
- [x] Task 13.1: Add selection state management, individual row checkboxes, and "Select All" checkbox in `PaperSearchCanvas.tsx` and `PaperResultCard.tsx`.
- [x] Task 13.2: Transform "Import All" button to "Import Selected (N)" action with batch execution, disabled zero-selection state, and clean entity decoding for titles.
- [x] Task 13.3: Verify complete build (`tsc -b && vite build`) and test batch selection and import flow.

## Phase 14: Tri-Format Ingestion Pipeline & Hidden Storage Architecture
- [x] Task 14.1: Implement filesystem-safe article title generator (`sanitizePaperFilename`) in `src/utils/filenameSanitizer.ts` (strips OS-forbidden chars `< > : " / \ | ? *`, collapses whitespace, truncates safely at ~100 chars, handles empty/duplicate titles).
- [x] Task 14.2: Implement programmatic JATS XML & bibliographic serializer in `src/services/paperFormatService.ts`:
  - **Human Markdown (`.md`)**: YAML frontmatter, clean typographic hierarchy, structured abstract, and pipe tables.
  - **Machine BioC JSON (`.json`)**: BioC standard passages with infons (`type: "title" | "abstract" | "intro" | "methods" | "results"`).
  - **Token-Optimized LLM Format (`.llm.txt`)**: Semantic XML envelope (`<paper>`, `<abstract>`, `<section name="...">`, `<table>`) stripped of noisy boilerplate (references, funding, affiliations) for single-paper prompt injection.
- [x] Task 14.3: Update `openAccessService.ts` to write all 3 formats simultaneously on import:
  - User folder: `papers/{title}.md` (and `papers/{title}.pdf` when available).
  - Hidden folder: `.litsift/data/{title}.json` and `.litsift/llm/{title}.llm.txt`.
- [x] Task 14.4: Verify `fileSystemService.ts` and sidebar explorer strictly hide `.litsift/` so only human-friendly `.md` and `.pdf` files are visible in the workspace tree.
- [x] Task 14.5: Verify complete build (`tsc -b && vite build`) and test tri-format writing, title-based filenames, and directory portability.






