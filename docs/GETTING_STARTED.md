# Getting Started

First-time local setup and verification workflow for LitSift.

## Prerequisites

- **Node.js `>= 20`** (`.nvmrc` specifies `20`) and `npm`.
- **Chromium-based browser** (Chrome, Edge, Brave) for File System Access API (`showDirectoryPicker`) local workspace folders.
- Optional model-provider credentials (or a local Ollama / LM Studio server).

## Setup & Run

```bash
npm ci
npm run dev
```

Vite serves the app on `http://localhost:3000` (`vite.config.ts`).

## First Workflow

1. Click **Open Workspace** (or **Open Folder**) to select a local folder.
2. Search for papers via **Paper Search (Open Access)** or import local PDF/Markdown files.
3. Review paper metadata and assign triage statuses (`pending`, `done`, `review`, `deleted`).
4. Open a paper in PDF, Markdown, or **Split View (PDF & MD)**.
5. Configure a hosted or local model provider in **Settings** (or copy `.env.example` to `.env.local`).
6. Run extraction into the data grid, inspect provenance links, and edit cells if needed.

## Verification Commands

Matches `.github/workflows/ci.yml`:

```bash
npm run format:check
npm run lint
npm run typecheck                 # checks tsconfig.tools.json only
npm test                          # Vitest (node env)
npx playwright install chromium   # once before running E2E locally
npm run test:e2e                  # Playwright on http://127.0.0.1:4173
npm run build                     # tsc -b (checks src/) + vite build
```

## Setup Notes

- The `/api/nvidia` CORS proxy and `/api/reveal-folder` helper run only under Vite `dev`/`preview` (`vite.config.ts`, `scripts/viteRevealPlugin.ts`), not static builds.
- Visual screenshots live in `public/litsift-demo.gif` and `public/litsift-workbench.png`.
- See [`CONFIGURATION.md`](./CONFIGURATION.md), [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md), and [`DEPLOYMENT.md`](./DEPLOYMENT.md).
