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

## Phase 15: Minimalist Academic Paper Reader & Multi-Representation Switcher
- [x] Task 15.1: Create frontmatter parser and format detection utility (`src/utils/paperReaderUtils.ts`) to extract YAML metadata, detect available formats (`.md`, `.pdf`, `.json`, `.llm.txt`), and prepare clean sections.
- [x] Task 15.2: Implement distraction-free academic Markdown reader canvas (`src/components/reader/MarkdownReaderView.tsx`) with restrained metadata header, KaTeX formula rendering, styled abstract callouts, and pipe tables.
- [x] Task 15.3: Implement the multi-format view container (`src/components/reader/PaperReaderContainer.tsx`) with a minimalist segmented format switcher pill (`[ Reading | PDF | LLM Context | JSON | Source ]`).
- [x] Task 15.4: Implement integrated PDF viewing (`src/components/reader/PdfReaderView.tsx`) using `pdfjs-dist` and raw/LLM/JSON code view (`src/components/reader/CodeTextView.tsx`).
- [x] Task 15.5: Wire `PaperReaderContainer` into `EditorArea.tsx` when a `.md` or `.pdf` file is opened, preserving clean separation between reading and future interaction.
- [x] Task 15.6: Verify complete build (`tsc -b && vite build`) and confirm distraction-free reading and format switching.

## Phase 16: Central Paper Reader UI/UX Polish & Semantic Typography
- [x] Task 16.1: Deduplicate reader title & metadata at the source generation level in `paperFormatService.ts` (keeping parser clean).
- [x] Task 16.2: Fix `abstractParser.ts` false positive section matches on ordinary prose verbs (e.g. "results in", "method for").
- [x] Task 16.3: Extract corresponding author metadata from JATS XML (`jatsParser.ts`), update formats, and highlight corresponding authors in `MarkdownReaderView.tsx`.
- [x] Task 16.4: Implement unicolor section headings (`## `, `### `) matching app theme in `markdownRenderer.tsx` with refined typography, left-accent border, and balanced vertical spacing.
- [x] Task 16.5: Enhance reading typography, contrast, spacing, italic & markdown link parsing, and add reading preferences bar (font size scaling, serif/sans toggle, column width) in `MarkdownReaderView.tsx`.
- [x] Task 16.6: Verify complete build (`tsc -b && vite build`), test with live Open Access papers, and verify UI rendering.

## Phase 17: Workspace Session State & Tab Persistence
- [x] Task 17.1: Create session state manager utility (`src/utils/sessionManager.ts`) defining `WorkspaceSessionState` interface, localStorage keys, and save/load/clear helper functions.
- [x] Task 17.2: Wire automatic debounced session synchronization in `App.tsx` saving `openTabs`, `activeTabId`, `activeActivityItem`, and sidebar/panel dimensions on changes.
- [x] Task 17.3: Implement intelligent session rehydration in `restoreLastWorkspace()` in `App.tsx`, matching open tabs to scanned files, restoring file handles and content, and preserving `activeTabId`.
- [x] Task 17.4: Persist reader format preference (`Reading`, `PDF`, `LLM Context`, `JSON`, `Source`) in `PaperReaderContainer.tsx` so user preference is remembered across reload.
- [x] Task 17.5: Verify complete build (`tsc -b && vite build`) and confirm page reload immediately restores open paper tabs, active reading view, and layout dimensions.

## Phase 18: Ultra-Compact Central Reader Layout & Unified Settings Integration
- [x] Task 18.1: Create dedicated central Settings editor page (`src/components/settings/SettingsPage.tsx`) containing Reader Typography & Display controls (Font Size: Small/Medium/Large, Font Family: Sans/Serif, Reading Column Width: Normal/Wide). Wire with `localStorage` and dispatch synchronization event when changed.
- [x] Task 18.2: Connect Settings activation to the `Settings` gear button in `ActivityBar.tsx` and wire `Settings` tab management (`{ id: 'settings', title: 'Settings' }`) in `App.tsx` and `EditorArea.tsx`.
- [x] Task 18.3: Integrate `[Txt | PDF]` view toggle and `...` (More Actions) dropdown menu directly into the Editor Tab Bar in `EditorArea.tsx` when a paper document is active.
- [x] Task 18.4: Populate `...` dropdown menu with secondary representations (`LLM Context`, `BioC JSON`, `Source`), external bibliographic links (`DOI`, `Europe PMC`, `PubMed`), and a shortcut to open the `Settings` tab. Eliminate the duplicate title bar / sub-header (Row 3) in `PaperReaderContainer.tsx`.
- [x] Task 18.5: Streamline `MarkdownReaderView.tsx`: remove the reading preferences bar (Row 4) and external link pills from the header card; retain only the subtle `[OPEN ACCESS]` badge and add interactive `[🔄 Re-fetch Article]` action badge; subscribe to settings updates for dynamic typography.
- [x] Task 18.6: Verify complete build (`tsc -b && vite build`), test vertical space gains, verify seamless switching between `Txt` and `PDF`, test secondary format access and external links in `...`, verify Settings tab controls, and test article re-fetch.

## Phase 19: Ultra-Minimal Single-Action Alternate Format Toggle
- [x] Task 19.1: Streamline Editor Tab Bar view toggle in `EditorArea.tsx` into a borderless, icon-less, non-color-coded single text button (`PDF` when viewing MD, `MD` when viewing PDF) styled consistently with the `...` button.
- [x] Task 19.2: Verify complete build (`tsc -b && vite build`) and test single-click switching between Markdown and PDF views.

## Phase 20: Original Publisher Webpage Link Integration in Reader Menu
- [x] Task 20.1: Add `publisherUrl` support to `openAccessService.ts`, `jatsParser.ts`, `paperFormatService.ts`, and `paperReaderUtils.ts`.
- [x] Task 20.2: Add "Publisher Webpage" action link alongside DOI, PMID, and PMC in the Editor Tab Bar `...` menu in `EditorArea.tsx`.
- [x] Task 20.3: Verify complete build (`tsc -b && vite build`) and test publisher link opening.

## Phase 21: Frictionless PDF Acquisition, Auto-Download & Attachment Workflow
- [x] Task 21.1: Implement `downloadPaperPdfToWorkspace(workspaceDirHandle, paperOrMetadata)` utility in `openAccessService.ts` to fetch OA PDF (via Europe PMC, Unpaywall, etc.) and save to `papers/{title}.pdf`. Log all step telemetry to `agentLogger` (Output panel).
- [x] Task 21.2: Create `PdfAcquisitionCanvas.tsx` (rendered in PDF view when no PDF is attached or during auto-download) with auto-download progress, paywall alert with publisher webpage redirect, and drag-and-drop / file picker attachment zone.
- [x] Task 21.3: Update Editor Tab Bar in `EditorArea.tsx` to render `+PDF` when no PDF is attached (and `MD` when in PDF, or `PDF` when attached). When `+PDF` is clicked, switch to PDF view and trigger immediate background auto-download.
- [x] Task 21.4: Add "Attach Local PDF..." action to the `...` (More Actions) menu in `EditorArea.tsx` allowing direct file upload from anywhere.
- [x] Task 21.5: Verify complete build (`tsc -b && vite build`) and test full flow (auto-download OA PDF, telemetry logging in bottom panel Output, paywalled publisher fallback, and local PDF drag-and-drop attachment).

## Phase 22: Minimal PDF Acquisition Modal
- [x] Task 22.1: Convert `PdfAcquisitionCanvas.tsx` into a minimal modal dialog component (`src/components/reader/PdfAcquisitionModal.tsx`) with a compact dialog card, backdrop overlay, dismiss button, auto-download progress, paywall alert with publisher webpage redirect, and drag-and-drop / file picker zone.
- [x] Task 22.2: Integrate `PdfAcquisitionModal` into `PaperReaderContainer.tsx` and `EditorArea.tsx` as an overlay modal that opens when `+PDF` is clicked, when PDF auto-download is restricted, or when local attachment is requested.
- [x] Task 22.3: Keep the background reading canvas visible underneath the modal, and automatically dismiss the modal upon successful PDF acquisition while switching to the PDF viewer.
- [x] Task 22.4: Verify complete build (`tsc -b && vite build`) and test modal open, auto-download, paywall fallback, local attachment, and dismiss behaviors.

## Phase 23: Inline Collapsible Table of Contents & Bottom-Anchored Sidebar Panels
- [x] Task 23.1: Implement Markdown heading extractor utility (`src/utils/tocParser.ts`) that parses `H2` and `H3` headings into structured TOC items with hierarchical levels, sanitized labels, and anchor slugs.
- [x] Task 23.2: Re-architect `PrimarySideBar.tsx` layout to anchor Outline and Timeline accordion sections to the bottom (`flex-shrink-0 border-t border-[#2b2b2b]`), giving the Workspace File Explorer the full scrollable flex vertical area.
- [x] Task 23.3: Implement the inline collapsible Table of Contents in `PrimarySideBar.tsx` beneath active `.md` files with single-file auto-collapse accordion logic, tree guideline styling, and click-to-scroll dispatch.
- [x] Task 23.4: Add anchor ID tagging and scroll spy tracking in `MarkdownReaderView.tsx` (using `IntersectionObserver`) to broadcast the active section and smoothly scroll to target sections upon TOC clicks.
- [x] Task 23.5: Verify complete build (`tsc -b && vite build`) and test full flow (clicking `.md` expands inline TOC, clicking another file auto-collapses, clicking sections scrolls reader smoothly, reading scrolls updates TOC section highlight, and Outline/Timeline stay anchored to bottom).

## Phase 24: Continuous Academic PDF Inspection & Selectable Text Layer
- [x] Task 24.1: Architect continuous multi-page PDF rendering engine in `src/components/reader/PdfReaderView.tsx` with lazy rendering/intersection observer for visible pages.
- [x] Task 24.2: Integrate selectable and copyable text layer overlay (`pdfjsLib.TextLayer` & `page.getTextContent()`) matching page canvas coordinates for academic citation copying.
- [x] Task 24.3: Implement responsive sizing and zoom controls ("Fit to Width", "Fit to Page", and stepped zoom) with smooth scaling.
- [x] Task 24.4: Streamline PDF reader interface by replacing the static 37px top toolbar with an ultra-minimal floating reader control bar (page indicator, jump to page, zoom, fit width/page, open in external tab).
- [x] Task 24.5: Extract native PDF document outline bookmarks (`pdfDoc.getOutline()`) and connect them to the Left Panel Table of Contents / Outline accordion for structured section navigation.
- [x] Task 24.6: Verify complete build (`tsc -b && vite build`) and confirm smooth multi-page scrolling, crisp text selection/copying, responsive zoom, floating toolbar interaction, and PDF outline navigation.

## Phase 25: Reader UX Refinements & Companion Rehydration
- [x] Task 25.1: Prevent PDF Acquisition Modal from auto-opening on PDF tab click in `PaperReaderContainer.tsx`, and make PDF disk file resolution resilient across `papers/` and workspace root folders.
- [x] Task 25.2: Merge "Fit to Width" and "Fit to Page" into a single smart toggle button with dynamic icon and tooltip in `PdfFloatingControls.tsx`.
- [x] Task 25.3: Move native browser PDF viewer toggle and external new-window actions from the floating reader bar into the Editor Tab Bar `...` (More Actions) menu in `EditorArea.tsx`.
- [x] Task 25.4: Implement companion Markdown rehydration when opening `.pdf` files directly so the tab bar `MD` button seamlessly toggles to the Markdown reading view.
- [x] Task 25.5: Verify complete build (`tsc -b && vite build`) and confirm non-intrusive PDF viewing, single-button fit toggling, `...` menu native viewing, and bidirectional `MD <-> PDF` switching.

## Phase 26: Unified Paper Tab Deduplication & Format-Aware Focusing
- [x] Task 26.1: Implement paper deduplication in `handleOpenFile` in `src/App.tsx` and `handleFileClick` in `src/components/layout/PrimarySideBar.tsx`, matching open tabs by `fileBase` and switching format rather than spawning duplicates.
- [x] Task 26.2: Synchronize dynamic tab titles and format states across `EditorArea.tsx` and `PaperReaderContainer.tsx` so tab labels match the active format (`.md` or `.pdf`).
- [x] Task 26.3: Verify complete build (`tsc -b && vite build`) and confirm that clicking companion `.pdf` when `.md` is open focuses the existing tab and switches to PDF view without opening duplicate tabs.

## Phase 27: Context-Aware Workspace Onboarding (PDF Auto-Open vs Search & Import)
- [x] Task 27.1: Update workspace onboarding logic in `src/App.tsx` (`applyWorkspaceSession` and `handleOpenFolderClick`) to scan for existing `.pdf` files when initializing or opening a folder.
- [x] Task 27.2: If one or more PDF files are found in the folder (root or `papers/`), automatically open the first PDF in the central editor canvas as the active tab in PDF view mode.
- [x] Task 27.3: If no PDF files are found (empty folder or no literature files), maintain the default onboarding sequence by opening the `Search & Import` canvas.
- [x] Task 27.4: Verify complete build (`tsc -b && vite build`) and test both empty folders and folders containing PDFs.

## Phase 28: Root PDF Organization & Markdown Subfolder Migration
- [x] Task 28.1: Update `litsift.json` manifest schema and helper utilities in `src/services/fileSystemService.ts` to include the `papers` registry map (mapping `paperId`, `pdfPath`, `mdPath`, `doi`, `title`).
- [x] Task 28.2: Update paper ingestion, auto-download, and local attachment pipeline in `src/services/openAccessService.ts` to save PDFs to the workspace root (`/{name}.pdf`) and Markdown files to `markdown/{name}.md`, with persistent IDs in `.litsift/`.
- [x] Task 28.3: Update reader format detection and companion rehydration in `src/utils/paperReaderUtils.ts` and `src/components/reader/PaperReaderContainer.tsx` to resolve companion files across root (`/{fileBase}.pdf`), `markdown/{fileBase}.md`, and legacy `papers/` fallback.
- [x] Task 28.4: Implement in-app PDF rename action and cascading synchronization (renaming root PDF automatically renames `markdown/{name}.md`, updates `litsift.json`, and refreshes open tabs).
- [x] Task 28.5: Verify complete build (`tsc -b && vite build`) and test root PDF placement, `markdown/` storage, and rename cascade behavior.

## Phase 29: Unified Paper Entity Explorer & Markdown-Default Opening
- [x] Task 29.1: Implement paper grouping utility (`groupWorkspaceFilesIntoPapers`) in `src/utils/paperReaderUtils.ts` to merge matching `.pdf` and `.md` files into unified `UnifiedPaperItem` objects with format flags (`hasPdf`, `hasMd`).
- [x] Task 29.2: Refactor Explorer file tree in `src/components/layout/PrimarySideBar.tsx` to render unified paper rows with clean title-only display (no badges) instead of duplicate raw disk files.
- [x] Task 29.3: Update file click handler in `PrimarySideBar.tsx` and `App.tsx` so clicking a paper with both formats opens the Markdown view (`reading`) by default, while switching cleanly to `pdf` if only PDF is available.
- [x] Task 29.4: Update TOC extraction, hover rename, and tab synchronization to operate seamlessly on the unified paper item.
- [x] Task 29.5: Verify complete build (`tsc -b && vite build`) and confirm de-duplicated clean Explorer view and Markdown-default opening.

## Phase 30: Format-Synchronized Explorer Table of Contents
- [x] Task 30.1: Update `handleSetFormat` in `src/components/layout/EditorArea.tsx` to dispatch `litsift-set-paper-format` event when the user clicks format toggles (`MD`, `PDF`).
- [x] Task 30.2: Update `PrimarySideBar.tsx` TOC state management to track the active reader format for open papers and store TOCs by format key (`${fileBase}:md` and `${fileBase}:pdf`).
- [x] Task 30.3: Implement automatic TOC format synchronization in `PrimarySideBar.tsx` on `litsift-set-paper-format` events so expanded papers seamlessly switch between Markdown headings and PDF bookmarks.
- [x] Task 30.4: Update TOC section navigation in `PrimarySideBar.tsx` to smoothly jump to page in PDF view or scroll to heading anchor in Markdown view based on active format.
- [x] Task 30.5: Verify complete build (`tsc -b && vite build`) and confirm bidirectional TOC synchronization when toggling between Markdown and PDF views.

## Phase 31: PDF Reader Visual Consistency & Lazy-Load Lifecycle Fix
- [x] Task 31.1: Align `PdfReaderView.tsx` container background color to `#1f1f1f`, ensuring uniform background aesthetics with `MarkdownReaderView.tsx` and the editor tab area.
- [x] Task 31.2: Fix lazy-rendering `IntersectionObserver` in `PdfReaderView.tsx` by adding `loading` to its dependency array so page elements are properly observed immediately once document loading completes.
- [x] Task 31.3: Add viewport-proximity fallback in `handleScroll` to ensure scrolling dynamically activates and renders newly visible pages even before observer batch ticks.
- [x] Task 31.4: Verify complete build (`tsc -b && vite build`) and confirm identical dark backgrounds and smooth multi-page continuous PDF scrolling.

## Phase 32: Automatic PDF Registration & Dual-Strategy Markdown Acquisition
- [x] Task 32.1: Implement automatic PDF manifest registration (`syncWorkspacePdfRegistry`) in `src/services/fileSystemService.ts` and integrate into workspace initialization and folder refresh flows in `src/App.tsx`.
- [x] Task 32.2: Implement DOI detection (`extractDoiFromPdf`) and offline PDF-to-Markdown converter (`extractMarkdownFromPdf`) in `src/utils/pdfMarkdownExtractor.ts` with frontmatter tagging (`isOfflineConverted: true`).
- [x] Task 32.3: Build `MarkdownAcquisitionModal.tsx` in `src/components/reader/MarkdownAcquisitionModal.tsx` managing the acquisition pipeline: scanning DOI -> querying Europe PMC / OpenAlex -> if unavailable, prompting user to confirm ("Convert from PDF" vs "Keep PDF Only"), and streaming telemetry to `agentLogger`.
- [x] Task 32.4: Update `MarkdownReaderView.tsx` to display the `Offline Converted` pill badge, and update `EditorArea.tsx` / `PaperReaderContainer.tsx` to render `+MD` and trigger the modal.
- [x] Task 32.5: Verify complete build (`tsc -b && vite build`) and test full flow (auto-registration, online resolution, confirmation prompt, offline fallback, badge display, and Output panel logging).

## Phase 33: Data Grid Initial UI & Shell Integration
- [x] Task 33.1: Add Data Grid entry point to `ActivityBar.tsx` (`Table2` icon) and wire tab registration in `App.tsx` and `types/layout.ts`.
- [x] Task 33.2: Create the minimal Data Grid view container (`src/components/grid/DataGridWorkspace.tsx`) with a compact 36px utility header bar (editable grid title, row/column counts, and minimal action buttons: `Import CSV`, `Import Schema`, `Export Schema`, `+ Column`, `Corpus Fields`).
- [x] Task 33.3: Build the focused, minimal Empty State Launchpad for the Data Grid (clean card with quick actions to import CSV, import schema only, start blank schema, or pick from PMC environment).
- [x] Task 33.4: Build the initial high-density tabular canvas scaffold (using TanStack Table / CSS grid styled in `#181818` / `#1f1f1f` with `#2b2b2b` borders) rendering columns and mock/starter observation rows.
- [x] Task 33.5: Verify complete build (`tsc -b && vite build`) and confirm navigation, responsive layout, and minimal aesthetic.

## Phase 34: Basic Grid Operations & DOI Auto-Fill
- [x] Task 34.1: Implement column rename, sorting (asc/desc/clear), and reordering (`Move Left` / `Move Right`) in `DataGridTable.tsx` and `DataGridWorkspace.tsx`.
- [x] Task 34.2: Implement DOI metadata resolution helper (`resolveDoiMetadata`) in `src/services/doiMetadataService.ts` checking workspace papers and Europe PMC.
- [x] Task 34.3: Wire DOI auto-fill in `DataGridWorkspace.tsx`: entering or pasting a DOI resolves metadata and auto-populates corresponding columns (`Corresponding Author`, `Author Email`, `Author Institution`, `Author ORCID`, `Paper Title`, etc.).
- [x] Task 34.4: Add quick DOI autocomplete suggestions popup from workspace papers when focusing the DOI input cell.
- [x] Task 34.5: Verify complete build (`tsc -b && vite build`) and test rename, sort, reorder, and DOI auto-fill.

## Phase 35: Cell Editing Focus Fix, Column Filtering, Drag Reorder, Grid Deletion & Auto-Persistence
- [x] Task 35.1: Fix cell editing focus loss by creating an isolated `GridCell` component with local editing buffer and debounced synchronization.
- [x] Task 35.2: Implement column filtering in `DataGridTable.tsx` (quick search filter per column in header menu with active filter badge indicator).
- [x] Task 35.3: Implement native drag-and-drop column reordering (`draggable` headers with drop indicator) in `DataGridTable.tsx`.
- [x] Task 35.4: Add "Delete Grid" / "Clear Grid" action to `DataGridWorkspace.tsx` header with confirmation to reset to the Launchpad.
- [x] Task 35.5: Implement grid auto-persistence in `DataGridWorkspace.tsx` and `App.tsx` (saving active grid title, columns, and rows to local workspace storage and restoring on reload).
- [x] Task 35.6: Verify complete build (`tsc -b && vite build`) and confirm cell focus stability, filtering, drag reorder, grid deletion, and persistence.

## Phase 36: Granular Corpus Field Picker & Row Backfill
- [x] Task 36.1: Build dropdown popover for "Corpus Fields" in `DataGridWorkspace.tsx` listing all available PMC metadata fields with added/not-added badges.
- [x] Task 36.2: Implement non-destructive column appending and auto-backfilling of existing rows based on present DOI values.
- [x] Task 36.3: Verify complete build (`tsc -b && vite build`) and test adding corpus fields to an existing table.

## Phase 37: Bottom Panel Contextual Filtered Data Grid
- [x] Task 37.1: Create shared active grid state synchronization helper / event listener (`src/services/gridStateService.ts`) to keep grid columns, rows, and updates unified between `DataGridWorkspace` and `BottomPanel`.
- [x] Task 37.2: Build the `BottomPanelDataGrid.tsx` component with compact table rendering, column headers, inline editable cells, contextual "+ Row" button pre-populating current paper DOI/title, and clean empty state.
- [x] Task 37.3: Update `BottomPanel.tsx` to accept `activePaperContext` (DOI, title, fileBase), conditionally render the `Data Grid` tab pill strictly when a paper is active, and manage tab switching between `Output` and `Data Grid`.
- [x] Task 37.4: Wire active paper metadata in `App.tsx` and pass it down to `BottomPanel.tsx`.
- [x] Task 37.5: Verify complete build (`tsc -b && vite build`), test opening a paper to reveal the filtered grid tab, verify rows match the current paper, test cell editing sync, and verify tab hides when viewing non-paper tabs.

## Phase 38: MS Access Style Bottom Panel Grid & Minimalist Table Layout
- [x] Task 38.1: Strip the sub-header bar (remove grid title, row count, DOI label, and external link button) from `BottomPanelDataGrid.tsx` so the table fills the panel directly.
- [x] Task 38.2: Implement the right-side `+` column header button at the far right of the table header row with instant column addition and inline column renaming/deleting.
- [x] Task 38.3: Implement the bottom MS Access-style `*` / `+ Add Row` placeholder row beneath observation rows to append new rows pre-filled with the active paper's DOI and metadata.
- [x] Task 38.4: Verify complete build (`tsc -b && vite build`) and test in browser (clean MS Access style layout, bottom row insertion, right column addition, and cell editing).

## Phase 39: Bottom Panel Grid Refinements (Row Delete Left, Column Delete Fix, Drag Reorder, Width Resize & Horizontal Scroll)
- [x] Task 39.1: Fix column deletion in `BottomPanelDataGrid.tsx` with non-blocking execution and event isolation (`e.stopPropagation()`).
- [x] Task 39.2: Move row delete button to the left `#` index column in `BottomPanelDataGrid.tsx` on hover (matching `DataGridTable.tsx`), and remove the right-side actions column.
- [x] Task 39.3: Implement native HTML5 drag-and-drop column reordering (`draggable`, `onDragStart`, `onDragOver`, `onDrop`) with visual drop indicator in `BottomPanelDataGrid.tsx`.
- [x] Task 39.4: Implement interactive column width resizing (right-edge draggable sashes on column headers) in `BottomPanelDataGrid.tsx`.
- [x] Task 39.5: Enable true horizontal scrolling with `min-w-max w-full` and enforce compact row height (`h-[28px]`).
- [x] Task 39.6: Verify complete build (`tsc -b && vite build`) and test in browser (column deletion, left row delete button on hover, drag-and-drop column reordering, column width resizing, horizontal scrolling, and compact row height).
- [x] Task 39.7: Lock row index `#` and `+` column widths strictly to compact fixed sizes (36px) via `<colgroup>` and trailing space-absorber filler column to prevent auto-expanding.

## Phase 40: Legacy Idea Crystallizer Purge & Clean Agent Architecture
- [x] Task 40.1: Remove legacy Crystallizer tool definitions and handlers from `src/agent/tools/registry.ts`, establishing a clean, modular tool registry structure for LitSift2.
- [x] Task 40.2: Cleanse `src/types/agent.ts` and `src/types/chat.ts` to remove `ConceptCanvas`, `CrystallizedDocument`, `DiagnosticQuestion`, and legacy crystallization events, keeping clean agent execution and tool calling types.
- [x] Task 40.3: Update `src/services/geminiService.ts` to remove `SOCRATIC_SYSTEM_PROMPT`, personas, and `activeCanvas`, establishing a neutral, clean-state baseline prompt and tool-calling execution.
- [x] Task 40.4: Refactor `src/agent/loop/agentLoop.ts` and `src/hooks/useAgent.ts` into a clean, decoupled agent loop and hook.
- [x] Task 40.5: Clean up chat components (`ChatContainer.tsx`, `AgentTimelineStream.tsx`, remove/retire obsolete components `ActiveInquiryForm.tsx`, `SocraticInquiryGroup.tsx`, `StagedProposalCard.tsx`) and clean up `App.tsx` and `SecondarySideBar.tsx` references.
- [x] Task 40.6: Verify complete build (`tsc -b && vite build`) and confirm clean chat and telemetry execution.

## Phase 41: Dual-Pipeline Foundation & Multi-Provider Abstraction
- [x] Task 41.1: Define Model Tiering & Strategy Types in `src/types/agent.ts` and `src/types/chat.ts` (model tiers `'frontier'` | `'local'`, provider types `'gemini'` | `'openai-compatible'`, and `AgentPipelineStrategy` interface).
- [x] Task 41.2: Implement OpenAI-Compatible Provider Client in `src/services/openAiCompatibleService.ts` supporting standard `/v1/chat/completions` with streaming and tool calling (compatible with Ollama, LM Studio, and OpenRouter).
- [x] Task 41.3: Implement the Strategy Layer in `src/agent/strategies/`:
  - `FrontierDenseStrategy.ts`: Low-turn cap (max 3), token-dense instructions, bulk tool exposure.
  - `LocalIterativeStrategy.ts`: High-turn cap (max 25), step-by-step instructions, granular tool exposure.
  - Strategy resolver factory mapping the active model setting to its respective strategy.
- [x] Task 41.4: Refactor `src/agent/loop/agentLoop.ts` to execute via the active strategy and provider dispatcher rather than hardcoding Gemini.
- [x] Task 41.5: Wire Settings & Model Selector UI:
  - Add Local Provider Endpoint input (default `http://localhost:11434/v1`) and OpenRouter Key in `src/components/settings/SettingsPage.tsx`.
  - Update `src/components/chat/ModelSelectorPopover.tsx` to group models by tier (`Frontier Cloud` vs `Local / Fast`) with visual pill badges.
- [x] Task 41.6: Verify complete build (`tsc -b && vite build`) and test provider dispatch against both Gemini and a local OpenAI-compatible endpoint.

## Phase 42: Workbench Layout & Panel State Persistence Across Browser Sessions
- [x] Task 42.1: Define `WorkbenchLayoutState` interface, default dimensions, and synchronous `loadWorkbenchLayout` / `saveWorkbenchLayout` methods in `src/utils/sessionManager.ts`.
- [x] Task 42.2: Refactor `src/App.tsx` layout state initialization to lazily load stored layout dimensions and toggle states synchronously on mount.
- [x] Task 42.3: Implement unconditional debounced auto-save effect in `src/App.tsx` persisting layout changes to localStorage regardless of folder handle status.
- [x] Task 42.4: Update `verifyHandlePermission` in `src/services/fileSystemService.ts` to support non-prompting checks (`requestIfNeeded = false`), preventing `DOMException` on page load.
- [x] Task 42.5: Decouple panel dimension restoration from tab presence in `applyWorkspaceSession` in `src/App.tsx`.
- [x] Task 42.6: Verify complete build (`tsc -b && vite build`) and test that resizing sidebars, toggling panels, and reloading the browser reliably retains all dimensions and visibility states.

## Phase 43: Chat Performance Metrics & Minimal Telemetry UI
- [x] Task 43.1: Enable API-native usage ingestion in Gemini (`usageMetadata.promptTokenCount`, `candidatesTokenCount`) and OpenAI-compatible client (`stream_options: { include_usage: true }`), calculating accurate `t/s`, `ttft`, context, and total time in `geminiService.ts` and `openAiCompatibleService.ts`.
- [x] Task 43.2: Propagate performance metrics through `agentLoop.ts` and `useAgent.ts`, recording metrics on agent completion events and accumulating metrics across multi-step ReAct iterations.
- [x] Task 43.3: Refactor `PerformanceMetricsBar.tsx` into an icon-less, dot-separated, subtle text component (`{t/s} t/s · {ttft}ms ttft · {time}s · {ctx} ctx`) with muted styling.
- [x] Task 43.4: Integrate the updated metrics bar in `AgentTurnItem.tsx` with smooth turn-hover brightening (`opacity-60 group-hover/turn:opacity-100`) aligned with the actions row.
- [x] Task 43.5: Verify complete build (`tsc -b && vite build`) and test live chat performance metric rendering across both Gemini and OpenAI-compatible providers.

## Phase 44: Real-Time Agent Streaming (Thinking & Content)
- [x] Task 44.1: Convert `sendGeminiWithTools` in `src/services/geminiService.ts` to SSE streaming with tool calling and live chunk callbacks.
- [x] Task 44.2: Convert `sendOpenAiCompatibleWithTools` in `src/services/openAiCompatibleService.ts` to SSE streaming with incremental tool argument assembly.
- [x] Task 44.3: Wire streaming chunk forwarding in `src/agent/loop/agentLoop.ts` for live thinking and text dispatch.
- [x] Task 44.4: Fix token concatenation in `src/hooks/useAgent.ts` and verify smooth markdown rendering in `AgentTurnItem.tsx`.
- [x] Task 44.5: Verify complete build (`tsc -b && vite build`) and test live streaming with both thinking models and standard models.

## Phase 45: Beautiful & Minimal Unboxed Thinking Presentation
- [x] Task 45.1: Refactor `ReasoningDisclosure.tsx` to remove the background box and border (`bg-[#161616] border border-[#282828]`), adopting a minimal left-rail accent (`border-l border-[#2e2e2e] pl-3.5 my-2`).
- [x] Task 45.2: Integrate `MarkdownAndLatexRenderer` into `ReasoningDisclosure.tsx` with muted typography and proper spacing (`text-[#888888] text-[11.5px] [&_strong]:text-[#cccccc] space-y-1.5`), maintaining the streaming blinking cursor.
- [x] Task 45.3: Implement the dynamic auto-expansion lifecycle in `ReasoningDisclosure.tsx` (auto-uncollapse while thinking tokens are streaming, auto-collapse when thinking is done, while preserving manual user toggle).
- [x] Task 45.4: Verify complete build (`tsc -b && vite build`) and test live thinking formatting, unboxed aesthetics, and auto-collapse transition in the browser.

## Phase 46: Clean LaTeX & Math Formatting Integrity
- [x] Task 46.1: Refactor `src/utils/markdownRenderer.tsx` to distinguish standalone display math blocks from inline math, preventing mid-sentence `$$...$$` from splitting paragraphs.
- [x] Task 46.2: Remove the heavy card background box and border (`bg-[#151515] border border-[#262626] rounded-md`) from display math in `src/utils/markdownRenderer.tsx`, adopting clean unboxed centered math typography.
- [x] Task 46.3: Update `DEFAULT_SYSTEM_PROMPT` in `src/services/geminiService.ts` to wrap math delimiter notation in code backticks, preventing LLMs from emitting unescaped math tags when describing capabilities.
- [x] Task 46.4: Verify complete build (`tsc -b && vite build`) and test that inline math and display equations render cleanly without sentence breaks or unwanted boxes.

## Phase 47: Workspace Perception & Paper Reading Agent Tools (Phase 1 Rollout)
- [x] Task 47.1: Enhance `ToolExecutionContext` and inject active workspace handle and active paper context from `App.tsx` / `useAgent.ts` into `agentLoop.ts` and `executeToolCall`.
- [x] Task 47.2: Implement 6 Core Workspace Tools (`src/agent/tools/workspaceTools.ts`: `workspace_get_status`, `workspace_get_manifest`, `workspace_list_files`, `workspace_read_file`, `workspace_save_note`, `workspace_rename_paper`) adhering to atomic schemas, constructive self-healing errors, field projection, and mutation idempotency.
- [x] Task 47.3: Implement 5 Core Paper Reading & Section Tools (`src/agent/tools/paperTools.ts`: `paper_get_metadata`, `paper_list_sections`, `paper_read_section`, `paper_search_text`, `paper_read_full_context`) with active paper tab fallback, constructive missing-section guidance, and token budgeting.
- [x] Task 47.4: Register workspace and paper tools in `src/agent/tools/registry.ts` and verify dynamic system prompt awareness in `FrontierDenseStrategy` and `LocalIterativeStrategy`.
- [x] Task 47.5: Implement live workspace mutation auto-refresh (pass `onRefreshWorkspace` via `ToolExecutionContext` for immediate Explorer updates on agent note creation and renaming) and add a manual refresh icon in the Explorer header.
- [x] Task 47.6: Verify complete build (`tsc -b && vite build`) and test agent tool execution in chat (e.g., asking agent to inspect library papers, read specific sections, and mutate files).

## Phase 48: Immediate Agent Execution Kill Switch & Safe Stream Abort
- [x] Task 48.1: Update `ChatPromptInput.tsx` to support `onStop`, dynamically morphing the send button into an enabled Stop/Square button with tooltip when `isLoading` is true, and registering `Escape` key abort.
- [x] Task 48.2: Wire `onStop` in `ChatContainer.tsx` to `agentHook.abortExecution`, and ensure `useAgent` and `useChat` lifecycle state unlocks reliably on user abort.
- [x] Task 48.3: Refactor `agentLoop.ts` to cleanly handle `AbortError` / `signal.aborted`, prevent subsequent tool chain execution, preserve already generated partial content, and mark the turn completed with `finishReason: 'aborted'` without raising red error alerts.
- [x] Task 48.4: Verify complete build (`tsc -b && vite build`) and test immediate mid-flight cancellation during thinking streaming, content streaming, and multi-step tool calls.

## Phase 49: Generic OpenAI-Compatible Endpoint, NVIDIA NIM Support & Graceful 429 Rate Limit Handling
- [x] Task 49.1: Update `vite.config.ts` and `.env.example` to expose `NVIDIA_API_KEY` into Vite client environment (`import.meta.env.VITE_NVIDIA_API_KEY`).
- [x] Task 49.2: Enhance `src/services/openAiCompatibleService.ts` to support generic endpoint API keys (`getGenericEndpointApiKey`, `setGenericEndpointApiKey`, `getEnvNvidiaApiKey`), auto-injecting authorization headers for non-local endpoints like NVIDIA NIM (`https://integrate.api.nvidia.com/v1`).
- [x] Task 49.3: Implement structured HTTP 429 error diagnostics in `src/services/openAiCompatibleService.ts` and `src/agent/loop/agentLoop.ts`, detecting `free-models-per-day` exhaustion and distinguishing temporary burst limits from hard quota caps.
- [x] Task 49.4: Update `src/components/settings/SettingsPage.tsx` with generic endpoint key input, environment detection badge (`✓ Detected NVIDIA_API_KEY in environment`), and 1-click endpoint presets (Local Ollama, NVIDIA NIM, OpenRouter).
- [x] Task 49.5: Add NVIDIA NIM (`nvidia/llama-3.1-nemotron-70b-instruct`) into `src/types/chat.ts` (`QUICK_MODELS`) and verify model selector popover displays it with proper tier badge.
- [x] Task 49.6: Update `src/components/chat/AgentTurnItem.tsx` error banner to provide actionable guidance and a 1-click model switch button when a 429 quota exhaustion is detected.
- [x] Task 49.7: Verify complete build (`tsc -b && vite build`) and test endpoint switching, NVIDIA NIM dispatch with detected key, and 429 handling.

## Phase 50: Custom Model Definition, Saved Presets & Minimalist Model Selector UI
- [x] Task 50.1: Remove right-side provider badges from `src/components/chat/ModelSelectorPopover.tsx` to restore simple, clean text rows with checkmarks.
- [x] Task 50.2: Define `SavedModelPreset` interface and storage helpers (`getSavedModelPresets()`, `saveModelPreset()`, `deleteModelPreset()`, `getActiveCustomModelId()`, `setActiveCustomModelId()`) in `src/services/openAiCompatibleService.ts`.
- [x] Task 50.3: Implement the "Saved Custom Models" manager in `src/components/settings/SettingsPage.tsx` (inputs for model ID and friendly name, "Save Preset" button, and saved list with 1-click activate and delete).
- [x] Task 50.4: Integrate saved model presets dynamically into `src/components/chat/ModelSelectorPopover.tsx` and `src/hooks/useChat.ts`, allowing instant 1-click selection from the chat popover.
- [x] Task 50.5: Update `src/agent/loop/agentLoop.ts` and `src/agent/strategies/strategyFactory.ts` to resolve custom model presets and their associated endpoints during agent execution.
- [x] Task 50.6: Wire "Configure Models..." button in `ModelSelectorPopover.tsx` to open or focus the Settings tab in the central editor.
- [x] Task 50.7: Verify complete build (`tsc -b && vite build`) and test saving custom model presets (e.g. `nvidia/nemotron-3.5-lightning-30b-a3b`), selecting them in chat, and verifying clean popover aesthetics.

## Phase 51: Vite Dev Proxy for NVIDIA NIM & CORS Resolution
- [x] Task 51.1: Configure `/api/nvidia` proxy in `vite.config.ts` (`server.proxy` and `preview.proxy`) pointing to `https://integrate.api.nvidia.com` with `changeOrigin: true` and path rewriting.
- [x] Task 51.2: Implement `resolveProxyUrl()` in `src/services/openAiCompatibleService.ts` to transparently route `https://integrate.api.nvidia.com` calls through `/api/nvidia` in browser mode across completions, tool calling, and models inspection.
- [x] Task 51.3: Update network error handling in `src/services/openAiCompatibleService.ts` to detect `Failed to fetch` and provide clear diagnostic advice for CORS and endpoint reachability.
- [x] Task 51.4: Verify complete build (`tsc -b && vite build`) and test proxy path resolution and dispatching.

## Phase 52: Data Grid & Tabular Extraction Agent Tools (Phase 2 Rollout)
- [x] Task 52.1: Implement 7 Core Data Grid Tools (`src/agent/tools/gridTools.ts`: `grid_get_schema`, `grid_get_rows`, `grid_add_columns`, `grid_insert_rows`, `grid_update_cell`, `grid_delete_rows`, `grid_clear`) with reactive state persistence, paper provenance linking, and row pruning.
- [x] Task 52.2: Register grid tools in `src/agent/tools/registry.ts` and verify tool definitions exposure across both `FrontierDenseStrategy` and `LocalIterativeStrategy`.
- [x] Task 52.3: Verify complete build (`tsc -b && vite build`) and test tabular extraction workflows in chat (e.g., asking agent to extract experimental parameters from active paper into the grid).

## Phase 53: Unified Global Typography & Interface Scaling
- [x] Task 53.1: Define `GlobalTypographyPreferences` interface and storage helpers in `src/utils/typographyManager.ts` with `'litsift_global_typography'` persistence and `'litsift_global_typography_changed'` event dispatching.
- [x] Task 53.2: Implement `applyGlobalTypography()` setting `--litsift-global-font-family`, root zoom (`document.documentElement.style.zoom`), and wire synchronous boot initialization in `src/main.tsx`.
- [x] Task 53.3: Update `src/index.css` to bind `--litsift-global-font-family` to `body` and `.font-sans` classes.
- [x] Task 53.4: Remove paper-specific font family and font size controls from `SettingsPage.tsx` and refactor `MarkdownReaderView.tsx` to inherit global typography directly, retaining only column width under paper reader layout.
- [x] Task 53.5: Add the "Global Interface Typography" control section to `SettingsPage.tsx` with font size scaling (`Compact (90%)`, `Default (100%)`, `Comfortable (110%)`, `Expanded (120%)`) and typography style (`Modern Sans`, `Inter UI`, `Academic Serif`, `Monospace Code`) selectors.
- [x] Task 53.6: Verify complete build (`tsc -b && vite build`) and test live switching of global font family and interface font scaling across the entire workbench and paper reader.

## Phase 54: Non-Destructive Global Font Size Scaling & Viewport Preservation
- [x] Task 54.1: Update `src/utils/typographyManager.ts` to completely eliminate CSS `zoom` (`zoom = ''`) and apply root `fontSize` scaling (`14px` for Compact, `16px` for Default, `18px` for Comfortable, `20px` for Expanded).
- [x] Task 54.2: Refactor `src/components/reader/MarkdownReaderView.tsx` and `src/utils/markdownRenderer.tsx` from hardcoded pixel sizes (`text-[15.5px]`, `text-[14px]`, `text-[17px]`) to `rem`-based typography classes (`text-base`, `text-sm`, `text-lg`) so scientific paper text scales with the global font size.
- [x] Task 54.3: Update `src/components/settings/SettingsPage.tsx` typography controls to display baseline font sizes (`Compact (14px)`, `Default (16px)`, `Comfortable (18px)`, `Expanded (20px)`) and preview text dynamically without layout distortion.
- [x] Task 54.4: Verify complete build (`tsc -b && vite build`) and test that switching between Compact, Default, Comfortable, and Expanded scales font sizes cleanly while keeping the workbench full-screen with 0 viewport shrink or overflow.

## Phase 55: Distinct System Native Font, Authentic Inter Webfont & Document Canvas Background Cohesion
- [x] Task 55.1: Update `src/utils/typographyManager.ts` to define `GlobalFontFamily = 'system' | 'inter' | 'serif' | 'mono'`, set default to `'system'`, strictly eliminate backward compatibility for legacy `'sans'`, and import Google Fonts `Inter` in `src/index.css`.
- [x] Task 55.2: Update `src/components/settings/SettingsPage.tsx` root container background to `#1f1f1f` (matching normal document page canvas), nested cards to `#181818`, and typography style selectors to `System Default` (`system`) and `Inter UI` (`inter`).
- [x] Task 55.3: Verify complete build (`tsc -b && vite build`) and test visual distinction between System Native font and Inter font, as well as background color consistency.

## Phase 56: General-Purpose UI Navigation Tool (`ui_navigate`) & Reactive Workbench Reveal
- [x] Task 56.1: Update `BottomPanel.tsx` and `BottomPanelDataGrid.tsx` so the "Data Grid" tab is always accessible and falls back to displaying all workspace rows when `activePaperContext` is null.
- [x] Task 56.2: Implement `ui_navigate` tool in `src/agent/tools/uiTools.ts` with typed target enums (`'bottom_data_grid'`, `'bottom_output'`, `'full_data_grid'`, `'search_sidebar'`, `'papers_sidebar'`) and event dispatching.
- [x] Task 56.3: Implement `litsift-workbench-navigate` listener in `src/App.tsx` and `BottomPanel.tsx` to handle tab switching and panel reveal.
- [x] Task 56.4: Integrate auto-reveal trigger in `grid_insert_rows` and `grid_clear` in `src/agent/tools/gridTools.ts` to seamlessly pop open the bottom grid upon data insertion.
- [x] Task 56.5: Register `ui_navigate` in `src/agent/tools/registry.ts` and verify strategy exposure.
- [x] Task 56.6: Verify complete build (`tsc -b && vite build`) and deliver manual testing checklist.

## Phase 57: Standalone Table Support & DOI-Only Provenance Architecture (Option 3)
- [x] Task 57.1: Update `gridClearTool` in `src/agent/tools/gridTools.ts` with `standaloneTable?: boolean` (default false) prepending only `Article DOI` when false, and pure standalone columns when true.
- [x] Task 57.2: Update `gridInsertRowsTool` in `src/agent/tools/gridTools.ts` to respect standalone tables (populate DOI only if DOI column exists, and never force-inject metadata columns into standalone tables).
- [x] Task 57.3: Verify complete build (`tsc -b && vite build`) and deliver updated test checklist.
## Phase 58: Workbench Architecture & Monolithic App.tsx Modularization
- [x] Task 58.1: Create src/hooks/useWorkbenchLayout.ts extracting panel states, resizer mouse drag listeners, VS Code keyboard shortcuts, and debounced layout auto-save.
- [x] Task 58.2: Create src/hooks/useWorkspaceManager.ts extracting workspace folder state, File System Access API directory picker, Dexie sync, and paper cascade renaming.
- [x] Task 58.3: Create src/hooks/useEditorTabs.ts and src/utils/editorTabUtils.ts extracting editor tabs, paper deduplication format switching, and session rehydration.
- [x] Task 58.4: Create src/components/layout/WorkbenchTiles.tsx isolating the 3-tile floating layout container and drag sashes.
- [x] Task 58.5: Refactor src/App.tsx into a lightweight orchestrator (109 lines) composing the extracted hooks and components.
- [x] Task 58.6: Verify complete build (	sc -b && vite build) and perform Phase Compaction Ceremony & Git commit.
## Phase 59: Universal Data Grid Undo & Redo System (Transaction Stack)
- [x] Task 59.1: Create src/services/gridHistoryManager.ts implementing the immutable snapshot transaction stack (past, present, future, max 50 entries, pushTransaction, undo, redo, canUndo, canRedo, event dispatching litsift-grid-history-changed).
- [x] Task 59.2: Integrate gridHistoryManager into src/services/gridStateService.ts and src/agent/tools/gridTools.ts to push discrete atomic transactions with descriptive tags.
- [x] Task 59.3: Implement useGridHistory React hook (src/hooks/useGridHistory.ts) with global Ctrl+Z / Ctrl+Y (Cmd+Z / Cmd+Shift+Z) keyboard shortcuts and native input focus protection.
- [x] Task 59.4: Add sleek Undo / Redo controls in DataGridWorkspace.tsx and BottomPanelDataGrid.tsx with dynamic action tooltips and disabled states.
- [x] Task 59.5: Verify complete build (tsc -b && vite build) and test multi-step undo/redo for user edits, column additions, row deletions, and agent tool execution.
## Phase 60: Workspace Paper Deletion & Cascade Removal
- [x] Task 60.1: Implement deletePaperWithCascade() in src/services/fileSystemService.ts (removes root/papers PDF, companion markdown in markdown/, .litsift/ data & llm files, and cleans manifest entry).
- [x] Task 60.2: Create DeletePaperModal.tsx in src/components/reader/DeletePaperModal.tsx with paper file summary, grid row removal checkbox, and deletion confirmation.
- [x] Task 60.3: Wire "Delete Paper from Workspace..." into EditorArea.tsx's "..." (More Actions) menu and connect deletion cascade (closing tabs, refreshing folder, grid row cleanup).
- [x] Task 60.4: Update docs/specs/01-workspace-storage.md and verify complete build (tsc -b && vite build).

## Phase 61: Advanced Grid Structural Operations & Selection UI
- [x] Task 61.1: Core operations module (`src/utils/gridOperations.ts`) for Option A row split (shared provenance metadata + blank extraction fields) and column merge.
- [x] Task 61.2: Remove row index hover delete trash button in `BottomPanelDataGrid` and `DataGridTable`, and replace with clean row selection indicator / row number.
- [x] Task 61.3: Implement multi-row (`selectedRowIds`) and multi-column (`selectedColIds`) selection state with visual active styling in both grids.
- [x] Task 61.4: Floating / Toolbar grid action controls (`Split Row`, `Merge Columns`, `Delete Selected`, `Clear Selection`).
- [x] Task 61.5: Build `MergeColumnsModal.tsx` for configurable column concatenation (custom delimiter, live preview, optional source column deletion) and verify UI in browser.
- [x] Task 61.6: Implement row merging in `src/utils/gridOperations.ts`, `BottomPanelDataGrid`, and `DataGridTable` (exact same kept as one, differing merged as bullet-separated).

## Phase 62: Agent Structural Grid Tools
- [x] Task 62.1: Implement `grid_split_rows` tool supporting single or multiple row IDs with shared provenance metadata and blank extraction fields.
- [x] Task 62.2: Implement `grid_merge_rows` tool accepting 2+ row IDs with exact-value deduplication and bullet-separated diffs.
- [x] Task 62.3: Implement `grid_merge_columns` tool accepting 2+ columns, default bullet separator (`" • "`), and non-destructive default.
- [x] Task 62.4: Implement `grid_delete_columns` tool accepting single or multiple column names or IDs to prune columns cleanly.
- [x] Task 62.5: Register tools in `GRID_TOOLS`, verify with automated execution test script, and confirm TypeScript build passes.

## Phase 63: Agent Mutation Highlighting & Visual Diffs
- [x] Task 63.1: Implement `src/services/agentDiffService.ts` and `src/hooks/useAgentDiff.ts` computing cell diffs (`oldValue`), inserted rows, and columns from `gridHistoryManager`.
- [x] Task 63.2: Update `GridCell.tsx` with non-clashing subtle indicator and minimalist hover tooltip showing only `Previous: <val>`.
- [x] Task 63.3: Update `GridSelectionToolbar.tsx` with minimalist icon-only `✓` (Accept) and `↩` (Reject) buttons.
- [x] Task 63.4: Integrate `useAgentDiff` into `BottomPanelDataGrid.tsx` and `DataGridTable.tsx` for cell, row, and column highlighting.
- [x] Task 63.5: Verify with test scripts and production build (`tsc -b && vite build`).

## Phase 64: Document Provenance Highlighting & Bi-directional Navigation
- [x] Task 64.1: Implement `src/services/provenanceService.ts` with `ProvenanceAnchor` model, text normalization, and 4-tier fallback resolution.
- [x] Task 64.2: Update `grid_insert_rows` in `src/agent/tools/gridTools.ts` to mandate provenance grounding and attach `row._provenance` (Option A).
- [x] Task 64.3: Add subtle provenance affordance icon and click-to-navigate in `GridCell.tsx`, `BottomPanelDataGrid.tsx`, and `DataGridTable.tsx`.
- [x] Task 64.4: Implement scroll-to-target and sentence pulse highlighting in `MarkdownReaderView.tsx` and `PdfReaderView.tsx` / `PdfPageItem.tsx`.
- [x] Task 64.5: Verify with automated test scripts and production build (`tsc -b && vite build`).

## Phase 65: Human-Agent Collaborative Artifacts & In-App File/Folder Management
- [x] Task 65.1: Implement filesystem operations in `src/services/fileSystemService.ts` (`createWorkspaceFile`, `createWorkspaceFolder`, `deleteWorkspaceFileOrFolder`, `renameWorkspaceFile`) with `.txt` default for user creation and `.md` default for agent creation.
- [x] Task 65.2: Add minimalist right-click context menu in `PrimarySideBar.tsx` for Explorer items (`New File`, `New Folder`, `Rename`, `Delete`) without cluttering header.
- [x] Task 65.3: Build `WorkspaceDocumentEditor.tsx` in `src/components/editor/` with Live Edit / Preview single-button toggle, Split View inside `...` menu, Ctrl+S & debounced auto-save, and dirty indicator (`●`).
- [x] Task 65.4: Implement agent collaborative tools in `src/agent/tools/workspaceTools.ts` (`workspace_create_file`, `workspace_write_file`, `workspace_append_file`, `workspace_create_folder`, `workspace_delete_file`) with real-time UI synchronization.
- [x] Task 65.5: Wire `WorkspaceDocumentEditor` into `EditorArea.tsx`, verify human-agent co-authoring end-to-end, and run production build (`tsc -b && vite build`).

## Phase 65.1: Citation Grounding, Unified Turn Metrics & Extraction Priority
- [x] Task 65.1.1: Implement Unified Turn Performance Metrics: capture sub-agent token metrics in `src/agent/extractionSubAgent.ts`, forward via `src/agent/tools/gridTools.ts`, and roll up into `cumulativeOutputTokens` / `cumulativeActiveGenMs` in `src/agent/loop/agentLoop.ts`.
- [x] Task 65.1.2: Enforce agent tool priority for `extract_structured_rows` in `LocalIterativeStrategy.ts` and `FrontierDenseStrategy.ts`, and add defensive JSON string parsing in `grid_insert_rows` (`gridTools.ts`).
- [x] Task 65.1.3: Fix Document Provenance Tab Navigation: populate `fileBase` in `extractionSubAgent.ts` and enhance `useEditorTabs.ts` to auto-open target tabs via manifest DOI lookup when not yet open.
- [x] Task 65.1.4: Fix line-level scrolling and span highlighting: replace `tokenJaccard` with `tokenOverlap` in `PdfReaderView.tsx`, eliminate stopword false matches, and fix element bounding box positioning in `MarkdownReaderView.tsx`.
- [x] Task 65.1.5: Run type checks (`npx tsc -b --noEmit`) and production build (`npm run build`) to verify zero regressions.


## Phase 66: Modular Autonomous Extraction & Explorer Triage Coherence
- [x] Task 66.1: Wire `workspaceId` into `ToolExecutionContext`, `SecondarySideBar`, and fix handle resolution in `paperTools.ts`.
- [x] Task 66.2: Implement modular `DocumentIngestionAdapter` in `src/agent/adapters/documentIngestionAdapter.ts` supporting raw PDF base64 conversion for Gemini and text context for local models without writing markdown files to disk.
- [x] Task 66.3: Update `src/agent/extractionSubAgent.ts` and `src/services/geminiService.ts` to accept `ExtractionDocumentSource` and send `inlineData` to Gemini multimodally.
- [x] Task 66.4: Enhance `extract_structured_rows` in `src/agent/tools/gridTools.ts` to use `resolvePaperDocumentSource` and automatically synchronize triage status (`done` on $\ge 1$ rows, `review` on 0 rows or failure) via `batchSetPaperStatus`.
- [x] Task 66.5: Add `triageStatus` filter (`'pending' | 'done' | 'review' | 'deleted'`) and field projection to `workspace_get_manifest` in `src/agent/tools/workspaceTools.ts`.
- [x] Task 66.6: Verify with type check (`tsc -b`), production build (`vite build`), and end-to-end extraction and triage synchronization.


## Phase 67: High-Scale Batch PDF Extraction (100+ Papers)
- [x] Task 67.1: Update `FrontierDenseStrategy.ts` and `LocalIterativeStrategy.ts`: raise `maxIterations` to 20, exclude `load_tool_suite` from frontier models, and add batch extraction directives to system prompts.
- [x] Task 67.2: Enhance `extract_structured_rows` in `src/agent/tools/gridTools.ts` to support `allPending: true`, `paperIds: string[]`, `maxPapers: number`, sequential pacing (500ms), abort handling, and aggregate batch summaries.
- [x] Task 67.3: Verify with type check (`tsc -b`), production build (`vite build`), and end-to-end batch verification.

---

## Phase 66: Advanced Corpus Export & Data Grid UI/UX Overhaul

- [x] Task 66.1: Implement BibTeX, RIS, and CSV export utilities for selected corpus papers and extracted table columns (`citationExport.ts`).
- [x] Task 66.2: Add dedicated Data Grid Sidebar (`DataGridSideBarPanel.tsx`), workspace matrix discovery, paper coverage tracking, and export controls.
- [x] Task 66.3: Add global table search filtering, scientific templates in Launchpad, and header export dropdown with workspace CSV saving.
- [x] Task 66.4: Verify with type check (`tsc -b`) and production build (`npm run build`).
