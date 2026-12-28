# Agent System

Code-accurate reference for LitSift's multi-turn ReAct agent runtime, dual-pipeline strategies, tool registry, extraction sub-agent, context budgeting, and observability.

- For whole-app layers, see [`ARCHITECTURE.md`](./ARCHITECTURE.md).
- For authoring tool schemas and constructive errors, see [`TOOL_DEVELOPMENT_GUIDE.md`](./TOOL_DEVELOPMENT_GUIDE.md).

## Runtime Map

```mermaid
flowchart LR
    UI[useAgent hook] --> Loop["runAgentLoop (agentLoop.ts)"]
    Loop --> Strat["getStrategyForTarget (strategyFactory.ts)"]
    Loop --> Budget["tokenBudget.ts (compact + prune)"]
    Strat --> Prompts["src/prompts/registry.ts"]
    Loop --> Transport["geminiService / openAiCompatibleService"]
    Loop --> Registry["executeToolCall (tools/registry.ts)"]
    Registry --> Sub["extract_structured_rows -> extractionSubAgent.ts"]
    Sub --> Ingest["documentIngestionAdapter.ts"]
    Loop -. AgentLoopEvent .-> UI
    Loop -. telemetry .-> Log["agentLogger (telemetry/logger.ts)"]
```

Core types live in `src/types/agent.ts`: `ResolvedModelTarget`, `AgentPipelineStrategy`, `ToolDefinition`, `ToolExecutionResult`, `AgentLoopEvent`, and `ExtractionSchemaContract`.

## Pipeline Strategies

`src/agent/strategies/strategyFactory.ts` selects a strategy singleton from `modelTarget.tier`.

| Strategy | File | `tier` | `maxIterations` | Tool Exposure at Turn 0 | Prompt Builder |
| --- | --- | --- | --- | --- | --- |
| `FrontierDenseStrategy` | `src/agent/strategies/FrontierDenseStrategy.ts` | `frontier` | `20` | All registered tools except `load_tool_suite` | `buildFrontierDenseSystemPrompt` |
| `LocalIterativeStrategy` | `src/agent/strategies/LocalIterativeStrategy.ts` | `local` | `25` | Meta-tooling **on** (`getStoredMetaToolingEnabled()`): `LOCAL_CORE_TOOL_NAMES` (`paper_search_text`, `paper_read_section`, `grid_get_rows`, `workspace_list_files`, `load_tool_suite`). Meta-tooling **off**: all tools except `paper_read_full_context` and `load_tool_suite`. | `buildLocalIterativeSystemPrompt` |

When a local model invokes `load_tool_suite` with suite IDs (`workspace`, `paper`, `grid`, `ui`), `agentLoop.ts` unlocks those suites' tools via `filterToolsBySuites()` for subsequent iterations without mutating the system prompt (preserving prefix/KV caches).

## Request & Iteration Lifecycle

Entrypoint: `runAgentLoop(history, userPrompt, options)` in `src/agent/loop/agentLoop.ts`, invoked by `useAgent` (`src/hooks/useAgent.ts`).

1. **Resolve strategy & budget:** Call `getStrategyForTarget(modelTarget)` and `computeSafeContextBudget(modelTarget)`. Override `maxIterations` via `options.maxIterations` if supplied.
2. **Build immutable system prompt:** Filter registered tools through `strategy.filterTools()`, then build `currentSystemInstruction` once before the loop.
3. **Compact prior history:** Run `compactHistoryToBudget(history, budget.maxHistoryTokens)`. Omitted older turns collapse into one synthetic summary message.
4. **Assemble current user turn:** For `provider === 'gemini'`, place `turnContext.attachmentPdfParts` as `inlineData` first (for prefix stability), followed by `ambientText`, `attachmentTextBlocks`, and `userPrompt`.
5. **Loop (`1..maxIterations`):**
   - Check `options.signal?.aborted` before the call and around each tool execution.
   - Emit `step_start`.
   - Call `pruneWorkingLoopMessages(conversationMessages, budget.maxLoopWorkingTokens)` to replace older large `functionResponse` payloads (> 250 est. tokens) with placeholders while preserving the last 2 messages verbatim.
   - Dispatch to `sendGeminiWithTools()` or `sendOpenAiCompatibleWithTools()` (converting transcript via `convertTranscriptToOpenAiMessages()`).
   - Stream `thinking` and `message_chunk` events as deltas arrive.
   - If no `toolCalls` are returned, emit `complete` with `finishReason: 'completed'`.
   - Otherwise append the model's raw parts, run each tool sequentially via `executeToolCall()`, roll up sideband `_metrics`, emit `tool_call`/`tool_result`, handle `load_tool_suite` unlocking, and append `functionResponse` parts for the next iteration.
6. **Termination states (`AgentLoopResult.finishReason`):**
   - `'completed'` — model returned a response with no tool calls.
   - `'max_iterations'` — loop hit `maxIterations` without concluding.
   - `'aborted'` — `AbortSignal` fired or provider threw an abort error.
   - `'blocked'` — provider threw a non-abort error (`error` event emitted).

## Tool Registry & Domain Index

`src/agent/tools/registry.ts` registers 31 tools at module load across 5 domain modules plus meta-tools.

| Domain / Suite ID | Source File | Registered Tools |
| --- | --- | --- |
| `workspace` | `src/agent/tools/workspaceTools.ts` | `workspace_get_manifest`, `workspace_list_files`, `workspace_read_file`, `workspace_save_note`, `workspace_rename_paper`, `workspace_create_file`, `workspace_write_file`, `workspace_append_file`, `workspace_create_folder`, `workspace_delete_file` |
| `paper` | `src/agent/tools/paperTools.ts` | `paper_get_metadata`, `paper_list_sections`, `paper_read_section`, `paper_search_text`, `paper_read_full_context`, `paper_update_triage_status`, `paper_get_triage_status` |
| `grid` | `src/agent/tools/gridTools.ts` | `grid_get_schema`, `grid_get_rows`, `grid_add_columns`, `grid_insert_rows`, `grid_update_cell`, `grid_delete_rows`, `grid_clear`, `grid_split_rows`, `grid_merge_rows`, `grid_merge_columns`, `grid_delete_columns` |
| `grid` (extraction) | `src/agent/tools/structuredExtractionTool.ts` | `extract_structured_rows` |
| `ui` | `src/agent/tools/uiTools.ts` | `ui_navigate` |
| meta | `src/agent/tools/metaTools.ts` | `load_tool_suite` |

**Result & sideband contract:** `executeToolCall()` returns `{ callId, toolName, success, result, metrics?, error? }`. Tools can attach internal telemetry under `TOOL_METRICS_SIDEBAND_KEY` (`'_metrics'`); the registry strips it before returning `result` to the LLM and forwards it as `metrics` so `agentLoop.ts` aggregates sub-agent token/timing data. Thrown errors and unknown tools are caught and returned as `success: false` rather than crashing the loop.

## Extraction Sub-Agent & Document Ingestion

`extract_structured_rows` (`src/agent/tools/structuredExtractionTool.ts`) delegates single-paper or batch extraction to `runExtractionSubAgent()` in `src/agent/extractionSubAgent.ts`:

1. **Resolve document source** via `resolvePaperDocumentSource()` in `src/agent/adapters/documentIngestionAdapter.ts`:
   1. Pre-existing semantic text: `.litsift/llm/<paperBase>.llm.txt`, `.litsift/llm/<paperId>.llm.txt`, `resolvedPaper.mdPath`, `markdown/<paperBase>.md`, `papers/<paperBase>.md`, or `<paperBase>.md`.
   2. Raw PDF fallback (`resolvedPaper.pdfPath`, `<paperBase>.pdf`, `papers/<paperBase>.pdf`):
      - `provider === 'gemini'`: inline `pdf_base64` (20 MB limit: `MAX_GEMINI_INLINE_PDF_BYTES`), no workspace file written.
      - Local model (`isLocalModel`): in-memory PDF.js text extraction via `extractPdfText()`.
      - Non-local, non-Gemini provider: returns an explicit error requiring companion text or Gemini.
2. **Pacing:** `structuredExtractionTool.ts` waits `2000ms` before each sub-agent call (to separate TPM bursts from the main turn) and `500ms` between sequential batch targets.
3. **Single JSON extraction call:** Uses `buildStructuredExtractionPrompt()` (`src/prompts/extraction/structuredExtraction.ts`) with the active `ExtractionSchemaContract`. No tool calling inside the sub-agent.
4. **Validation & quarantine:** `validateExtractedRows()` validates every candidate row deterministically, inserting valid rows with provenance and quarantining failing rows under `row_key_missing`, `no_measurement_data`, `missing_columns`, or `invalid_shape`.
5. **Compact diagnostics:** `buildRejectedSummary()` caps returned sample diagnostics at `REJECTED_DIAGNOSTICS_CAP` (`15`) so large rejections do not flood smaller local contexts.
6. **Outcome statuses (`ExtractionOutcomeStatus`):** `clean`, `partial`, `blocked_by_schema`, `empty`, `failed`.

## Context Budget & Prompt Registry

`src/services/context/tokenBudget.ts` derives budgets from `target.contextWindow` (default `1_000_000` for `frontier`, `32_768` for `local`):

| Budget Field | `frontier` Formula | `local` Formula |
| --- | --- | --- |
| `maxHistoryTokens` | `min(25%, 120k)` | `min(25%, 12k)` |
| `maxAttachmentTokens` | `min(45%, 200k)` | `min(45%, 16k)` |
| `maxExtractionInputTokens` | `72%` | `72%` |
| `maxLoopWorkingTokens` | `min(70%, 400k)` | `min(70%, 24k)` |

Prompt templates are registered in `src/prompts/registry.ts` under versioned keys:
- `agent.system.localIterative` (`src/prompts/system/localIterative.ts`)
- `agent.system.frontierDense` (`src/prompts/system/frontierDense.ts`)
- `service.gemini.default` (`src/prompts/system/defaultGemini.ts`)
- `extraction.structured` (`src/prompts/extraction/structuredExtraction.ts`)

Token estimation uses deterministic heuristics (`chars / 4` for text; `max(1000, bytes / 180)` for PDFs).

## Events, Telemetry & Safety Boundaries

- **Streamed events (`AgentLoopEvent`):** `step_start`, `thinking`, `tool_call`, `tool_result`, `message_chunk`, `follow_ups`, `complete`, `error`. Note: `useAgent` currently handles all of these except `step_start`.
- **Thinking segments:** Sub-agent calls can stream progress through `context.onThinking(delta, { label })`; `agentLoop.ts` separates `'main'` and `'subagent'` segments in `ThinkingSegment[]`.
- **Telemetry logger:** `agentLogger` (`src/agent/telemetry/logger.ts`) keeps up to `500` in-memory entries (`INFO`, `API`, `TOOL`, `WARN`, `ERROR`), mirrors to the browser console, supports subscriptions, and exports plain text.
- **Retry & rate-limit behavior:**
  - **Main loop (`agentLoop.ts`):** No automatic retry. A non-abort provider error emits `error` and exits with `finishReason: 'blocked'`.
  - **Extraction sub-agent (`extractionSubAgent.ts`):** Up to `MAX_RATE_LIMIT_RETRIES = 2` for 429/rate-limit errors (minimum `60s` cooldown via `parseRateLimitDelay()` + `sleepWithSignal()`), and up to `MAX_SYNTAX_RETRIES = 1` for truncated/invalid JSON output.
- **Tool authorization boundary:** `executeToolCall()` does **not** enforce per-tool user confirmation prompts or role-based permissions. Any tool exposed to the active strategy executes immediately when called. For local models with meta-tooling enabled, write/admin tools are deferred behind `load_tool_suite` to save context tokens, not as a security gate.
- **Cancellation:** `useAgent.abortExecution()` aborts the shared `AbortController`, halting the loop, in-flight provider fetches, `sleepWithSignal()` cooldowns, and remaining tool calls in a chain.

## Common Change Recipes

- **Add a tool:** Define it in the matching `src/agent/tools/*Tools.ts`, export it in that module's array (registered in `registry.ts`), add its name to `TOOL_SUITES` in `metaTools.ts`, and follow [`TOOL_DEVELOPMENT_GUIDE.md`](./TOOL_DEVELOPMENT_GUIDE.md).
- **Adjust strategy limits or Turn 0 exposure:** Edit `FrontierDenseStrategy.ts`, `LocalIterativeStrategy.ts`, or `LOCAL_CORE_TOOL_NAMES` in `metaTools.ts`.
- **Change system or extraction prompts:** Edit the module under `src/prompts/system/` or `src/prompts/extraction/` and keep metadata in `src/prompts/registry.ts` in sync.
- **Change PDF/Markdown ingestion fallback order:** Edit `resolvePaperDocumentSource()` in `src/agent/adapters/documentIngestionAdapter.ts` (keep the extension-matching invariant so binary `.pdf` files are never read as text).
- **Tune extraction retry or rejection reporting:** Edit `MAX_RATE_LIMIT_RETRIES` / `MAX_SYNTAX_RETRIES` in `extractionSubAgent.ts` or `REJECTED_DIAGNOSTICS_CAP` in `structuredExtractionTool.ts`.
