# Getting Started

> First-time setup and first successful LitSift workflow.

## Prerequisites

- Node.js 20 or newer.
- npm.
- Modern browser with File System Access API support for local workspaces.
- Optional model-provider credentials.

## Installation

```bash
npm ci
```

## Local development

```bash
npm run dev
```

## First workflow

1. Open or create a workspace folder.
2. Search for or import a paper.
3. Review paper metadata.
4. Assign a triage status.
5. Open the PDF or Markdown reader.
6. Configure a model provider.
7. Run an extraction into the data grid.
8. Inspect provenance and edit the result if needed.

## Verification commands

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

## Optional configuration

- Copy `.env.example` to `.env.local` when required.
- Configure hosted or local providers in the settings UI.

## Troubleshooting

- See [CONFIGURATION.md](CONFIGURATION.md).
- See [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
- See [DEPLOYMENT.md](DEPLOYMENT.md).

## TODO

- Add screenshots for the first workflow.
- Add Windows-specific setup notes if needed.
