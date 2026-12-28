# Deployment Guide

LitSift is deployed at [litsift.onrender.com](https://litsift.onrender.com/).

## Render static-site configuration

Configure the Render service as a static site using:

- Build command: `npm ci && npm run build`
- Publish directory: `dist`
- Node version: `20` or newer (`.nvmrc` specifies `20`)

The Vite build produces a single-page application. If client-side navigation is added, configure the host to rewrite unknown paths to `/index.html`.

## Static Host Limitations (Dev/Preview vs. Render `dist/`)

- **NVIDIA NIM proxy (`/api/nvidia`):** `vite.config.ts` proxies `/api/nvidia` → `https://integrate.api.nvidia.com` in Vite `server` and `preview` (port `3000`), and `openAiCompatibleService.ts` rewrites browser requests accordingly. Static hosting (`dist/`) does **not** include this proxy, so browser calls to NVIDIA NIM fail CORS without an external reverse proxy.
- **Reveal in Explorer (`/api/reveal-folder`):** `scripts/viteRevealPlugin.ts` (called by `systemExplorerService.ts`) runs only inside Vite `dev` and `preview` servers and is unavailable on static builds.

## Environment variables

The supported provider variables are documented in [`.env.example`](../.env.example):

- `GEMINI_API_KEY`
- `OPENROUTER_API_KEY`
- `NVIDIA_API_KEY`
- `GENERIC_ENDPOINT_API_KEY`

These values are consumed at build time by Vite (`vite.config.ts` sets `envPrefix: ['VITE_', 'GEMINI_', 'OPENROUTER_', 'NVIDIA_', 'GENERIC_']` and injects both `VITE_*` and unprefixed aliases via `define`). Any key included in a browser build can be inspected by users, so only use credentials intended for client-side access. Never commit `.env.local` or real credentials.

Users may also configure providers inside LitSift’s settings UI. Local providers such as Ollama and LM Studio require the user’s local server and endpoint to be available in their browser environment.

## PDF and text workflows

PDF viewing, DOI inspection, and last-resort text extraction run in the browser with PDF.js; no local Python helper is required. When a text-only local model is selected and a paper has no usable Markdown or text companion, LitSift extracts selectable text from all PDF pages in memory for that request. This fallback does not create a workspace file. Scanned PDFs without a text layer need OCR-generated text or a PDF-capable provider such as Gemini. Markdown acquisition continues to use DOI lookup and Open Access sources; LitSift does not convert PDFs to Markdown offline.

## Browser requirements

Workspace folder operations use the File System Access API. Use a modern Chromium-based browser such as Chrome, Edge, or Brave for the complete local-workspace experience. Hosted model calls and local model calls may also be affected by provider CORS and network policy.

## Post-deploy checklist

Run these checks after a Render deployment:

- [ ] Open the live URL and confirm the LitSift shell renders without blocking console errors.
- [ ] Open paper search/ingestion without configuring an API key.
- [ ] Open the reader and extraction grid using a sample paper or local fixture.
- [ ] Open Settings and confirm missing provider credentials produce a clear message.
- [ ] Verify workspace permissions are requested only after a workspace action.
- [ ] Test one configured provider in a non-production account, if applicable.
- [ ] Confirm no credential, local path, PDF, or workspace data was added to the commit.

The no-key checks should work on the hosted app without external model access. Provider-backed checks require the selected provider and its credentials. These checks remain manual because CI intentionally does not depend on Render availability, browser automation, or paid APIs.

## Dependency audit note

Run `npm audit --omit=dev` before deployment. Development-tool findings from Vite/Vitest do not ship as application dependencies, but should be reviewed before upgrading tooling. Avoid `npm audit fix --force` without a separate compatibility review.
