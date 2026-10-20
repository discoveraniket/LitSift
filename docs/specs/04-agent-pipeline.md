# Domain Spec: Agent Pipeline & Tool Ecosystem

## 1. Overview
LitSift2 incorporates an autonomous AI research partner capable of reading paper corpora, inspecting schemas, extracting structured data, and modifying the active data grid.

## 2. Multi-Provider Architecture
- **Provider Support**: OpenAI-compatible endpoints, custom user presets, and NVIDIA NIM (`https://integrate.api.nvidia.com`).
- **Vite Dev Proxy**: Requests to `https://integrate.api.nvidia.com` route via `/api/nvidia` in development to bypass CORS restrictions seamlessly.
- **Streaming & Telemetry**: Token-by-token streaming of reasoning thoughts and answers with real-time token/s latency telemetry.
- **Execution Kill Switch**: Immediate user abort (`AbortController`) to stop running agent queries cleanly without state corruption.

## 3. Tool Registry
Tools are registered in `src/agent/tools/registry.ts` and made available to both `FrontierDenseStrategy` and `LocalIterativeStrategy`:

| Tool | Subsystem | Purpose |
| :--- | :--- | :--- |
| `read_file` | Reader | Read markdown or text representation of a paper |
| `list_files` | Workspace | Enumerate papers and assets in the active workspace |
| `get_outline` | Reader | Retrieve section headings and structure of a paper |
| `grid_get_schema` | Grid | Inspect active grid columns and data types |
| `grid_get_rows` | Grid | Retrieve existing rows and extraction data |
| `grid_add_columns`| Grid | Define new column headers in the table |
| `grid_insert_rows` | Grid | Insert extracted rows linked to papers |
| `grid_update_cell` | Grid | Modify specific field values for a paper |
| `grid_delete_rows` | Grid | Remove specific row records |
| `grid_clear` | Grid | Reset or clear tabular rows safely |
| `ui_navigate` | Workbench | Switch workbench views, open bottom panel tabs (grid/output), or toggle sidebars |

## 4. UI Navigation & Reactive Feedback
- **Tool-Driven Navigation (`ui_navigate`)**: The agent can explicitly focus views (`bottom_data_grid`, `bottom_output`, `full_data_grid`, `search_sidebar`, `papers_sidebar`) via custom window events.
- **Auto-Reveal On Insertion**: When data insertion tools (`grid_insert_rows`, `grid_clear`) run, the workbench automatically reveals the bottom panel and focuses the Data Grid tab.
- **Universal Bottom Data Grid**: The bottom panel's Data Grid tab is accessible regardless of whether a paper reader is currently active, defaulting to displaying all corpus rows if no paper filter is active.
- **Provenance Control (Option 3)**: `grid_clear` accepts `standaloneTable?: boolean` (defaults to `false`). By default (`standaloneTable: false`), `Article DOI` is automatically prepended if not already present. `Paper Title` is never forced. When `standaloneTable: true`, a pure standalone table is generated. `grid_insert_rows` respects existing columns and never force-injects metadata columns into standalone tables.
