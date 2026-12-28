# litsift Agent Tool Development Guide

> For the ReAct loop, dual-pipeline strategies, and full 31-tool index, see [`AGENT_SYSTEM.md`](./AGENT_SYSTEM.md).

## 1. Guiding Philosophy: Atomic-First & Local-Friendly

litsift operates on a **Dual-Pipeline Architecture** supporting both Cloud Frontier models (Gemini Pro/Flash, Claude) and Local/Fast models (Ollama, LM Studio, Llama 3, Qwen 2.5).

To minimize cognitive overhead and avoid premature abstraction, all tools are built following the **Atomic-First Pattern**:
1. **Develop for Local First**: If a tool is designed to be simple, predictable, and robust enough for an 8B local open-weight model, it will run reliably on frontier models as well.
2. **Thin Wrappers Over Shared Services**: Tools must never implement raw file I/O or API fetching directly. They are lightweight wrappers over existing core services (`fileSystemService`, `openAccessService`, `paperFormatService`, `gridStateService`).
3. **Compound/Bulk Tools Deferred**: Higher-order frontier shortcuts (e.g., bulk cross-paper extractors) are only introduced if rate limits or turn latency require them. Strategies can control tool exposure using suite filtering via `filterToolsBySuites()`.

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
- **Enforce Default Limits**: Listing and search tools (`workspace_list_files`, `paper_search_text`) must have a documented default limit. When results may be truncated, report that clearly or provide pagination.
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

## 4. Current Tool Suites

The current registry defines four on-demand suites in `src/agent/tools/metaTools.ts`:

| Suite | Implementation module | Examples |
|---|---|---|
| `workspace` | `workspaceTools.ts` | `workspace_get_manifest`, `workspace_list_files`, `workspace_rename_paper` |
| `paper` | `paperTools.ts` | `paper_get_metadata`, `paper_read_section`, `paper_search_text` |
| `grid` | `gridTools.ts`, `structuredExtractionTool.ts` | `grid_get_schema`, `grid_insert_rows`, `extract_structured_rows` |
| `ui` | `uiTools.ts` | `ui_navigate` |

`metaTools.ts` also defines `load_tool_suite`, which exposes suite tools to strategies that load them on demand. The suite IDs and tool-name lists in `metaTools.ts` are the source of truth. Search and Open Access workflows are not a separate `literature_*` suite in the current registry; inspect the registered tools and service boundaries before adding or documenting one.

---

## 5. Implementation Structure

Tool definitions are organized by domain in `src/agent/tools/`:

```
src/agent/tools/
├── registry.ts           # Contracts, registration, and execution dispatcher
├── workspaceTools.ts     # Workspace file and manifest tools
├── paperTools.ts         # Paper reading, search, metadata, and triage tools
├── gridTools.ts          # Grid operation tools and GRID_TOOLS registration
├── structuredExtractionTool.ts # extract_structured_rows and rejection diagnostics
├── uiTools.ts            # Workbench navigation tools
└── metaTools.ts          # Tool-suite definitions and load_tool_suite
```

`gridTools.ts` includes `extractStructuredRowsTool` in `GRID_TOOLS` and re-exports it for existing direct callers. Keep its suite membership and tool name in sync with `metaTools.ts`.

### `ToolExecutionContext` & `_metrics` Sideband Contract

- **Injected context (`src/agent/tools/registry.ts`):** `ToolExecutionContext` declares `workspaceDirHandle`, `workspaceId`, `activePaperContext`, `modelTarget`, `onRefreshWorkspace`, and `onThinking`, plus an open index signature `[key: string]: any` through which `agentLoop.ts` also passes `signal` (`AbortSignal`). *(Known typing smell: `signal` is not yet an explicitly typed optional field on `ToolExecutionContext`.)*
- **Sideband telemetry (`TOOL_METRICS_SIDEBAND_KEY = '_metrics'` in `src/types/agent.ts`):** Sub-agent or LLM-backed tools may attach `PerformanceMetrics` under `_metrics` in their returned object. `executeToolCall()` strips `_metrics` before serializing `result` back to the LLM and exposes it as `ToolExecutionResult.metrics`.
- **Bounded diagnostic payloads:** Follow `REJECTED_DIAGNOSTICS_CAP` (`15`) and `buildRejectedSummary()` in `structuredExtractionTool.ts` when summarizing large validation failures for smaller local contexts.

### Standard Tool Definition Pattern

This abbreviated example uses the current manifest service API and demonstrates bounded output. The registered `workspace_get_manifest` tool also supports triage filtering and includes additional metadata; refer to `workspaceTools.ts` for its full contract.

```typescript
import type { AgentTool } from './registry';
import { readOrCreateWorkspaceManifest } from '../../services/fileSystemService';

export const workspaceGetManifestTool: AgentTool = {
  definition: {
    name: 'workspace_get_manifest',
    description:
      'Retrieves registered papers from litsift.json. Do NOT use this tool to read paper text; use paper_read_section instead.',
    parameters: {
      type: 'object',
      properties: {
        limit: {
          type: 'number',
          description: 'Maximum papers to return (default 50).',
        },
        offset: {
          type: 'number',
          description: 'Number of papers to skip (default 0).',
        },
      },
      required: [],
    },
  },
  execute: async (args, context) => {
    const handle = context?.workspaceDirHandle;
    if (!handle) {
      return {
        success: false,
        error: 'No active workspace folder is open. Please prompt the user to open a workspace folder first.',
      };
    }

    try {
      const manifest = await readOrCreateWorkspaceManifest(handle);
      const allPapers = Object.values(manifest.papers || {});
      const limit =
        typeof args.limit === 'number'
          ? Math.max(1, Math.min(args.limit, 100))
          : 50;
      const offset =
        typeof args.offset === 'number' ? Math.max(0, args.offset) : 0;
      const papers = allPapers.slice(offset, offset + limit);

      return {
        success: true,
        projectName: manifest.name || handle.name,
        totalPapers: allPapers.length,
        offset,
        limit,
        hasMore: offset + limit < allPapers.length,
        papers: papers.map((paper) => ({
          id: paper.id,
          title: paper.title || paper.pdfPath,
          doi: paper.doi,
          pdfPath: paper.pdfPath,
          mdPath: paper.mdPath,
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

## 6. Adding or Changing a Tool

1. Choose the domain module that matches the tool’s responsibility.
2. Define the tool and add it to that module’s exported tool array.
3. If strategies load the tool on demand, update its suite in `metaTools.ts`; add it to `LOCAL_CORE_TOOL_NAMES` only when it must always be available to local models.
4. Keep file access and provider operations in their existing services.
5. Add deterministic tests for input validation and transformation behavior (see `tests/structuredExtractionTool.test.ts`).
6. Run `npm test` and `npm run build` (`tsc -b` checks `src/`), and update tool contracts/docs when names, schemas, or suite assignments change.
