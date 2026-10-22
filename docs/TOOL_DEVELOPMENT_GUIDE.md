# LitSift2 Agent Tool Development Guide

## 1. Guiding Philosophy: Atomic-First & Local-Friendly

LitSift2 operates on a **Dual-Pipeline Architecture** supporting both Cloud Frontier models (Gemini Pro/Flash, Claude) and Local/Fast models (Ollama, LM Studio, Llama 3, Qwen 2.5).

To minimize cognitive overhead and avoid premature abstraction, all tools are built following the **Atomic-First Pattern**:
1. **Develop for Local First**: If a tool is designed to be simple, predictable, and robust enough for an 8B local open-weight model, it will run reliably on frontier models as well.
2. **Thin Wrappers Over Shared Services**: Tools must never implement raw file I/O or API fetching directly. They are lightweight wrappers over existing core services (`fileSystemService`, `openAccessService`, `paperFormatService`, `gridStateService`).
3. **Compound/Bulk Tools Deferred**: Higher-order frontier shortcuts (e.g., bulk cross-paper extractors) are only introduced if rate limits or turn latency require them, exposed selectively via `filterTools()`.

---

## 2. Core Industry Best Practices & Principles

When designing and executing agent tools, adhere strictly to the following six engineering principles:

### 2.1 The "Semantic Clarity" Principle (Prompting via Schemas)
An LLM has no intuition; **the JSON schema and description are the prompt**.
- **Explicit Verb-Noun Naming**: Use clear, unambiguous action names formatted as `domain_action_target` (e.g. `paper_read_section`, `grid_insert_rows`, `workspace_get_manifest`).
- **Negative Guidance in Descriptions**: Explicitly tell the model when **NOT** to use a tool to prevent wrong tool calls.
  - *Example*: `"Reads the text of a specific section of a paper. Do NOT use this tool if you only need the author list or abstract; use paper_get_metadata instead."`
- **Enums Over Open-Ended Strings**: Whenever an argument has known boundaries, constrain it with `enum`.
  - *Example*: Instead of `format: string`, specify `enum: ['markdown', 'pdf']`. Local models adhere significantly better to enums than free-form strings.

### 2.2 The "Constructive Error" Principle (Enabling Agent Self-Healing)
When a tool fails, **never return a generic error and never crash the agent loop**. The return value is fed directly back into the LLM context for the next ReAct iteration.
- **Bad Error**:
  ```json
  { "success": false, "error": "File not found" }
  ```
  *(The model has no guidance and will either stall or hallucinate.)*
- **Constructive Error**:
  ```json
  {
    "success": false,
    "error": "Section 'Methodology' was not found in paper 'Smith2024'. Available sections: ['Abstract', 'Introduction', 'Materials and Methods', 'Results', 'Discussion']. Please retry with one of the available section names."
  }
  ```
  *(The model immediately self-corrects and calls `paper_read_section` with `'Materials and Methods'`.)*

### 2.3 The "Context Budget" Principle (Zero Token Bloat)
A tool result that dumps 50KB of raw text into the prompt will destroy a local model's context window and waste API quotas on frontier models.
- **Field Projection**: Strip out internal IDs, raw HTML, styling flags, or unused metadata before returning results. Return only what the agent needs.
- **Enforce Default Limits**: Listing and search tools (`workspace_list_files`, `literature_search`) must always have a default limit (e.g., `limit: 10`, `max: 20`) and report `hasMore: true` if truncated.
- **Section Truncation & Slicing**: When returning tables or long text, summarize or truncate beyond reasonable thresholds (~2,000 words) and provide an offset or section targeting parameter.

### 2.4 The "Defensive Boundary" Principle (Runtime Sanitization)
Never assume the LLM will pass the exact data types declared in your schema.
- **Type Coercion**: Small models often pass numbers as strings (`"limit": "5"` instead of `5`) or single strings instead of arrays (`"sections": "Methods"` instead of `["Methods"]`).
- **Defensive Parsing**: Sanitize and cast inputs before passing them into core services like `fileSystemService` or `db.ts`.
- **Null Safety**: Always handle `undefined`, `null`, and empty strings gracefully without throwing unhandled exceptions.

### 2.5 Idempotency & Scientific Data Integrity
In literature screening and data synthesis, data corruption is catastrophic.
- **Idempotent Mutations**: Tools that write data (`grid_insert_rows`, `workspace_rename_paper`) should be idempotent. If an agent retries an extraction tool with the same DOI and data, it should update or skip rather than silently duplicating rows.
- **Read vs. Mutate Segregation**: Keep pure read tools (`paper_read_section`, `workspace_get_manifest`) completely separate from state-mutating tools (`grid_insert_rows`, `workspace_rename_paper`).
- **Audit Trails**: Every mutation tool must return the exact identifier or index of what was created or changed (e.g., `{ "insertedRowId": "row_42", "status": "created" }`).

### 2.6 The "Observability & Provenance" Principle
In academic research, the researcher must trust where the data came from.
- **Telemetry Streaming**: Every tool invocation must dispatch an execution event to the bottom panel Output telemetry console (`[TOOL] Executing paper_read_section("Smith2024", "Methods")`).
- **Provenance Linkage**: When extracting data into the Data Grid, the tool must automatically attach the source provenance (Paper Title, DOI, PMCID) to the row so the user can verify the original source with one click.

---

## 3. Tool Review & Validation Checklist

Before registering any new tool, verify it against this checklist:

| Criterion | Requirement | Verified |
|---|---|:---:|
| **Naming** | Follows `domain_action_target` (e.g. `grid_insert_rows`) | [ ] |
| **Description** | Explains purpose, return format, and explicit negative guidance (when NOT to use) | [ ] |
| **Schema** | Flat primitive properties (`string`, `number`, `boolean`, flat `array`) with descriptive comments and enums | [ ] |
| **Resilience** | Returns constructive, self-healing errors with available valid options instead of failing silently | [ ] |
| **Payload** | Projected and lean; does not dump raw HTML, unformatted JATS XML, or whole database manifests | [ ] |
| **Defensive Input** | Coerces stringified numbers, strips invalid characters, handles empty inputs safely | [ ] |
| **Safety & Audit** | Idempotent mutations; returns created/updated IDs; never silently overwrites data | [ ] |

---

## 4. The 5 Tool Categories

Tools are organized into 5 orthogonal domains matching the researcher's workflow:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        LitSift2 Agent Engine                           │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
    ┌────────────────┬──────────────┴─────┬───────────────┬──────────────┐
    ▼                ▼                    ▼               ▼              ▼
1. Workspace     2. Paper Reader      3. Data Grid    4. Search & OA   5. Workbench
   Perception       & Inspection         Extraction      Acquisition      UI Controls
```

### 1. Workspace Perception & Management (`workspace_*`)
*Gives the agent eyes to inspect the active folder workspace and library state.*
- `workspace_get_manifest`: Read `litsift.json` to get registered paper IDs, titles, DOIs, and paths.
- `workspace_list_files`: List papers (`.pdf`, `.md`), data grids (`.csv`), schemas, or custom notes.
- `workspace_read_file`: Read arbitrary markdown notes or text files in the project.
- `workspace_rename_paper`: Cascade rename paper PDF and companion files while preserving `.litsift/` ID integrity.

### 2. Paper Reading & Inspection (`paper_*`)
*Enables token-efficient reading tailored for local context boundaries.*
- `paper_get_metadata`: Read bibliographic metadata (title, authors, journal, year, DOI) and structured abstract.
- `paper_list_sections`: Return paper section headings / TOC (allows local model to target specific sections).
- `paper_read_section`: Fetch content of a specific section (e.g. *Methods*, *Results*, *Table 1*).
- `paper_read_full_context`: Fetch token-optimized semantic XML (`.litsift/llm/{id}.llm.txt`) for single-shot synthesis.

### 3. Data Grid & Tabular Extraction (`grid_*`)
*Drives structured literature matrix extraction directly into the workspace Data Grid.*
- `grid_get_schema`: Return active columns, definitions, and row counts.
- `grid_get_rows`: Retrieve observation rows (optional filter by DOI or title).
- `grid_add_columns`: Add new observation columns to the grid.
- `grid_insert_rows`: Add extracted rows linking paper DOI, title, and target data fields.
- `grid_update_cell`: Update or correct a specific cell value.

### 4. Literature Search & Open Access Acquisition (`literature_*`)
*Discovers and ingests new papers from Europe PMC / Open Access databases.*
- `literature_search`: Query Europe PMC by keywords, date range, and OA availability.
- `literature_resolve_doi`: Fetch metadata and abstracts for DOIs/PMIDs.
- `literature_import_paper`: Ingest paper via the tri-format pipeline (`.pdf`, `.md`, `.json`, `.llm.txt`).

### 5. Workbench & UI Orchestration (`workbench_*`)
*Drives the UI alongside the researcher.*
- `workbench_open_paper`: Focus/open paper tab in Markdown or PDF mode.
- `workbench_open_grid`: Switch active editor view to Data Grid workspace.
- `workbench_scroll_to_section`: Smooth-scroll active reader to a specific heading.

---

## 5. Implementation Structure

All tools reside in `src/agent/tools/` organized by domain:

```
src/agent/tools/
├── registry.ts           # Global registry & tool execution dispatcher
├── workspaceTools.ts     # Category 1 (workspace_*)
├── paperTools.ts         # Category 2 (paper_*)
├── gridTools.ts          # Category 3 (grid_*)
├── searchTools.ts        # Category 4 (literature_*)
└── workbenchTools.ts     # Category 5 (workbench_*)
```

### Standard Tool Definition Pattern

```typescript
import { AgentTool } from './registry';
import { fileSystemService } from '../../services/fileSystemService';

export const workspaceGetManifestTool: AgentTool = {
  definition: {
    name: 'workspace_get_manifest',
    description: 'Retrieves the list of all registered papers, their IDs, DOIs, and file paths from litsift.json. Do NOT use this tool to read paper text; use paper_read_section instead.',
    parameters: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  execute: async (_args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace folder is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const manifest = await fileSystemService.readManifest(handle);
      return {
        success: true,
        projectName: manifest.projectName,
        paperCount: manifest.papers.length,
        papers: manifest.papers.map((p) => ({
          id: p.id,
          title: p.title,
          doi: p.doi,
          pdfPath: p.pdfPath,
          mdPath: p.mdPath,
        })),
      };
    } catch (err: unknown) {
      return {
        success: false,
        error: `Failed to read workspace manifest: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  },
};
```

---

## 6. Phased Rollout Roadmap

1. **Phase 1: Workspace & Reading Tools (`workspace_*`, `paper_*`)**
   - Immediate goal: Allow the agent to perceive workspace files and read papers section-by-section.
2. **Phase 2: Tabular Extraction Tools (`grid_*`)**
   - Immediate goal: Allow the agent to extract structured data from papers into the contextual bottom grid or main Data Grid.
3. **Phase 3: Literature Search & Acquisition (`literature_*`)**
   - Immediate goal: Search Europe PMC and import papers into the workspace via chat.
4. **Phase 4: Workbench UI Orchestration (`workbench_*`)**
   - Immediate goal: Agent can navigate the UI, switch tabs, and control viewing formats.
