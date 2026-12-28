# Troubleshooting

Code-verified failure modes, diagnostics, and recovery steps for LitSift.

## Startup & Port Issues

- Confirm Node.js `>= 20` (`.nvmrc`: `20`), run `npm ci`, and start with `npm run dev`.
- Default ports: Vite `dev` and `preview` use port **`3000`** (`vite.config.ts`); Playwright `test:e2e` launches Vite on **`127.0.0.1:4173`** (`playwright.config.ts`).

## Workspace & `.litsift/state.json` Issues

- **Folder picker unavailable:** `showDirectoryPicker` requires a Chromium-based browser (Chrome, Edge, Brave).
- **Files missing from Explorer:** Check `IGNORED_NAMES` in `src/services/workspaceAccessService.ts` (`node_modules`, `.git`, `.vscode`, `.idea`, `dist`, `build`, `__MACOSX`, `.DS_Store`, `Thumbs.db`, `litsift.json`, `.litsift`). Temp/swap files (`.crswap`, `.tmp`, `.part`, `.swp`, `~$*`, `.meta.json`) are excluded from triage by `isNonPaperTriageKey()`.
- **Invalid or unsupported `.litsift/state.json`:** `readPortableWorkspaceState()` throws intentionally instead of overwriting. Preserve `.litsift/backups/` (up to `5` snapshots) and recover via `restoreWorkspaceStateBackup()`, `reinitializeWorkspaceState()`, or `resetWorkspaceStateFresh()` (`DATA_MODEL.md`).

## Model Provider & Network Failures

- **NVIDIA NIM CORS / `Failed to fetch`:** `openAiCompatibleService.ts` rewrites `integrate.api.nvidia.com` → `/api/nvidia`, which only exists in Vite `dev`/`preview` (`vite.config.ts`). Restart the dev server if needed; static Render deployments require an external proxy.
- **Auth & quota errors (`401` / `403` / `429`):** OpenRouter free tier caps at `50` requests/day. *(Known bug: `openAiCompatibleService.ts` currently prefixes non-429 errors that carry `suggestedAction` with `Provider Rate Limit (${status}): ...` — check the HTTP status code.)*
- **Structured JSON rejected:** On HTTP `400`/`422` or empty output under `response_format`, `openAiCompatibleService.ts` caches a session downgrade per `endpointUrl::model` and retries once without `response_format`.
- **Local models (`ollama` / `lmstudio`):** Confirm the server is running on `http://localhost:11434/v1` (Ollama) or `http://localhost:1234/v1` (LM Studio) with browser CORS allowed.

## PDF, Extraction & Reveal Issues

- **Gemini PDF size limit:** Inline multimodal PDFs are capped at `20 MB` (`MAX_GEMINI_INLINE_PDF_BYTES` in `documentIngestionAdapter.ts`).
- **Non-Gemini PDF extraction fails:** Non-local, non-Gemini providers require companion `.md` or `.llm.txt` text. Local models fall back to in-memory PDF.js text extraction (`extractPdfText()`), which fails on scanned PDFs without a selectable text layer.
- **Diagnostics:** Open the Bottom Panel **Output** tab to inspect `agentLogger` telemetry (500-entry in-memory ring buffer, exportable as plain text).
- **Reveal in Explorer fails:** `/api/reveal-folder` (`scripts/viteRevealPlugin.ts`) only runs in Vite `dev`/`preview`, not static builds.

## Build, Lint & Test Failures

```bash
npm run format:check
npm run lint
npm run typecheck    # tsconfig.tools.json only
npm test             # Vitest (node env)
npm run build        # tsc -b (src/) + vite build
```
