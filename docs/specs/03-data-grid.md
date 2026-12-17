# Domain Spec: Data Grid & Tabular Extraction

## 1. Overview
The bottom panel and editor workspace house a high-density, MS Access / Excel-style data grid powered by TanStack Table v8 (`@tanstack/react-table`). It enables structured scientific screening, extraction, and parameter comparison.

## 2. Core Architecture
- `src/services/gridStateService.ts`: Core active grid state container, schema definitions, and reactive event bus (`litsift-grid-state-changed`).
- `src/services/gridHistoryManager.ts`: Centralized immutable snapshot transaction stack managing past/present/future states for full Undo/Redo.
- `src/hooks/useGridHistory.ts`: React hook managing history subscriptions, `canUndo`/`canRedo` booleans, and keyboard shortcuts (`Ctrl+Z` / `Ctrl+Y`).
- `src/components/grid/DataGridWorkspace.tsx`: Main editor tab grid view with search, filter, column management, and history controls.
- `src/components/layout/BottomPanelDataGrid.tsx`: Docked bottom panel grid view.
- `src/utils/gridOperations.ts`: Pure operations module for row splitting, configurable column merge, and bullet-separated row merge.
- `src/components/grid/GridSelectionToolbar.tsx`: Minimalist, glowing floating action toolbar with contextual controls.
- `src/components/grid/MergeColumnsModal.tsx`: Configurable column merge modal with live preview, delimiter choices (bullet default, pipe, comma, space, hyphen, custom), and source pruning.
- `src/agent/tools/gridTools.ts`: 11 programmatic tools enabling agents to read and modify grid state as atomic transactions.

## 3. Grid Invariants
- **Editable Cells with Fast Keyboard Flow**: Click-to-edit with Enter/Tab navigation, instant auto-persistence, and focus restoration.
- **Grid-Bound Schema Key & Row Granularity**: `ActiveGridState` owns optional `rowKeyColumnIds` and `rowGranularity` (`'per_combination' | 'one_per_primary'`), configurable via `Configure Schema Row Key...` inside the main Data Grid's `[...]` overflow menu (`SchemaKeyConfigModal.tsx`) and resolved via `resolveSchemaContract()` with automatic left-to-right identifier inference as fallback.
- **Dynamic Columns & Pruning**: User or agent can dynamically add columns (`grid_add_columns`), delete columns (`grid_delete_columns`), reorder via drag-and-drop, filter values, and resize widths.
- **Paper Provenance Linking & Standalone Tables**: Extraction grids default to including `Article DOI` as the primary provenance identifier (`isMetadata: true`). `Paper Title` is optional and never automatically forced. Users can also create pure standalone tables without any paper provenance (`includeProvenance: false`).
- **Reactive Persistence**: Any cell change or row addition syncs immediately to local storage and dispatches UI state updates.

## 4. Undo & Redo Transaction Architecture
- **Immutable Snapshot Model**: History is maintained via complete snapshots of `ActiveGridState` (`title`, `columns`, `rows`), capped at 50 transactions to prevent memory growth while ensuring 100% deterministic rollbacks without reverse-command calculation bugs.
- **Transaction Metadata**: Each entry records `id`, `timestamp`, `description` (e.g. "Edit cell", "Agent: Insert 3 rows"), `source` (`'user'` | `'agent'`), and optional `affected: { rowIds, columnIds }` to prepare for future visual diff highlighting.
- **Input Field Protection**: `Ctrl+Z` / `Ctrl+Y` listeners ignore events when the user is actively focused on an `<input>`, `<textarea>`, or contenteditable field to preserve native text editing undo.
- **Atomic Agent Transactions**: When an AI agent executes tools (`grid_insert_rows`, `grid_update_cell`, `grid_clear`, `grid_split_rows`, `grid_merge_rows`, `grid_merge_columns`, `grid_delete_columns`), the modification is recorded as a single transaction so the entire agent operation can be undone in one keystroke.

## 5. Structural Operations & Selection
- **Granular Selection**: Single click on row `#` or column headers selects that item. `Shift+Click` performs contiguous range selection; `Ctrl+Click` (<kbd>Cmd+Click</kbd>) toggles multi-item selection. Header `#` toggles select-all/clear-all. <kbd>Esc</kbd> clears all selections.
- **Row Splitting**: Splitting a row clones it immediately below, preserving all provenance metadata (`Article DOI`, `Paper Title`, author, journal, year) and blanking extraction fields for the new trial/cohort.
- **Column Merging**: Merging 2+ columns combines values using custom delimiters (Bullet " • " default, Pipe " | ", Comma, Space, Hyphen, Custom) with live preview and optional source pruning (non-destructive by default).
- **Row Merging**: Merging 2+ rows keeps exact-match values as single entries and consolidates differing values into bullet-separated lines (`• Value 1\n• Value 2`). Replaces selected rows at the position of the first row and commits to history.

## 6. Agent Grid Tool Catalog (11 Tools)
1. `grid_get_schema`: Inspect matrix title, columns (id, name, type, isMetadata), and row count.
2. `grid_get_rows`: Filtered queries (by DOI or title) with pagination (`limit`, `offset`, `hasMore`).
3. `grid_add_columns`: Deduplicated column addition with custom types (`text`, `number`, `select`, `doi`, `date`).
4. `grid_insert_rows`: Observation insertion with automatic DOI/title provenance linking to active paper.
5. `grid_update_cell`: Targeted cell updates requiring rowId and column identifier.
6. `grid_delete_rows`: Row deletion by row IDs or DOI.
7. `grid_clear`: Table reset or initialization of fresh matrices (with DOI provenance by default).
8. `grid_split_rows`: Multi/single row cloning with preserved provenance metadata and blanked extraction fields.
9. `grid_merge_rows`: Multi-row consolidation (exact matches kept as 1, differing values bullet-separated).
10. `grid_merge_columns`: Multi-column consolidation (default bullet separator `" • "`, non-destructive default).
11. `grid_delete_columns`: Multi/single column pruning with protected provenance safeguards (`force: true`).

## 7. Agent Mutation Highlighting & Visual Diffs
- **Diff Detection**: `src/services/agentDiffService.ts` and `src/hooks/useAgentDiff.ts` monitor transactions with `source === 'agent'` and compute in-memory cell diffs (`oldValue` vs `newValue`), newly inserted row IDs, and newly inserted column IDs by comparing snapshots.
- **Subtle Visual Cues**: Modified cells feature a non-clashing delicate 2px teal left border (`border-l-2 border-l-[#4ec9b0]/80`), soft background tint (`bg-[#4ec9b0]/[0.05]`), and corner pip that cleanly layer over row or column selection without visual conflict. Inserted rows show a left accent line on index `#`; inserted columns display a subtle teal dot indicator.
- **Minimalist Hover Diff**: Hovering over any agent-mutated cell reveals a sleek dark popover displaying only `Previous: <oldValue>` (or `Previous: (empty)`) without clutter or current-value redundancy.
- **Floating Accept / Reject Controls**: When unreviewed agent changes are active, the floating action toolbar (`GridSelectionToolbar.tsx`) renders minimalist, glowing icon-only controls:
  - `✓` (**Accept**): Commits and dismisses visual diff highlights while retaining changes.
  - `↩` (**Reject**): Reverts changes in one click via `gridHistoryManager.undo()` and clears highlights.

## 8. Document Provenance & Evidence Grounding
- **Storage**: Evidence is stored only per cell in hidden `row._provenance = { [colId]: ProvenanceAnchor }` metadata, isolated from visible columns and CSV export. There is no row-level quote or fallback.
- **Grid affordance**: Cells with their own provenance show a compass on hover; clicking it or Alt-clicking the cell dispatches a navigation request. Missing cell evidence means no evidence affordance.
- **Evidence preview**: Clicking the existing compass opens a compact one-line pill near the bottom center of the reader, sized to its truncated quote up to a maximum width. Clicking the pill expands it horizontally first, then vertically as needed to show the full quote. Only expanded state shows a subtle minimize control. Clicking outside dismisses it. Hover reveals a copy-quote control. Selecting another cell replaces the quote; source navigation still runs, and no additional grid icon is added.
- **Markdown experiment**: Navigation requires a verbatim evidence quote. The Markdown reader searches rendered article text, maps the match back to DOM text nodes, highlights the quote itself, and scrolls it into view. It uses a direct normalized quote match only; no sentence expansion, fuzzy match, or location fallback. Empty or missing quotes do not navigate.
- **PDF behavior**: PDF navigation remains unchanged and continues to use its current page and quote search behavior.
- **Row operations**: Splitting a row copies metadata only and gives new blank data cells no evidence. Merging or editing cell values must not retain evidence that no longer corresponds to the value.

## 9. Minimalist Data Grid Layout & Workspace Matrix Switcher
- **Dedicated Sidebar Panel**: Mounted in `src/components/layout/DataGridSideBarPanel.tsx` whenever `activeView === 'data-grid'`. Serves strictly as a clean, minimal workspace matrix switcher listing `.csv` and `.tsv` files in the workspace with active file highlighting and a `+ New Matrix` action. All duplicate metrics and coverage checklists are excluded (paper triage lives strictly in the Explorer panel).
- **Focused Central Canvas**: Full width and height dedicated to large tabular data exploration. The former utility header bar is completely removed, allowing the spreadsheet grid to start immediately below the tab bar for maximum row visibility.
- **Dynamic Tab Header**: The editor tab bar dynamically reflects the active table file name (e.g. `template.csv`) with a spreadsheet icon instead of the static generic "Data Grid" label.
- **Contextual Tab Actions & Single Overflow Menu**: Undo/Redo controls (`Ctrl+Z` / `Ctrl+Y`) and a single, unified `[...]` More Actions menu sit cleanly in the top tab bar when the Data Grid tab is active, eliminating duplicate lower menus and toolbars.
- **In-Grid Row & Column Affordances**: `+ Add Row` sits directly beneath the table body, and a subtle in-grid `+` header cell at the right edge allows 1-click column additions.
- **Sidebar-Docked Omni-Filter**: Row filtering is neatly integrated at the top of the Left Sidebar panel, keeping the central canvas clean and distraction-free.
- **Zero Redundant Metrics & Clean Footer**: Redundant row/col counters and status bar clutter are removed; only a minimal, non-intrusive `+ Add Row` button is displayed beneath the table.

- **Contextual Right-Click Menus (Explorer Consistency)**:
  - **Sidebar Context Menu (`DataGridSideBarContextMenu.tsx`)**: Right-clicking table files or background in the left panel gives standard file management actions: Open Table, Reveal in File Explorer, Rename (`F2`), Duplicate, Copy Path, New Table, and Delete Table (`Del`).
  - **Grid Canvas Context Menu (`GridCanvasContextMenu.tsx`)**:
    - **Rows**: Insert Row Above, Insert Row Below, Split Row (Clone Meta), Merge Selected Rows (if 2+), Copy Row (`Ctrl+C`), and Delete Row(s) (`Del`).
    - **Columns**: Pin to Left / Unpin, Rename Column, Sort Ascending / Descending, Move Left / Right, Merge Selected Columns (if 2+), and Delete Column.
    - **Cells**: Copy Cell Value (`Ctrl+C`), Paste (`Ctrl+V`), Insert Row Below, and Delete Row.
  - Styled with fixed overlay, automatic viewport edge clamping, `#252526` surface, `#454545` borders, and `#007acc` hover accents matching `ExplorerContextMenu`.

## 10. Citation Formats & Global Filtering
- **Export Formats**: `src/utils/citationExport.ts` formats matrix observations as standard BibTeX (`@article{...}`), RIS (`TY  - JOUR...`), and RFC 4180 CSV with client-side blob download.
- **Global Table Search**: Header-level fuzzy and substring search across all active columns in `DataGridTable.tsx`.
- **General-Purpose Templates**: Instant launchpad instantiation for PICO Systematic Reviews, Benchmark & Model Evaluations, and Corpus Metadata matrices.
