# LitSift

LitSift is an AI-assisted literature research workbench for discovering papers, triaging sources, reading PDFs and Markdown, and extracting structured evidence for human review.

[View live website](https://litsift.onrender.com/)

![LitSift demo](public/litsift-demo.gif)
![LitSift workbench showing a research evidence grid](public/litsift-workbench.png)

## Why LitSift?

Literature reviews involve finding and reading papers, then organizing findings into comparable tables. LitSift brings those steps into one workspace and uses AI to assist with extraction while keeping source evidence available for researchers to check.

## Research workflow

1. Search for papers or add sources to a workspace.
2. Triage papers and read them in the PDF or Markdown view.
3. Extract evidence into a configurable data grid with a selected model provider.
4. Review extracted values and trace them back to source text through provenance.

The researcher remains responsible for checking evidence and making research decisions.

## Run locally

### Requirements

- Node.js 20+
- npm
- A modern browser; some workspace features use the File System Access API

```bash
git clone https://github.com/discoveraniket/LitSift.git
cd LitSift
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

## Authors

- **[Dr. Adhip Mukhopadhyay](https://www.linkedin.com/in/adhip-mukhopadhyay-ph-d-8634011b)** — *Phage & Virology Domain Specialist*: Biology domain expertise, and active biological curation.
- **[Aniket Sarkar](https://github.com/discoveraniket)** — *Technical Lead & Developer*: Application architecture, UI/UX design, web app development, and database maintenance.
