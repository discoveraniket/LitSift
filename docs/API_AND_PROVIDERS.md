# API and Providers

Code-accurate reference for LitSift's LLM provider transports, capability registry, and external literature/metadata integrations.

- For model-key precedence and `.env.example` setup, see [`CONFIGURATION.md`](./CONFIGURATION.md).
- For the ReAct loop and extraction sub-agent, see [`AGENT_SYSTEM.md`](./AGENT_SYSTEM.md).

## Provider Abstraction & Capability Matrix

All provider calls consume an immutable `ResolvedModelTarget` (`src/types/agent.ts`) carrying `provider` (`'gemini' | 'openai-compatible'`), `dialect` (`'gemini' | 'ollama' | 'lmstudio' | 'nvidia' | 'openrouter' | 'custom'`), `tier` (`'frontier' | 'local'`), `modelId`, optional `endpointUrl`, `apiKey`, `contextWindow`, and `reasoningCapability`.

`PROVIDER_CAPABILITIES` in `src/services/providerCapabilities.ts` centralizes wire-protocol differences:

| Dialect | Badge | `structuredOutput` | `thinkingParam` | Default Reasoning Options |
| --- | --- | --- | --- | --- |
| `gemini` | `Gemini` | `json_object` | `none` | `level`: `MINIMAL`, `LOW`, `MEDIUM`, `HIGH` |
| `lmstudio` | `LM Studio` | `json_schema` | `openai_reasoning_effort` | `effort`: `none`, `minimal`, `low`, `medium`, `high`, `xhigh` |
| `ollama` | `Ollama` | `json_object` | `openai_reasoning_effort` | `none` |
| `nvidia` | `NIM` | `json_object` | `nvidia_template_kwargs` | `budget`: `off`, `low`, `med`, `high` |
| `openrouter` | `OpenRouter` | `json_object` | `openai_reasoning_effort` | `none` |
| `custom` | `Custom` | `json_object` | `openai_reasoning_effort` | `none` |

- `applyThinkingEffortToOpenAiPayload()` injects `chat_template_kwargs` + `reasoning_budget` (`1024`/`2048`/`8192`) for `nvidia` and `reasoning_effort` for `lmstudio`. Other OpenAI-compatible dialects omit thinking params so the server uses its default.
- For LM Studio, `fetchLmStudioModelsWithCapabilities()` queries `GET <baseHost>/api/v1/models` to discover per-model `allowed_options` and `max_context_length`; results are cached in-memory via `resolveLmStudioReasoningCapability()`.

## Google Gemini (`src/services/geminiService.ts`)

- **Exports:** `sendChatMessageToGemini()`, `sendGeminiWithTools()`, `parseThinkingAndContent()`.
- **Endpoint / API version:** `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`.
- **Formats & features:** Uses `GeminiContentMessage`, supports inline PDF `inlineData` (20 MB limit enforced upstream in `documentIngestionAdapter.ts`), preserves `thought_signature` inside `rawModelParts`, and parses `<thought>`/`<think>` blocks.
- **Transport retries:** Both `sendChatMessageToGemini()` and `sendGeminiWithTools()` retry HTTP `429` responses up to `MAX_RATE_LIMIT_RETRIES = 2` using `parseRateLimitDelay()` + `sleepWithSignal()`. (By contrast, `runAgentLoop()` itself does not retry non-abort errors; see [`AGENT_SYSTEM.md`](./AGENT_SYSTEM.md).)

## OpenAI-Compatible Providers (`src/services/openAiCompatibleService.ts`)

- **Exports:** `sendOpenAiCompatibleWithTools()`, `normalizeChatCompletionsUrl()`, `resolveProxyUrl()`, `parseOpenAiThinkingAndContent()`, `parseProviderHttpError()`, `formatNetworkErrorMessage()`.
- **URL normalization:** `normalizeChatCompletionsUrl()` appends `/chat/completions` (if ending in `/v1`) or `/v1/chat/completions`, and throws if `endpointUrl` is empty.
- **CORS proxy routing:** `resolveProxyUrl()` rewrites `https://integrate.api.nvidia.com` to `/api/nvidia` in browser origins. This relies on the Vite dev/preview proxy in `vite.config.ts` and is **not** available on static hosting (such as Render) without an external proxy.
- **Structured-output downgrade:** On HTTP `400`/`422` rejecting `response_format`, **or** empty content under `response_format` (`finishReason !== 'length'`, no tool calls), `recordStructuredOutputDowngrade()` caches the downgrade per `endpointUrl::model` for the session and retries once without `response_format`.
- **Error normalization:** `parseProviderHttpError()` handles HTTP `401`, NVIDIA `403`, and OpenRouter daily free-tier `429` (`free-models-per-day`); `formatNetworkErrorMessage()` handles abort and `Failed to fetch` errors.

## Example Configurations

Default endpoints from `PRESET_ENDPOINTS` (`src/services/modelConfigService.ts`):

| Dialect | `provider` | Typical `tier` | Default `endpointUrl` | Auth |
| --- | --- | --- | --- | --- |
| `gemini` | `gemini` | `frontier` | Native Gemini `v1beta` | API key required |
| `openrouter` | `openai-compatible` | `frontier` / `local` | `https://openrouter.ai/api/v1` | API key required |
| `nvidia` | `openai-compatible` | `frontier` / `local` | `https://integrate.api.nvidia.com/v1` | API key required |
| `ollama` | `openai-compatible` | `local` | `http://localhost:11434/v1` | None |
| `lmstudio` | `openai-compatible` | `local` | `http://localhost:1234/v1` | None |
| `custom` | `openai-compatible` | `local` / `frontier` | `http://localhost:8000/v1` | Optional |

## Literature & Metadata Integrations

- **`src/services/openAccessService.ts`:** Queries Europe PMC REST search (`https://www.ebi.ac.uk/europepmc/webservices/rest/search`), fetches JATS XML (`.../fullTextXML`), derives open-access PDF links (`https://europepmc.org/backend/ptpmcrender.fcgi?accid=<pmcid>&blobtype=pdf`), and constructs publisher URLs (`https://doi.org/<doi>`).
- **`src/services/doiMetadataService.ts`:** Checks `.litsift/data/`, `litsift.json`, and Dexie `paperOnlineMetadata` first; performs at most one lifetime Europe PMC lookup per paper/identifier unless `forceRefresh` is passed; persists hits and closed-access/not-found misses.

## Privacy & Data Handling

- Requests go directly from the browser to the selected provider or Europe PMC (except NVIDIA NIM in dev/preview, which passes through Vite's `/api/nvidia` proxy).
- Local providers (`ollama`, `lmstudio`) keep document content on the user's machine.
- Provider API keys remain browser-local and are stripped from `.litsift/state.json`.

## Known Issues & Code Smells

- **Misleading error label (`openAiCompatibleService.ts`):** When `parseProviderHttpError()` sets `suggestedAction`, the thrown message is formatted as `Provider Rate Limit (${response.status}): ...` even for non-429 errors (such as HTTP `401` and `403`).
- **Stale OpenAlex copy:** The header comment in `src/services/openAccessService.ts` and UI text in `src/components/reader/MarkdownAcquisitionModal.tsx` and `src/components/layout/PrimarySideBar.tsx` mention OpenAlex, but no OpenAlex HTTP endpoint is currently called in `src/`.
- **NVIDIA NIM static-host gap:** `/api/nvidia` exists only in Vite `server` and `preview` proxies (`vite.config.ts`). Browser calls to NVIDIA NIM on static hosts fail CORS without an external proxy.
