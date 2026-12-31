# LitSift Core Features

LitSift is an AI-assisted literature research workbench. It brings paper discovery, local workspace management, source review, structured extraction, and human verification into one browser application.

The central product idea is simple: use AI to accelerate literature work while keeping the researcher in control of the sources, extracted values, model configuration, and final decisions.

## 1. Research workspace

LitSift uses a local folder as the working research space. The application can scan and manage files through the browser File System Access API when the browser supports it.

The workspace layer supports:

- Opening and creating research folders.
- Scanning files and folders into a navigable workspace model.
- Remembering the active workspace between sessions.
- Creating, reading, writing, renaming, and deleting workspace files.
- Tracking PDFs, Markdown files, CSV/TSV tables, and related research artifacts.
- Maintaining a workspace manifest for paper metadata, extraction state, and application-specific relationships.
- Synchronizing changes made through the UI with the local workspace.

This makes the product useful for research work that needs local ownership of source documents instead of uploading an entire folder to a hosted service.

## 2. Paper discovery and ingestion

The ingestion workflow accepts several ways of finding or adding papers:

- Search through the paper search canvas.
- Resolve DOI, PMID, URL, or other supported identifiers.
- Search open-access sources and download available papers.
- Import local PDFs and Markdown files.
- Ingest MinerU-style Markdown/ZIP outputs.
- Resolve and cache bibliographic metadata for workspace papers.

The ingestion services normalize paper identifiers, resolve metadata, handle open-access downloads, and register papers in the workspace manifest. A user can therefore move from a paper identifier or downloaded file to a reviewable workspace item without manually maintaining a separate spreadsheet of source metadata.

## 3. Paper triage

Papers can be organized into triage statuses (`pending`, `done`, `review`, or `deleted`) through the triage interface.

The triage workflow includes:

- Status changes for individual papers.
- Batch status changes for multiple papers.
- Drag-and-drop movement between status groups.
- Expandable paper rows and inline table-of-contents sections.
- Rename and delete actions.
- Undo and redo support for triage actions.
- Persistence of triage state in the workspace manifest.

This turns an unstructured folder of downloaded papers into a manageable review queue.

## 4. PDF and Markdown reading

LitSift provides separate reader experiences for PDF and Markdown sources.

The reading tools support:

- PDF page rendering and navigation.
- Markdown rendering with headings, tables, code, and mathematical notation.
- Table of contents navigation.
- Search and reader controls.
- Paper metadata and source context.
- PDF-to-Markdown acquisition when a text representation is needed.
- Non-destructive companion Markdown forking (`<originBase>_edit_<n>.md` with optional `_assets/` copy via `markdownForkService.ts`), keeping PDF-linked extracted Markdown immutable.
- Markdown acquisition and conversion workflows.
- Reader-side provenance and evidence navigation.

The reader is designed to keep source inspection close to extraction. A researcher can review the original text, inspect a highlighted passage, and move back to the structured result without leaving the workbench.

## 5. Structured evidence extraction

The grid is the main structured-output surface. Users can define columns, configure schema keys, and extract evidence from papers into rows and cells.

Grid capabilities include:

- Configurable columns and extraction fields.
- Schema-key configuration for structured model output.
- Cell editing and selection.
- Copy, paste, and multi-cell operations.
- Column visibility controls.
- Column merging.
- Grid history with undo and redo.
- CSV/TSV-oriented workflows.
- Persisted active grid state.
- Export-oriented data handling.

The grid is not just a display of model output. It is intended to be a review surface where extracted values can be edited, compared, and traced back to the source.

## 6. Provenance and evidence review

LitSift models extracted information as evidence rather than as unexplained answers. Provenance records can include source file identity, quoted text, page or location information, and an anchor used to navigate back to the source.

The provenance workflow supports:

- Storing evidence quotes alongside extracted values.
- Normalizing text for matching and comparison.
- Previewing evidence from grid or chat interactions.
- Navigating from a result to the corresponding reader location.
- Highlighting source passages in the reading experience.

This gives the researcher a practical way to ask, “Where did this value come from?” before accepting it.

## 7. AI chat and agent-assisted research

The chat experience provides an AI control surface for research tasks. It supports multi-turn conversations, context attachments, model selection, tool execution, reasoning disclosure, follow-up suggestions, and performance information.

The agent can work with tools for several domains:

- Workspace and file operations.
- Paper search, reading, and metadata operations.
- Grid and extraction operations.
- UI navigation and workbench actions.
- Meta-tools for loading tool suites when appropriate.

Tool activity is shown as a timeline rather than hidden behind a single answer. Users can inspect tool calls, results, reasoning segments, and the resulting changes to the workspace or grid.

## 8. Multiple model providers

The settings interface supports hosted and local model configurations. The codebase includes provider handling for Google Gemini and OpenAI-compatible endpoints, including local tools such as Ollama or LM Studio and compatible hosted endpoints.

Users can configure:

- Active model presets.
- Provider endpoints.
- API keys.
- Thinking effort.
- Dedicated extraction model settings.
- Local versus frontier model behavior.
- Optional meta-tooling.

The application separates model configuration from the rest of the research workflow, so a user can change providers without changing the workspace or extraction schema.

## 9. Adaptive agent strategies

The agent chooses a strategy based on the selected model target:

- Frontier models receive a broad tool surface and a strategy tuned for larger context windows.
- Local or smaller-context models use a more iterative strategy with tighter tool exposure and a larger iteration allowance.

The strategy layer controls system prompts, exposed tools, and iteration limits. This allows the same research workflow to work with different model capabilities instead of assuming one provider or context-window size.

## 10. Context-aware extraction

Before a model call, LitSift assembles context from the current turn, ambient workspace information, attachments, active paper state, and relevant source text. The context services calculate safe budgets, compact conversation history, and prune working-loop messages when necessary.

This helps prevent oversized prompts and keeps source context relevant to the current task.

## 11. Workbench layout and session continuity

The interface is organized as a workbench rather than a single page. It includes:

- A title bar and global controls.
- Primary and secondary sidebars.
- Editor tabs.
- Reader and editor surfaces.
- A bottom panel for output, telemetry, and data grid work.
- A status bar.

Layout state, active tabs, theme (`'dark' | 'light' | 'system'` via `@discoveraniket/workbench-ui` and `--vs-*` tokens), model settings, grid state, triage state, and chat sessions are persisted through focused services, browser storage, and `.litsift/state.json` portable snapshots. The workbench shell wraps `@discoveraniket/workbench-ui`'s `WorkbenchShell` (`WorkbenchTiles.tsx`).

## 12. Human-controlled automation

The product automates repetitive work—searching, downloading, parsing, extracting, and organizing—but keeps important decisions visible and editable:

- The researcher selects the provider and model.
- The researcher controls the workspace and source files.
- Tool calls are visible.
- Grid results can be edited.
- Evidence can be inspected.
- Triage actions can be undone.

LitSift is therefore best understood as an AI research assistant and verification workbench, not an unattended literature-review pipeline.

## Current limitations

- Model-backed features depend on provider availability and credentials.
- Browser File System Access features depend on browser support and user permissions.
- External provider calls are intentionally kept out of the automated unit-test suite.
- Large PDF and application bundles may produce build-size warnings (for example `pdfjs-dist` and `katex`).
