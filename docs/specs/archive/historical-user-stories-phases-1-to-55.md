# LitSift2 Product Specification

## 1. Product Summary
LitSift2 is a modern, high-performance research literature screening and synthesis workbench. Forked from the Dialectic workbench architecture, LitSift2 provides researchers with an interactive tabular literature review environment, integrated PDF inspection, local-first IndexedDB persistence, KaTeX math formula rendering, and AI-assisted screening capabilities.

---

## 2. Target User
- Academic researchers, postdocs, and graduate students conducting systematic literature reviews or meta-analyses.
- R&D scientists synthesizing large corpora of technical papers.
- Independent scholars needing an offline-first, high-density literature evaluation tool.

---

## 3. Core MVP User Stories
1. **Workbench Shell & Branding**: As a researcher, I want an uncluttered, modern research workspace branded as LitSift2 with fast navigation across panels, sidebars, and activity views.
2. **Workbench Layout & Full-Width Rounded Bottom Panel**: As a researcher, I want the bottom panel to span edge-to-edge across the bottom of the screen underneath the sidebars and editor area, and above the status bar. The panel itself is enclosed in a box with rounded corners (`rounded-lg border border-[#2b2b2b]`), with a centered horizontal triple-dot (`···`) resize sash above it, a unified dark theme (`#181818`) across the bottom panel, left panel, right panel, and status bar, and VS Code-native pill tab styling (title case, no icons, active grey rounded pill).
3. **Local-First Persistence (Dexie.js v4 Blank Slate)**: Dexie.js v4 initialized as a clean, blank database container ready for custom schema definition.
4. **Document Inspection (PDF.js)**: As a researcher, I want to open and inspect paper PDFs directly within the application workbench.
5. **Scientific Typesetting (KaTeX)**: As a researcher, I want mathematical formulas and equations in abstracts and notes rendered accurately.
6. **Bleeding-Edge Tech Stack**: As a developer/maintainer, I want the codebase strictly running on React 19, TypeScript 5.7+, Vite 6, Tailwind CSS v4, and TanStack Table v8.
7. **Ultra-Minimal Welcome Screen & Unified Folder Workspace**: As a researcher opening LitSift2 without an active workspace, I want an ultra-minimal landing screen with a single action button ("Open Workspace"). Selecting any local folder (new or existing) binds the directory via the File System Access API, initializes the project named after that folder, and allows in-app project renaming.
8. **Agent-Triggered Workspace Operations**: As a researcher, I want the AI assistant in the right sidebar to autonomously trigger workspace onboarding when requested via natural language (deferred to later phase).
9. **Ultra-Minimal Paper Ingestion & Open Access Downloader**: As a researcher, I want an ultra-minimal search canvas in the editor area with a unified Omnibox supporting OA search and DOI/PMID/PMCID resolution, compact list rows with collapsible details, batch import categorized into Success and Failure groups, local drag-and-drop file support, and remaining on the search page for continuous corpus building.
10. **Activity Bar Integration & Formatted Paper Cards**: As a researcher, I want a dedicated Paper Search icon (`FileSearch`) in the Activity Bar to quickly jump to the search canvas (never auto-opening internal `litsift.json`), and beautifully formatted paper result cards featuring structured abstract headings (Background, Methods, Results, Conclusion) and interactive clickable badge pills for DOI, PMCID, PMID, and full-text JATS XML.
11. **Batch Selection Checkboxes & Selective Ingestion**: As a researcher reviewing search or batch import results, I want individual checkboxes per paper and a "Select All" checkbox in the group header with live selection counts, allowing me to selectively import papers via an "Import Selected (N)" action. Also, HTML formatting tags and entities in paper titles are automatically stripped and decoded.
12. **Tri-Format Paper Ingestion & Root PDF Workspace Storage**: As a researcher importing papers, I want the system to generate and organize synchronized representations cleanly across root and subfolders:
   - **Root PDFs (`/{title}.pdf`)**: Existing or newly downloaded PDFs reside directly in the workspace root, keeping them immediately accessible to external PDF workflows, file managers, and reference tools.
   - **Markdown Notes Directory (`markdown/{title}.md`)**: Human-readable Markdown representations reside in `markdown/`, featuring YAML frontmatter, typographic headers, structured abstract, and clean pipe tables.
   - **Internal Stable Tier (`.litsift/data/{id}.json` & `.litsift/llm/{id}.llm.txt`)**: Machine BioC JSON and token-optimized semantic XML envelopes reside inside hidden `.litsift/`, anchored by canonical `paperId` so that renaming or moving PDFs never breaks data extraction or LLM prompt injection.
   - **Clean Directory & Manifest Registry (`litsift.json`)**: An internal manifest links `paperId` with current dynamic file paths (`pdfPath`, `mdPath`), DOI, and article metadata, guaranteeing 100% portable restoration when the workspace folder is moved or opened in another tool.
13. **Minimalist Academic Paper Reader & Multi-Representation Switcher**: As a researcher reading a paper in the editor canvas, I want a pure, distraction-free reading experience by default with academic typography, native KaTeX formulas, clean pipe tables, and a restrained metadata header. Switching between primary representations (`Txt` and `PDF`) is done directly from the editor tab bar, while secondary representations (`LLM Context`, `JSON`, `Source`) are accessible via the editor action menu. Pure reading is strictly decoupled from downstream interaction (screening, annotations, chat).
14. **Enhanced Academic Reader UI/UX & Semantic Typography**: As a researcher reading papers in the central canvas, I want a deduplicated page layout without repeated titles, color-coded section headers for effortless visual navigation, highlighted corresponding authors with one-click email contact, and comfortable academic typography with low-strain contrast.
15. **Workspace Session State & Panel Layout Persistence**: As a researcher working in LitSift2, I want my open paper tabs, active reading tab, sidebar and bottom panel toggle/dimension states (primary sidebar width, secondary sidebar width, bottom panel height, and their respective open/closed and maximized states), and preferred reader representation automatically persisted across page reloads and browser sessions. Workbench layout states are restored synchronously on initial render (preventing layout reset or flash), persisting independently of folder handles, while workspace-specific sessions rehydrate smoothly without reverting to default layouts or triggering background permission exceptions.
16. **Ultra-Compact Reader Header & Unified Action Architecture**: As a researcher reading a paper, I want maximum vertical reading real estate by removing redundant toolbars and sub-headers. The editor tab bar directly hosts an ultra-minimal, borderless, icon-less single alternate-format text button (`PDF` when viewing markdown, `MD` when viewing PDF), styled consistently with the `...` action button. Companion machine formats (`LLM Context`, `BioC JSON`, `Source`) and external bibliographic links (Original Publisher Webpage, `DOI`, `Europe PMC`, `PubMed`) are cleanly tucked into the tab bar `...` (More Actions) menu. The paper reader header card contains only the essential article title, highlighted authors, journal/year, and two minimal badges: `[OPEN ACCESS]` and `[🔄 Re-fetch Article]`. All reading preferences (font size, font family, reading column width) are managed in a dedicated central Settings editor tab (`{ id: 'settings', title: 'Settings' }`) accessible from the Activity Bar and the `...` menu, ensuring the paper reading canvas begins immediately beneath the tab bar without visual clutter.
17. **Frictionless PDF Acquisition, Auto-Download & Local Attachment Modal**: As a researcher reading a paper without a companion PDF, I want an intuitive, minimal modal workflow to obtain or attach it. The editor tab bar shows `+PDF` when no PDF exists. The acquisition modal is strictly user-invoked (clicking `+PDF`, selecting "Attach Local PDF..." in `...` menu, or clicking "Attach or Download PDF" in the reader empty state), never automatically interrupting the user upon opening or switching tabs. Clicking `+PDF` or "Auto-Download OA" initiates background retrieval from Open Access sources (Europe PMC, PubMed Central) with step telemetry logged to the Output panel. If restricted, the modal provides a direct publisher link and drag-and-drop zone to attach their local PDF without obscuring the reading canvas.
18. **Inline Collapsible Table of Contents & Bottom-Anchored Sidebar Panels**: As a researcher navigating a paper corpus in the left Explorer panel, I want clicking an `.md` paper file to expand an inline collapsible Table of Contents directly underneath that file item, displaying primary sections (`H2`) and indented subsections (`H3`). Only one paper's TOC is expanded at a time; clicking another file automatically collapses the previous one. Clicking a section in the TOC smoothly scrolls the reading canvas to that section heading. While reading and scrolling, the TOC highlights the current section in viewport in real time using a subtle non-cluttering left border indicator. Furthermore, the Outline and Timeline sidebar accordions are anchored to the bottom of the left sidebar, preserving maximum vertical space for the active file tree and inline TOC.
19. **Continuous Multi-Page Academic PDF Reader & Selectable Text Layer**: As a researcher reviewing an acquired paper PDF, I want a modern, high-performance continuous vertical reading experience matching the distraction-free Markdown reader:
    - **Continuous Multi-Page Vertical Scroll**: Seamless vertical scrolling through all pages with lazy rendering/viewport virtualization so only visible and neighboring pages render high-res canvases, conserving memory.
    - **Selectable & Copyable Text Layer**: Crisp SVG/HTML text layer overlay (`pdfjsDist` `TextLayer`) precisely aligned over canvas pages, enabling researchers to select text, copy quotes, and extract citations.
    - **Unified Responsive Fit Button**: Single smart toggle button in the floating reader bar switching seamlessly between "Fit to Width" and "Fit to Page", with dynamic icon and tooltip reflection.
    - **Ultra-Minimal Floating Reading Controls**: Elimination of static toolbars in favor of a sleek, bottom-center floating control pill (page navigator with click-to-edit jump, zoom controls, and single fit toggle). Secondary viewer actions (Native Browser Viewer, Open in New Window) are cleanly placed into the Editor Tab Bar `...` (More Actions) menu.
    - **Bidirectional Format Rehydration**: Directly opening a `.pdf` file automatically searches and rehydrates its companion `{fileBase}.md` from the workspace, ensuring the Editor Tab Bar `MD` button immediately and reliably switches to Markdown reading view.
    - **Document Outline & Table of Contents Integration**: Native PDF bookmarks (`doc.getOutline()`) extracted and seamlessly surfaced in the Left Panel Table of Contents / Outline accordion when a PDF is active, enabling one-click navigation to chapters and sections.
20. **Unified Document Identity & Format-Aware Tab Deduplication**: As a researcher navigating between `.md` and `.pdf` representations in the Explorer and Tab Bar, I want clicking either representation of an already open paper to focus the existing tab and automatically switch to the requested format rather than spawning duplicate tabs for the same paper:
    - **Paper Identity Deduplication**: When a file (`{fileBase}.md` or `{fileBase}.pdf`) is clicked in the left Explorer, LitSift checks whether a tab with matching `fileBase` is already open.
    - **Format-Aware Focus**: If a tab for `{fileBase}` exists, it is activated and its viewing format is switched to match the clicked file (`pdf` if `.pdf` was clicked, `reading` if `.md` was clicked).
    - **Synchronized Tab Title**: The tab title dynamically updates to reflect the active format (`{fileBase}.md` or `{fileBase}.pdf`), eliminating confusion and tab clutter.

21. **Context-Aware Workspace Onboarding (PDF vs. Search & Import)**: As a researcher opening a folder workspace from the landing page:
    - **Empty Folder Sequence**: If the selected folder has no literature files (no PDFs), the app automatically opens the `Search & Import` canvas so the user can immediately find and import papers.
    - **Non-Empty Folder with PDF**: If the selected folder is not empty and contains one or more PDF files, the app automatically opens the PDF in the central editor canvas as an active tab (in PDF viewer mode), providing instant visual access to existing documents.

22. **Dynamic PDF Renaming & Cascade Synchronization**: As a researcher renaming paper PDFs (or requesting the AI assistant to rename them based on metadata):
    - **Cascade Renaming**: Renaming a PDF in the root (`/{oldName}.pdf` -> `/{newName}.pdf`) automatically cascades to its companion Markdown file (`markdown/{oldName}.md` -> `markdown/{newName}.md`), updates open tab titles and session state, and registers the change in `litsift.json`.
    - **Preserved Internal Associations**: Machine-readable BioC JSON and token-optimized LLM context remain stable under their persistent `paperId`, ensuring notes, data matrices, annotations, and AI screening history never break or orphan upon file renaming.
    - **External Rename Reconciliation**: When a PDF is renamed externally in the OS file manager, the system uses manifest bibliographic metadata (DOI, title, hash) to reconcile the PDF with its existing notes and companion files.

23. **Unified Paper Entity Explorer (De-duplicated Literature View)**: As a researcher browsing my workspace library in the left Explorer, I want papers that exist in multiple formats (e.g. PDF in root and Markdown in `markdown/`) to be consolidated into a single unified paper row:
    - **Clean Title Display**: Displays only the clean paper title without format badge pills or visual noise.
    - **Markdown-Default Opening**: When a paper has both formats available, clicking the row opens the Markdown reader (`reading` format) by default for optimal academic typography, KaTeX formula rendering, and TOC navigation, with the Editor Tab Bar `PDF` button available for immediate 1-click inspection of the original PDF.
    - **Format-Synchronized Explorer TOC**: When switching between Markdown and PDF views (via Editor Tab Bar or shortcut), the Explorer's expanded TOC automatically synchronizes to display the active format's navigation hierarchy—showing Markdown H2/H3 headings in Markdown view, and PDF document bookmarks with page numbers in PDF view.
    - **Zero Clutter**: Eliminates duplicate file rows in the Explorer while preserving full disk-level file access.

24. **Automatic PDF Manifest Registration & Structured Markdown Acquisition**: As a researcher opening a folder containing pre-existing or user-provided PDFs without structured companion files:
    - **Automatic Manifest Registration**: On folder open or refresh, unindexed PDFs in the root (or `papers/`) are automatically registered into `litsift.json` without altering their filenames or directory locations.
    - **Markdown Acquisition Modal**: When in PDF view and no companion Markdown exists, the Editor Tab Bar provides a `+MD` action (and clicking Markdown view triggers conversion) opening a dedicated modal dialog.
    - **Online DOI Resolution Strategy**: Scans the PDF text layer and metadata for a DOI, querying Open Access sources (Europe PMC & OpenAlex) to retrieve publisher-grade JATS Markdown, KaTeX formulas, and bibliographic metadata.
    - **User Confirmation Gate for Offline Conversion**: If online resolution is unavailable, paywalled, or fails, the modal notifies the user and explicitly asks for confirmation before initiating offline conversion. If the user declines ("Keep PDF Only"), the modal closes and the paper remains PDF-only.
    - **Offline Converted Badge**: If the user proceeds with offline extraction, the generated Markdown includes `isOfflineConverted: true` in frontmatter and displays an `Offline Converted` pill badge in the Markdown reader header to clearly indicate approximate layout/formatting.
    - **Output Telemetry Logging**: Streams acquisition stages, extracted identifiers, API calls, and conversion choices to the Output log in the bottom panel.

25. **Minimal Data Grid Workspace & Experimental Matrix UI**: As a researcher conducting extraction and data structuring (e.g. phage isolation data, biological measurements, or literature synthesis):
    - **First-Class Editor Tab & Activity Bar Navigation**: A dedicated Data Grid button (`Table2`) in the Activity Bar opens or focuses the Data Grid tab in the central editor canvas.
    - **Minimal & Non-Verbose Header Controls**: A clean 36px header bar with editable grid title, row/column stats, and direct actions (`Import CSV`, `Import Schema`, `Export Schema`, `+ Column`, `Corpus Fields`).
    - **Empty Launchpad State**: When no data or schema is loaded, a distraction-free launchpad presents quick access buttons to import CSV, import schema only, build schema from scratch, or extract fields from the active PMC/manifest environment.
    - **Domain-Specific & Multi-Row Observation Model**: Supports multiple observation rows per paper (e.g., multiple isolates, host challenges, or assays sharing an `Article DOI`), decoupling tabular data from strict 1:1 paper rows.
    - **General-Purpose Columns & Core Grid Operations**: Columns remain general-purpose text/values without rigid typing, supporting inline renaming, multi-mode column sorting (ascending/descending), interactive column text filtering, and drag-and-drop column reordering.
    - **DOI Auto-Fill & Workspace Linking**: Entering or selecting an Article DOI resolves metadata against cached workspace files (`.litsift/data/{id}.json`) and Europe PMC, auto-populating companion columns (`Corresponding Author`, `Author Email`, `Author Institution`, `Author ORCID`, `Paper Title`, etc.). A granular Corpus Fields dropdown allows selecting individual PMC fields to append non-destructively to an existing matrix, with automatic row backfilling.
    - **Multi-Grid & Reusable Schema Templates**: Supports opening and switching between multiple `.csv` grid files in the workspace alongside reusable `.schema.json` templates, with a dedicated Delete / Clear Grid action to reset to the Launchpad.
    - **Grid State Auto-Persistence**: Automatically saves active grid state (title, columns, rows) to persistent workspace storage and restores open Data Grid tabs upon browser refresh.
    - **Stable Cell Focus & Keyboard Navigation**: Isolated cell input architecture preventing DOM remounts and focus loss during rapid keystroke entry.

26. **Bottom Panel Contextual Filtered Data Grid**: As a researcher reviewing and extracting data while reading a paper:
    - **Conditional Tab Visibility**: The bottom panel renders a contextual `Data Grid` tab alongside `Output` strictly when an academic paper tab (Markdown or PDF) is actively being viewed in the editor. When non-paper tabs (Welcome, Search & Import, Settings, or full Data Grid canvas) are active, the tab is hidden and the bottom panel defaults cleanly to `Output`.
    - **Dynamic Row Filtering by Paper**: The bottom panel grid displays the shared active workspace data matrix filtered to only show rows relevant to the currently open paper (matching by Article DOI or paper title).
    - **Ultra-Minimal MS Access Style Layout**:
        - Elimination of the sub-header bar (no redundant grid title, "N rows for this paper" badge, DOI tag, or open-main-grid button).
        - No intrusive sorting, filtering menus, or corpus fields popovers in the bottom panel.
        - **Left-Side Row Index & Delete Action**: The row delete button is housed inside the left `#` index column (visible on row hover), matching the main grid design and eliminating redundant right-side columns.
        - **Drag-and-Drop Column Reordering**: Native HTML5 draggable headers with drop indicators allow effortless horizontal reordering of columns in the bottom panel.
        - **Reliable Column Operations**: Inline renaming and immediate column deletion without blocking alerts or bubbling conflicts.
        - **Right-Side "+ Column" Button**: An inline `+` column header at the far right of the table header to instantly add new custom columns.
        - **Bottom "+ Row" Insertion Row**: An MS Access-style row at the bottom of the table (`*` / `+ New Row`) allowing one-click addition of observation rows pre-filled with the active paper's DOI and metadata.
        - **Interactive Column Width Resizing**: Right-edge draggable resize sashes on each column header allow clicking and dragging to adjust individual column widths interactively.
        - **True Horizontal Scrolling & Compact Row Height**: Uses `min-w-max` table layout with adjustable column widths so columns never compress, providing smooth horizontal scrolling alongside compact academic row height (`~28px`).
    - **Bidirectional Shared State**: Edits made to observation cells, new rows, or new columns in the bottom panel immediately persist to the workspace grid state and synchronize with the main `DataGridWorkspace`.
    - **Native Bottom Panel Aesthetics**: Conforms strictly to VS Code pill tab styling, `#181818` dark theme, `#2b2b2b` borders, and maximum vertical data density.

27. **Clean Literature Agent Architecture & Legacy Crystallizer Purge**: As a researcher interacting with the right sidebar AI assistant:
    - **Legacy Purge**: Complete removal of the legacy Dialectic "Idea Crystallizer" concepts (Socratic assumption probing, Concept Canvas state, staged proposal diffs, diagnostic inquiry forms, and specification crystallization).
    - **Clean Agent Engine**: A focused, lightweight ReAct agent engine with clean tool registration, standard message streaming, and telemetry dispatch to the bottom panel.
    - **Domain Neutral System Prompt**: Grounded, neutral baseline prompt without hardcoded persona or socratic bias, ready for modular tools and research assistance.

28. **Dual-Pipeline Model Tiering Architecture (Frontier Dense vs. Local Iterative)**: As a researcher configuring my AI workbench in Settings:
    - **Explicit User Model Control**: The user explicitly chooses their model and provider in Settings or the chat model selector; the system never switches or overrides the model automatically.
    - **Frontier Pipeline (`frontier-dense`)**:
        - Specifically optimized for cloud frontier models (Google Gemini Pro/Flash, Claude 3.5/3.7 via OpenRouter) featuring 1M+ token context windows and strict rate limits (RPM/RPD quotas).
        - Execution design: Low-iteration, high-context packing (max 2–3 iterations). Emphasizes bulk document loading, holistic cross-paper synthesis, and batched state mutations to conserve API rate limits.
    - **Local Pipeline (`local-iterative`)**:
        - Specifically optimized for local or fast open-weight models (Ollama, LM Studio, local vLLM, fast OpenRouter models like Llama 3 / Qwen 2.5) featuring smaller context windows (8k–32k) and unlimited free RPM.
        - Execution design: High-iteration, narrow-context micro-stepping (max 20–30 iterations). Emphasizes step-by-step tool calling (e.g. read one section, extract one row) to maintain high schema accuracy and zero GPU memory overflow.
    - **Multi-Provider Client Abstraction**:
        - Native Google Gemini REST client (existing).
        - OpenAI-compatible REST client supporting standard `/v1/chat/completions` with tool calling for Ollama (`http://localhost:11434/v1`), LM Studio (`http://localhost:1234/v1`), and OpenRouter (`https://openrouter.ai/api/v1`).
    - **Pipeline Strategy Pattern**:
        - Clean strategy interface (`AgentPipelineStrategy`) decoupling prompt instructions, iteration caps, provider client, and tool exposure from the underlying ReAct loop.

29. **Minimal Chat Performance Metrics & Telemetry Bar**: As a researcher querying the AI assistant in the right sidebar:
    - **Minimal Icon-Less Text Presentation**: Each completed model response renders an ultra-subtle, dot-separated monospace telemetry line (`font-mono text-[10.5px] text-[#666666]`):
      `{t/s} t/s · {ttft}ms ttft · {totalTime}s · {contextTokens} ctx`
    - **Quiet Hover Interaction**: Displayed at low contrast (`opacity-60`) by default, smoothly brightening on turn hover (`group-hover/turn:opacity-100`), placed directly inline with message actions (Copy, Delete).
    - **Dual-Sourced Metric Accuracy**:
        - Native API Token Usage: Ingests ground-truth token accounting from Google Gemini `usageMetadata` (`promptTokenCount`, `candidatesTokenCount`) and OpenAI/OpenRouter `usage` via `stream_options: { include_usage: true }`.
        - High-Resolution Client Latency: Measures true user-perceived TTFT and overall turn duration via `performance.now()`.
        - Accurate Generation Speed: Computes exact tokens/second using API output tokens divided by active streaming duration.
    - **Multi-Step ReAct Support**: Accumulates tokens and latency across multi-turn ReAct loops so researchers see accurate total turn performance.

30. **Real-Time Agent Streaming (Thinking & Content)**: As a researcher conversing with the AI assistant in the right sidebar:
    - **Real-Time Token Streaming**: Both reasoning thinking tokens (`<thought>` / `reasoning_content`) and final answer text stream token-by-token across Server-Sent Events (SSE) directly into the UI, giving immediate visual feedback with a blinking pulse cursor.
    - **Live Thought Disclosure**: Thought tokens stream live into the expandable `ReasoningDisclosure` drawer, indicating "Thinking & evaluating constraints..." while reasoning is in progress.
    - **Streaming Tool Call Assembly**: In multi-step ReAct loops, tool call arguments are assembled incrementally in the background without UI stutter, activating the tool badge and executing cleanly before streaming subsequent synthetic responses.
- **Story 31: Beautiful & Minimal Unboxed Thinking Presentation**
  - As a researcher reading complex chain-of-thought rationale,
  - I want thinking to be formatted with clear markdown and LaTeX hierarchy rather than raw unformatted text,
  - Without heavy container boxes or intrusive borders, using a minimal muted left-rail styling that seamlessly distinguishes intermediate reasoning from the primary response.
  - Acceptance Criteria:
    - **No Enclosing Box**: Remove the heavy dark background box and surrounding border (`bg-[#161616] border border-[#282828]`).
    - **Minimal Left-Rail Accent**: Render the expanded thinking area indented with a subtle vertical line (`border-l border-[#2e2e2e] pl-3.5 my-2`).
    - **Rich Markdown & LaTeX Rendering**: Format lists, bold terms, headers, inline math, and code blocks using `MarkdownAndLatexRenderer` with muted typography (`text-[#888888] text-[11.5px] [&_strong]:text-[#cccccc] space-y-1.5`).
    - **Live Streaming Blinking Cursor**: Maintain smooth live cursor rendering while streaming tokens.
    - **Dynamic Expansion Lifecycle**: Automatically uncollapse the thinking area while thinking tokens are streaming, and automatically collapse it when thinking is done (showing duration e.g. "Thought for 5.7s"), allowing user manual toggle at any point.
- **Story 32: Clean LaTeX & Math Formatting Integrity**
  - As a researcher reviewing scientific prose containing mathematical equations,
  - I want display and inline LaTeX math formulas to render seamlessly without breaking paragraphs, severing sentences, or adding heavy card boxes around equations.
  - Acceptance Criteria:
    - **No Mid-Sentence Paragraph Breaking**: Block display math (`$$...$$`) must only be treated as a block when on its own line/paragraph. When `$$...$$` occurs inline within a sentence, render it inline without splitting the paragraph into disconnected pieces.
    - **Clean Unboxed Math Typography**: Remove the heavy dark background and border (`bg-[#151515] border border-[#262626] rounded-md`) from display math, keeping it clean, unboxed, and centered (`my-2.5 py-1 text-center overflow-x-auto`).
    - **System Prompt Delimiter Escaping**: Ensure system prompts enclose math delimiter examples in code backticks (`` `inline $...$` and `display $$...$$` ``) to prevent LLM backends from outputting raw, unescaped meta-delimiters when describing their capabilities.

- **Story 33: Workspace Perception & Paper Reading Agent Tools (Atomic-First)**
  - As a researcher querying the AI assistant in the right sidebar,
  - I want the agent to perceive my active workspace library and read papers section-by-section using atomic, local-friendly tools,
  - So that both local models (Ollama, LM Studio) and cloud frontier models (Gemini, Claude) can accurately answer questions about papers and cite findings without hallucinating or running out of context.
  - Acceptance Criteria:
    - **Tool Registry Context Injection**: Pass `workspaceDirHandle` and `activePaperContext` (active tab fileBase, title, DOI) into `executeToolCall` in `agentLoop.ts`.
    - **`workspace_get_status`**: Returns an ultra-lightweight environment snapshot (active project name, paper counts, and currently focused paper tab).
    - **`workspace_get_manifest`**: Reads `litsift.json`, returning registered papers (`id`, `title`, `doi`, `pdfPath`, `mdPath`) with clean field projection and constructive error guidance if no workspace is open.
    - **`workspace_list_files`**: Lists workspace files filtered by type (`markdown`, `pdf`, `grid`, `all`) with default pagination limit (20) and `hasMore` indication.
    - **`workspace_read_file`**: Reads raw text from arbitrary project notes, CSVs, or markdown files in the folder with size safety.
    - **`workspace_save_note`**: Saves agent-generated summaries or notes (markdown files) to the active workspace folder.
    - **`workspace_rename_paper`**: Executes cascade renaming across root PDF and companion Markdown files via `renamePaperWithCascade` without breaking canonical `.litsift/` data IDs.
    - **`paper_get_metadata`**: Reads frontmatter, authors, journal, year, DOI, and structured abstract for a specified `paperId` or `doi`. If not found, returns available valid paper IDs.
    - **`paper_list_sections`**: Returns the list of section headings/TOC for a specified paper, enabling targeted reading without context bloat.
    - **`paper_read_section`**: Reads the text content of a specific section (e.g. *Methods*, *Results*). If section name is not found, returns available valid section headings for self-healing.
    - **`paper_search_text`**: Performs token-efficient keyword/snippet search across paper text, returning matching paragraphs with parent section names for needle-in-a-haystack scientific queries.
    - **`paper_read_full_context`**: Reads `.litsift/llm/{id}.llm.txt` for frontier single-shot full context.
    - **Active Tab Fallback**: All `paper_*` tools make `paperId` optional, automatically resolving to `context.activePaperContext` if omitted so researchers can query the open reading canvas directly.
    - **Live Mutation Synchronization & Explorer Refresh**: Pass `onRefreshWorkspace` via `ToolExecutionContext` so that agent mutations (`workspace_save_note`, `workspace_rename_paper`) immediately trigger a directory re-scan in the Explorer without requiring page reloads, accompanied by an explicit manual refresh icon in the Explorer header bar.
    - **Adherence to Best Practices**: Flat schemas, negative guidance in descriptions, constructive self-healing errors, zero token bloat.

- **Story 34: Immediate Agent Execution Kill Switch & Safe Stream Abort**
  - As a researcher observing the agent generating a response or executing tools in the chat UI,
  - I want an immediate kill switch to cancel and stop the execution mid-flight,
  - So that I can halt runaway loops, stop unneeded tool calls, or rephrase my prompt without waiting for generation to finish or refreshing the page.
  - Acceptance Criteria:
    - **Dynamic Button Morph**: When `isLoading` is true, the `ArrowUp` send button in `ChatPromptInput.tsx` morphs into an active, clickable Stop button (`Square` icon) with tooltip `"Stop generation (Esc)"`.
    - **Keyboard Shortcut**: Pressing `Escape` while typing or during active generation immediately fires the abort sequence.
    - **Native Abort Termination**: Calling `abortExecution()` triggers `AbortController.abort()`, terminating active HTTP fetch connections and closing SSE stream readers instantly at the browser network socket level.
    - **Tool Chain Interruption**: The agent loop checks `signal.aborted` before each tool execution, immediately halting pending tools and preventing unintended workspace mutations.
    - **Graceful Termination & Data Preservation**: User cancellation is caught cleanly without displaying false-positive red API error banners; already streamed thinking, content, and tool results are preserved in the conversation transcript.
    - **State Unlocking**: Both `isAgentExecuting` and `isLoading` are guaranteed to reset to `false` in `finally` blocks, immediately freeing the chat input for the next prompt.

- **Story 35: Generic OpenAI-Compatible Endpoint, NVIDIA NIM Integration & Resilient 429 Handling**
  - As a researcher utilizing diverse local, cloud, or specialized inference providers (e.g. NVIDIA NIM with free API credits, OpenRouter, or self-hosted vLLM),
  - I want to configure a generic OpenAI-compatible endpoint URL and API key with automatic environment detection (`NVIDIA_API_KEY`), select NVIDIA models directly, and receive actionable guidance instead of raw cryptic failures when rate limits (HTTP 429) occur,
  - So that I can seamlessly switch to high-performance free models and never get stranded when an external provider quota is exhausted.
  - Acceptance Criteria:
    - **Environment & Build Integration**: Expose `NVIDIA_API_KEY` through `vite.config.ts` (`import.meta.env.VITE_NVIDIA_API_KEY`) and `.env.example` so system environment variables are seamlessly recognized in-browser without manual copy-pasting.
    - **Generic Endpoint & API Key Storage**: Support storing and retrieving a generic endpoint API key in `localStorage` (`litsift_generic_endpoint_api_key`) and detecting environment keys (`NVIDIA_API_KEY`, `OPENAI_API_KEY`, `GENERIC_ENDPOINT_API_KEY`) in `openAiCompatibleService.ts`.
    - **Dynamic Endpoint Presets in Settings**: Provide intuitive preset options in `SettingsPage.tsx` (Local Ollama `http://localhost:11434/v1`, NVIDIA NIM `https://integrate.api.nvidia.com/v1`, OpenRouter `https://openrouter.ai/api/v1`, Custom) alongside API key inputs with active environment detection badges.
    - **Direct NVIDIA NIM Model Availability**: Add NVIDIA NIM models (e.g. `nvidia/llama-3.1-nemotron-70b-instruct`) to `QUICK_MODELS` in `src/types/chat.ts` with direct endpoint routing.
    - **Structured 429 Rate Limit Handling**: In `openAiCompatibleService.ts` and `agentLoop.ts`, intercept HTTP 429 responses and distinguish daily hard quota exhaustion (`free-models-per-day`) from temporary burst rate limits, returning clean, helpful guidance.
    - **Actionable Chat UI Error Banner**: In `AgentTurnItem.tsx`, format 429 errors with an actionable suggestion (e.g., switch to Gemini or NVIDIA NIM) with a 1-click model switch button.

- **Story 36: Custom Model Definition, Saved Presets in Settings & Minimalist Model Selector UI**
  - As a researcher wishing to run custom or specialized models (e.g. `nvidia/nemotron-3.5-lightning-30b-a3b`, `meta/llama-3.3-70b-instruct`, or local Ollama tags),
  - I want to freely specify and save custom model configurations in Settings for later quick use, and choose them from a clean, uncluttered model selector popover without distracting side badge tags,
  - So that I can manage a personalized library of inference models and switch between them effortlessly during chat sessions.
  - Acceptance Criteria:
    - **Minimal Model Selector Popover**: Remove right-side badges ([Google AI], [NVIDIA], [OpenRouter]) from `ModelSelectorPopover.tsx`, displaying clean model titles alongside active selection checkmarks.
    - **Saved Model Presets Storage**: Define `SavedModelPreset` (`{ id, name, modelId, endpointUrl?, tier? }`) persisted in `localStorage` (`litsift_saved_model_presets`).
    - **Custom Model Management in Settings**: In `SettingsPage.tsx`, provide an intuitive "Saved Model Presets" manager allowing researchers to input a model ID (e.g. `nvidia/nemotron-3.5-lightning-30b-a3b`), optional friendly display name, and bind it to the active endpoint with an "Add Model Preset" action, alongside a list of existing saved models with delete and set-active controls.
    - **Dynamic Quick Selection**: All saved model presets are dynamically surfaced in `ModelSelectorPopover.tsx` and `useChat.ts` for immediate 1-click selection during chat.
    - **Execution Resolution**: In `agentLoop.ts`, resolve custom model presets so requests automatically use their associated endpoint URL, API key, and strategy tier.
    - **Configure Models Action**: Ensure clicking "Configure Models..." in the popover opens or focuses the Settings tab directly.

- **Story 37: Vite Dev Server Proxy for NVIDIA NIM & CORS-Restricted Endpoints**
  - As a researcher using hosted NVIDIA NIM models directly from the LitSift2 browser workbench,
  - I want requests to `https://integrate.api.nvidia.com` to be seamlessly proxied through the local Vite development server,
  - So that browser Cross-Origin Resource Sharing (CORS) preflight blocks (`Failed to fetch`) are eliminated without requiring manual browser flag overrides or third-party extensions.
  - Acceptance Criteria:
    - **Vite Server & Preview Proxy**: In `vite.config.ts`, configure `/api/nvidia` proxy rules targeting `https://integrate.api.nvidia.com` with `changeOrigin: true` and path rewriting.
    - **Transparent URL Rewriting**: In `src/services/openAiCompatibleService.ts`, transparently resolve `https://integrate.api.nvidia.com` endpoints to `/api/nvidia` in browser mode across streaming chat completions, tool calling, and models inspection.
- **Story 38: Data Grid & Tabular Extraction Agent Tools (Atomic-First)**
  - As a researcher synthesizing literature and extracting experimental parameters across papers,
  - I want the AI assistant in the right sidebar to inspect, modify, and populate the active workspace Data Grid using atomic, local-friendly tools,
  - So that experimental observations (e.g. host strains, phage titers, burst sizes, biological metrics) can be extracted directly into the matrix with provenance automatically linked to the source paper.
  - Acceptance Criteria:
    - **`grid_get_schema`**: Returns active grid title, defined columns (`id`, `name`, `type`, `isMetadata`), and total row count.
    - **`grid_get_rows`**: Queries rows with optional paper DOI or title filter and pagination (`limit`, `offset`), returning lean row representations.
    - **`grid_add_columns`**: Appends new custom observation columns to the grid schema with type defaults and deduplicated column names.
    - **`grid_insert_rows`**: Inserts one or more observation rows with automatic DOI/title provenance linking to the active paper tab, respecting observation idempotency.
    - **`grid_update_cell`**: Updates or corrects a specific cell value in an existing row identified by `rowId` and `columnId`.
    - **`grid_delete_rows`**: Deletes one or more observation rows by row ID or paper DOI filter, providing essential error correction and pruning capabilities.
    - **`grid_clear`**: Resets or initializes the active matrix with custom titles and starting columns for fresh literature screening sessions.
    - **Reactive Real-Time UI Synchronization**: All grid mutations dispatch `'litsift-grid-state-changed'` via `gridStateService`, immediately rendering updates across the bottom contextual Data Grid and main Data Grid workspace without page refresh.
    - **Adherence to Best Practices**: Flat schemas, negative guidance in descriptions, constructive self-healing errors on missing column/row IDs, and token budgeting.

- **Story 39: Unified Global Typography & Interface Scaling**
  - As a researcher working across different displays, lighting conditions, or accessibility requirements,
  - I want a single, unified global typography setting for both font family and font size scaling that applies everywhere across the entire application—including the scientific paper reader, sidebars, data grids, and chat panels,
  - Replacing disjointed per-reader font controls with one clean, coherent global typography preference.
  - Acceptance Criteria:
    - **Single Unified Model**: Define `GlobalTypographyPreferences` (`fontFamily`: `'system'` | `'inter'` | `'serif'` | `'mono'`, `fontSizeScale`: `'small'` | `'medium'` | `'large'` | `'xlarge'`) persisted in `localStorage` (`'litsift_global_typography'`). `'system'` dynamically matches the user's native operating system UI font (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable", "Segoe UI", Roboto, sans-serif`) with default value `'system'` and zero backward compatibility shims for legacy `'sans'`. `'inter'` imports and renders the authentic Google Fonts `Inter` webfont.
    - **Retire Paper-Specific Font Duplication**: Remove redundant `fontSize` and `fontFamily` controls from the paper reader section in `SettingsPage.tsx` and refactor `MarkdownReaderView.tsx` to naturally inherit the global typography. Retain only reading column width (`columnWidth`: `'normal'` | `'wide'`) under reader layout.
    - **Non-Destructive Global Font Scaling**: Dynamically update `--litsift-global-font-family` CSS variable and root font size (`document.documentElement.style.fontSize`: `14px` [Compact], `16px` [Default], `18px` [Comfortable], `20px` [Expanded]), strictly prohibiting CSS `zoom` which distorts full-viewport dimensions (`100vw`/`100vh`) and breaks mouse drag coordinates for sash splitters. All `rem`-based font sizes (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`) and reader typography scale smoothly across the workbench without shrinking the application box or clipping behind browser window edges.
    - **Zero-Flicker Initialization**: Synchronously apply stored global typography preferences before main app render.
    - **Settings Page Controls & Document Canvas Cohesion**: Provide an intuitive "Global Interface Typography" card section in `SettingsPage.tsx` with responsive pill selectors for font size scaling and typography styles, supporting reset to defaults. Ensure `SettingsPage.tsx` uses the standard document canvas background (`#1f1f1f`) with `#181818` card containers, seamlessly matching active editor tab curvature and paper reading canvases.

---

## 4. Explicit Out-of-Scope (MVP)
- Premature database schema enforcement (Dexie database is kept in a clean blank state until custom schema is provided).
- Multi-user collaboration with cloud backend sync (PostgreSQL/Supabase) — deferred to post-MVP.
- Paid external bibliographic API integrations (Crossref, Semantic Scholar, OpenAlex).

---

## 5. Tech Stack & Architecture
- **UI Framework**: React 19 (`react`, `react-dom`)
- **Language**: TypeScript 5.7+ (`typescript`, strict typing)
- **Bundler & Dev Server**: Vite 6 (`vite`, `@vitejs/plugin-react`)
- **Styling**: Tailwind CSS v4 (`tailwindcss`, `@tailwindcss/vite`)
- **Tabular Data Engine**: TanStack Table v8 (`@tanstack/react-table`)
- **Document Viewing**: PDF.js (`pdfjs-dist`)
- **Math Engine**: KaTeX (`katex`, `@types/katex`)
- **Layout Architecture**: Full-width edge-to-edge bottom panel spanning underneath top tiles (Left Sidebar + Editor Area + Right Sidebar) and above the Status Bar. The bottom panel is housed in a rounded box (`rounded-lg border border-[#2b2b2b]`) with an inter-panel horizontal sash featuring a centered `···` cursor handle. Unified dark theme (`#181818`) across Left Sidebar, Right Sidebar, Bottom Panel, and Status Bar; consistent central reading canvas background (`#1f1f1f`) across both Markdown and continuous PDF viewer. Authentic VS Code tab aesthetics (title case tabs without icons, rounded pill active indicator, compact right-aligned window actions). Continuous PDF rendering uses an IntersectionObserver lifecycle tied to document load completion with scroll fallbacks for responsive, jitter-free multi-page rendering.

---

## 6. Primary Data Models (Deferred / Blank Slate)
```typescript
// Blank Dexie v4 container — custom schema deferred by user request
export class LitSiftDatabase extends Dexie {
  constructor() {
    super('LitSift2Database');
  }
}
```

