# LitSift

LitSift is an AI-assisted literature research workbench for discovering papers, triaging sources, reading PDFs and Markdown, extracting structured evidence, and reviewing the result with human control.

[View live website](https://litsift.onrender.com/)

![LitSift demo](public/litsift-demo.gif)
![LitSift workbench showing a research evidence grid](public/litsift-workbench.png)

## What it does

- Search for and ingest research papers into a local workspace.
- Triage papers and open PDF or Markdown reading views.
- Extract structured evidence into configurable data grids.
- Preserve provenance so extracted values can be traced back to source text.
- Use hosted or local OpenAI-compatible model providers through the settings UI.

LitSift is designed for researchers and teams who want AI assistance without giving up reviewable, human-controlled research decisions.

## Run locally

### Requirements

- Node.js 20+
- npm
- A modern browser; some workspace features use the File System Access API

```bash
git clone <repository-url>
cd LitSift_v2
npm ci
npm run dev
```

Open the URL printed by Vite. To verify a production build:

```bash
npm run build
npm run preview
```

### Model providers

Copy `.env.example` to `.env.local` only if you want to configure providers through environment variables. API keys can also be configured in the application settings. Never commit `.env.local` or real credentials.

Local OpenAI-compatible providers such as Ollama and LM Studio can be configured with their local endpoint in settings. Hosted providers may require their own API key and availability.

## Development checks

```bash
npm run format:check
npm run lint
npm test
npm run build
```

See [AGENTS.md](AGENTS.md) for the architecture map, agent guardrails, and copy-pasteable contributor commands.
See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for Render configuration, provider variables, and browser requirements.

## Architecture

- `src/components/` — workbench, ingestion, reader, grid, chat, and settings UI.
- `src/agent/` — agent loop, strategies, tools, extraction, and telemetry.
- `src/services/` — persistence, model providers, PDF/open-access handling, provenance, and domain services.
- `src/hooks/` — stateful workspace, layout, chat, and grid behavior.
- `src/utils/` — parsing, export, formatting, and deterministic transformations.

## Project status and limitations

The deployed application is working and actively evolving. Model-backed features depend on the selected provider and credentials; local persistence and file access depend on browser support and permissions. The repository intentionally keeps external provider calls out of the automated unit-test suite.

## License and author

Released under the [MIT License](LICENSE).

Built by [Aniket Sarkar](https://github.com/discoveraniket).
