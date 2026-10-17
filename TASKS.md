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

