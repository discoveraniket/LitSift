# Domain Spec: Agent Pipeline & Tool Ecosystem

## 1. Overview
LitSift2 incorporates an autonomous AI research partner capable of reading paper corpora, inspecting schemas, extracting structured data, and modifying the active data grid.

## 2. Multi-Provider Architecture
- **Provider Support**: Google Gemini (native Google AI API with in-app API key and env fallback) and OpenAI-compatible endpoints (Ollama, LM Studio, vLLM, OpenRouter, and NVIDIA NIM `https://integrate.api.nvidia.com`).
- **Dynamic Model Catalog & Custom Presets**: Arbitrary Gemini models (e.g. `gemini-2.5-flash`, `gemini-2.5-pro`, `gemini-2.0-flash`) or OpenAI-compatible models can be added, customized, and activated directly via the Workbench Settings UI.
- **Canonical Preset Identity & Single-Resolution Boundary**: All built-in and saved presets are keyed by unique `presetId` (allowing multiple providers to serve the same `modelId` without collision) with explicit `provider`, `providerDialect`, `tier`, and required `endpointUrl` for OpenAI-compatible presets. Credentials are isolated per dialect (`gemini`, `nvidia`, `openrouter`, `custom`). `modelConfigService` resolves a single immutable `ResolvedModelTarget` at the entry boundary and passes it down through `agentLoop`, `strategyFactory`, `gridTools`, `quickExtractService`, and `extractionSubAgent` with fail-fast errors on missing endpoints or keys (no silent `localhost` fallbacks or string heuristics). Dedicated extraction references a `presetId` cleanly.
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
| `extract_structured_rows` | Grid / Extraction | Multi-row structured paper extraction with column-inferred Schema Contract |
| `ui_navigate` | Workbench | Switch workbench views, open bottom panel tabs (grid/output), or toggle sidebars |

## 4. UI Navigation & Reactive Feedback
- **Tool-Driven Navigation (`ui_navigate`)**: The agent can explicitly focus views (`bottom_data_grid`, `bottom_output`, `full_data_grid`, `search_sidebar`, `papers_sidebar`) via custom window events.
- **Auto-Reveal On Insertion**: When data insertion tools (`grid_insert_rows`, `grid_clear`) run, the workbench automatically reveals the bottom panel and focuses the Data Grid tab.
- **Universal Bottom Data Grid**: The bottom panel's Data Grid tab is accessible regardless of whether a paper reader is currently active, defaulting to displaying all corpus rows if no paper filter is active.
- **Provenance Control (Option 3)**: `grid_clear` accepts `standaloneTable?: boolean` (defaults to `false`). By default (`standaloneTable: false`), `Article DOI` is automatically prepended if not already present. `Paper Title` is never forced. When `standaloneTable: true`, a pure standalone table is generated. `grid_insert_rows` respects existing columns and never force-injects metadata columns into standalone tables.

## 5. Schema-Guided Structured Extraction Pipeline
- **Dedicated Extraction Sub-Agent (`src/agent/extractionSubAgent.ts`)**: An isolated, focused execution unit performing single-pass structured extraction without conversational baggage or tool roundtrips.
- **Grid-Bound Schema Contract (`src/services/schemaContractService.ts`)**: `resolveSchemaContract(gridState)` reads user-configured `rowKeyColumnIds` + `rowGranularity` (`per_combination` vs. `one_per_primary`) directly from `ActiveGridState`, falling back cleanly to left-to-right identifier inference (`type`, `lifestyle`, `lifecycle`, `class`, `species`, `host`, etc.) when unset.
- **Prompt-Bar Context Staging (`ChatPromptInput.tsx` + `useContextStaging.ts`)**: Interactive context chips display active auto-staged and manually attached papers, grids, and workspace files with `Full`/`Ref` toggling, token estimates, exclusion, and `Reset` overrides; Settings exposes explicit `Pipeline Tier` (`frontier` vs. `local`) routing per preset.
- **Noise Filtering & Per-Row Quarantine**: Deterministic post-validation partitions extracted candidates per row rather than rejecting entire batches: valid rows are inserted immediately with clean `_provenance` (skipping empty/`"Not reported"` placeholders and quoteless observation anchors), while failing rows are returned in structured `rejectedSummary` diagnostics (`row_key_missing`, `no_measurement_data`, `missing_columns`, `invalid_shape`).
- **Per-Cell Evidence Experiment**: `extract_structured_rows` asks the model for `_evidence` keyed by column name, with a quote for each populated value. Validation stays lightweight to observe model behavior and does not enforce exact quote-to-document matching. Each quote is stored only on its corresponding meaningful cell; row-level evidence is not used.
- **Check-Once Metadata Resolution & Dynamic `_paperMeta` Fallback**: Before each paper extraction, Stage 1 resolves bibliographic metadata programmatically from `.litsift/data/{id}.json`, `litsift.json` cache, and at most 1 lifetime Europe PMC lookup (persisting both hits and misses). Any grid metadata columns still unresolved (`Corresponding Author`, `Author Email`, `Author Institution`, `Author ORCID`, etc.) are dynamically requested once per document via `_paperMeta` + `_paperMetaEvidence` without disturbing `rowKey` or `interactionLevelColumns`, then cached back into `litsift.json`.
- **Single-Pass Worker & Orchestrator Authority**: The extraction worker keeps **mechanical-only** recovery (rate-limit 429 cooldown up to 2 attempts, and at most 1 syntactic retry on `MAX_TOKENS` truncation or malformed JSON) and executes **zero** semantic validation retries. Full outcome status (`'clean' | 'partial' | 'blocked_by_schema' | 'empty' | 'failed'`), inserted row keys, and capped `rejectedSummary` diagnostics escalate directly to the Main Agent, which chooses between cell patching (`grid_update_cell` / `grid_insert_rows`), a supervised re-run via `guidance`, or reporting schema mismatches to the user. Triage advances to `'done'` strictly on `'clean'` extractions; all other outcomes remain `'review'`.
- **Structured JSON Enforcement & Upstream LaTeX Cleanup**: Extraction prompts standardize on a top-level `{ "rows": [...] }` JSON object; Gemini receives `responseMimeType: "application/json"`, OpenAI-compatible endpoints resolve their structured output format via `src/services/providerCapabilities.ts` (`lmstudio` → `json_schema`, `ollama`/`nvidia`/`openrouter`/`custom` → `json_object`, active alongside Thinking with a 1-time cached downgrade to `'none'` on HTTP `400`/`422` or empty content), inline scientific LaTeX (`\times`, `\sim`, `^{\circ}`, `\mu`, `\%`, etc.) is normalized to Unicode in LLM-bound text (`latexNormalization.ts`), and `parseExtractionPayload` falls back to defensive backslash/comma repair on malformed responses.

## 6. Telemetry & Turn Performance Aggregation
- **Sideband Telemetry & Batch Rollup**: Sub-agent token generation (`outputTokens`, `contextTokens`, `reasoningTokens`, `cachedTokens`) and active generation time accumulate across internal mechanical retries and batch papers via a clean `_metrics` sideband stripped inside `executeToolCall` (`registry.ts`) onto `ToolExecutionResult.metrics`, allowing `agentLoop.ts` to roll up telemetry without leaking internal metrics tokens into LLM tool-response prompts.
- **Pure Generation Throughput**: Generation speed is computed against cumulative active generation time ($\text{tokensPerSec} = \text{cumulativeOutputTokens} / \text{activeGenSec}$), preventing TTFT/network prefill latency or sub-agent execution gaps from collapsing displayed throughput.
- **Defensive Parameter Coercion**: Tools accepting structured arrays (`grid_insert_rows`) automatically parse JSON strings passed by LLMs and wrap single objects into array singletons.

## 7. Local PDF LLM Context
- A shared lazy context service supplies both `paper_read_full_context` and structured grid extraction. It resolves `llmPath` from the canonical manifest entry, generates only for locally PDF-extracted Markdown when needed, and refreshes stale output.
- Preserve inline citation markers as attribution cues; omit the References and Acknowledgements sections from the default context. Targeted section/search tools remain available alongside full-context requests.

## 8. Dynamic Meta-Tooling for Local & Open-Weight Models
- **Frontier Models Invariance**: Frontier models (Google Gemini Pro/Flash) retain direct full-tool exposure across all 31 tools to minimize multi-turn round-trips and optimize RPM/RPD usage under 1M+ context capacity.
- **Local Model Meta-Tooling (`load_tool_suite`)**: For local and open-weight models (NVIDIA NIM, Ollama, OpenRouter, LM Studio), tools are partitioned into 4 distinct suites (`workspace`, `paper`, `grid`, `ui`). Local models start with only the lightweight `load_tool_suite` meta-tool, dropping initial prompt context from ~6.6k to ~420 tokens.
- **On-Demand Dynamic Rebinding**: When the agent invokes `load_tool_suite({ suites: ['paper', 'grid'] })`, `agentLoop.ts` dynamically expands `exposedTools` for subsequent ReAct loop iterations, allowing native function calls against newly unlocked tools.
- **Settings Toggle**: Configurable in Workbench Settings under `litsift_meta_tooling_enabled` with `localStorage` persistence.

## 9. Model Thinking Effort Regulation
- **Capability-Driven Control**: Thinking/reasoning controls adapt to the active model's `ReasoningCapability` (`mode`: `'budget' | 'level' | 'toggle' | 'effort' | 'none'`), while persisting canonical user intent (`'off' | 'low' | 'med' | 'high'`) in `localStorage` under `litsift_thinking_effort_v1`.
- **Google Gemini 3+**: Uses `generationConfig.thinkingConfig.thinkingLevel` (`'MINIMAL' | 'LOW' | 'MEDIUM' | 'HIGH'`).
- **NVIDIA NIM (Nemotron)**: Regulated via `chat_template_kwargs.enable_thinking` (`boolean`) and `reasoning_budget` (`1024`, `2048`, `8192`).
- **LM Studio**: Dynamically discovers `capabilities.reasoning` (`allowed_options`, `default`) via `GET /api/v1/models` (cached per endpoint/model and stored on presets). Sends `reasoning_effort` strictly within `allowed_options` (e.g., `'off' | 'on'` for binary models like Gemma 4, or `'low' | 'medium' | 'high'` for graded models).
- **Other Providers**: `ollama`, `openrouter`, and `custom` endpoints omit thinking/reasoning parameters so the server falls back to its own default.
