# Domain Spec: Data Grid & Tabular Extraction

## 1. Overview
The bottom panel houses a high-density, MS Access / Excel-style data grid powered by TanStack Table v8 (`@tanstack/react-table`). It enables structured scientific screening, extraction, and parameter comparison.

## 2. Core Architecture
- `src/components/grid/DataGrid.tsx`: Main bottom panel table interface.
- `src/components/grid/GridToolbar.tsx`: Column management, filter toggles, export, and schema configuration.
- `src/agent/tools/gridTools.ts`: 7 programmatic tools enabling agents to read and modify grid state.

## 3. Grid Invariants
- **Editable Cells with Fast Keyboard Flow**: Click-to-edit with Enter/Tab navigation, instant auto-persistence, and focus restoration.
- **Dynamic Columns & Pruning**: User or agent can dynamically add columns (`grid_add_columns`), reorder via drag-and-drop, filter values, and resize widths.
- **Paper Provenance Linking & Standalone Tables**: Extraction grids default to including `Article DOI` as the primary provenance identifier (`isMetadata: true`). `Paper Title` is optional and never automatically forced. Users can also create pure standalone tables without any paper provenance (`includeProvenance: false`).
- **Reactive Persistence**: Any cell change or row addition syncs immediately to local storage and dispatches UI state updates.
