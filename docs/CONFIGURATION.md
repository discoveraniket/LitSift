# Configuration

Configuration reference for local development, environment variables, model presets, precedence, and browser requirements.

- For provider wire protocols and capability matrices, see [`API_AND_PROVIDERS.md`](./API_AND_PROVIDERS.md).
- For `.litsift/state.json` persistence details, see [`DATA_MODEL.md`](./DATA_MODEL.md).

## Environment Variables (`.env.example` & `vite.config.ts`)

Copy `.env.example` to `.env.local` only when testing hosted model providers locally. Never commit `.env.local` or real keys.

| Variable | `VITE_*` Alias | Provider |
| --- | --- | --- |
| `GEMINI_API_KEY` | `VITE_GEMINI_API_KEY` | Google Gemini |
| `OPENROUTER_API_KEY` | `VITE_OPENROUTER_API_KEY` | OpenRouter |
| `NVIDIA_API_KEY` | `VITE_NVIDIA_API_KEY` | NVIDIA NIM |
| `GENERIC_ENDPOINT_API_KEY` | `VITE_GENERIC_ENDPOINT_API_KEY` | Custom OpenAI-compatible endpoint |

`vite.config.ts` sets `envPrefix: ['VITE_', 'GEMINI_', 'OPENROUTER_', 'NVIDIA_', 'GENERIC_']` and injects both forms via `define` at build time. Any key included in a client build is inspectable in the browser bundle.

## Dev/Preview Ports & Proxy

- **Vite dev / preview (`vite.config.ts`):** port `3000`, proxies `/api/nvidia` → `https://integrate.api.nvidia.com`.
- **Playwright E2E (`playwright.config.ts`):** launches Vite on `http://127.0.0.1:4173`.
- **Node.js:** `>= 20` (`.nvmrc` specifies `20`).

## Model Presets & Endpoints

Built-in presets from `QUICK_MODELS` (`src/types/chat.ts`):

| Preset ID | Wire `modelId` | `tier` | `providerDialect` | Context Window |
| --- | --- | --- | --- | --- |
| `builtin:gemini-3.1-flash-lite` (default) | `gemini-3.1-flash-lite` | `frontier` | `gemini` | `1_000_000` |
| `builtin:openrouter-nemotron-3.5-free` | `nvidia/nemotron-3.5-lightning:free` | `local` | `openrouter` | `32_768` |

Default endpoints from `PRESET_ENDPOINTS` (`src/services/modelConfigService.ts`):
- `ollama`: `http://localhost:11434/v1`
- `lmstudio`: `http://localhost:1234/v1`
- `nvidia`: `https://integrate.api.nvidia.com/v1`
- `openrouter`: `https://openrouter.ai/api/v1`
- `custom`: `http://localhost:8000/v1`

## Configuration Precedence & Keys

`resolveApiKeyForDialect()` (`src/services/modelConfigService.ts`) resolves keys in strict order:
1. `presetApiKey` on the selected preset
2. Dialect-specific `localStorage` key (`litsift_gemini_api_key`, `litsift_openrouter_api_key`, `litsift_nvidia_api_key`, `litsift_custom_api_key`)
3. Vite-injected `import.meta.env.VITE_*` or unprefixed env var (`ollama` and `lmstudio` always resolve to `''`)

Other runtime settings (`src/services/modelConfigService.ts`, `src/utils/themeManager.ts`):
- `litsift_active_preset_id_v2` — active model preset ID
- `litsift_meta_tooling_enabled` — local dynamic tool-suite loading (defaults to `true`)
- `litsift_thinking_effort_v1` — configured thinking effort
- `litsift_dedicated_extraction_v2` — optional dedicated extraction model config
- `litsift_app_theme` — `'dark' | 'light' | 'system'` (defaults to `'dark'`)

## Portable Sync & Reset Behavior

- Non-secret model settings mirror into `.litsift/state.json` via `savePortableSection('settings', ...)` with `apiKey` stripped from `savedModelPresets`.
- Closing a workspace runs `clearActiveBrowserWorkspaceState()`, which clears workspace-scoped `localStorage` keys (grid, triage, chat, layout, session, reader format, active workspace ID) while preserving API keys, model presets, and device-level theme.

## Browser Requirements & Ignored Workspace Names

- Chromium-based browser with File System Access API (`showDirectoryPicker`), IndexedDB (Dexie), `localStorage`, and PDF.js (`pdfjs-dist`).
- `src/services/workspaceAccessService.ts` skips these `IGNORED_NAMES` during workspace scans: `node_modules`, `.git`, `.vscode`, `.idea`, `dist`, `build`, `__MACOSX`, `.DS_Store`, `Thumbs.db`, `litsift.json`, `.litsift`.
