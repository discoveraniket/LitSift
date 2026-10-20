# Domain Spec: Data Grid & Tabular Extraction

## 1. Overview
The bottom panel and editor workspace house a high-density, MS Access / Excel-style data grid powered by TanStack Table v8 (`@tanstack/react-table`). It enables structured scientific screening, extraction, and parameter comparison.

## 2. Core Architecture
- `src/services/gridStateService.ts`: Core active grid state container, schema definitions, and reactive event bus (`litsift-grid-state-changed`).
- `src/services/gridHistoryManager.ts`: Centralized immutable snapshot transaction stack managing past/present/future states for full Undo/Redo.
- `src/hooks/useGridHistory.ts`: React hook managing history subscriptions, `canUndo`/`canRedo` booleans, and keyboard shortcuts (`Ctrl+Z` / `Ctrl+Y`).
- `src/components/grid/DataGridWorkspace.tsx`: Main editor tab grid view with search, filter, column management, and history controls.
- `src/components/layout/BottomPanelDataGrid.tsx`: Docked bottom panel grid view.
- `src/utils/gridOperations.ts`: Pure operations module for Option A row split, configurable column merge, and bullet-separated row merge.
- `src/components/grid/GridSelectionToolbar.tsx`: Minimalist, glowing floating action toolbar with contextual controls.
- `src/components/grid/MergeColumnsModal.tsx`: Configurable column merge modal with live preview, delimiter choices, and source pruning.
- `src/agent/tools/gridTools.ts`: 7 programmatic tools enabling agents to read and modify grid state as atomic transactions.

## 3. Grid Invariants
- **Editable Cells with Fast Keyboard Flow**: Click-to-edit with Enter/Tab navigation, instant auto-persistence, and focus restoration.
- **Dynamic Columns & Pruning**: User or agent can dynamically add columns (`grid_add_columns`), reorder via drag-and-drop, filter values, and resize widths.
- **Paper Provenance Linking & Standalone Tables**: Extraction grids default to including `Article DOI` as the primary provenance identifier (`isMetadata: true`). `Paper Title` is optional and never automatically forced. Users can also create pure standalone tables without any paper provenance (`includeProvenance: false`).
- **Reactive Persistence**: Any cell change or row addition syncs immediately to local storage and dispatches UI state updates.

## 4. Undo & Redo Transaction Architecture
- **Immutable Snapshot Model**: History is maintained via complete snapshots of `ActiveGridState` (`title`, `columns`, `rows`), capped at 50 transactions to prevent memory growth while ensuring 100% deterministic rollbacks without reverse-command calculation bugs.
- **Transaction Metadata**: Each entry records `id`, `timestamp`, `description` (e.g. "Edit cell", "Agent: Insert 3 rows"), `source` (`'user'` | `'agent'`), and optional `affected: { rowIds, columnIds }` to prepare for future visual diff highlighting.
- **Input Field Protection**: `Ctrl+Z` / `Ctrl+Y` listeners ignore events when the user is actively focused on an `<input>`, `<textarea>`, or contenteditable field to preserve native text editing undo.
- **Atomic Agent Transactions**: When an AI agent executes tools (`grid_insert_rows`, `grid_update_cell`, `grid_clear`), the modification is recorded as a single transaction so the entire agent operation can be undone in one keystroke.

## 5. Structural Operations & Selection
- **Granular Selection**: Single click on row `#` or column headers selects that item. `Shift+Click` performs contiguous range selection; `Ctrl+Click` (<kbd>Cmd+Click</kbd>) toggles multi-item selection. Header `#` toggles select-all/clear-all. <kbd>Esc</kbd> clears all selections.
- **Option A Row Splitting**: Splitting a row clones it immediately below, preserving all provenance metadata (`Article DOI`, `Paper Title`, author, journal, year) and blanking extraction fields for the new trial/cohort.
- **Column Merging**: Merging 2+ columns combines values using custom delimiters (Comma, Space, Semicolon, Hyphen, Custom) with live preview and optional source pruning.
- **Row Merging**: Merging 2+ rows keeps exact-match values as single entries and consolidates differing values into bullet-separated lines (`• Value 1\n• Value 2`). Replaces selected rows at the position of the first row and commits to history.
