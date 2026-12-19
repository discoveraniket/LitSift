# Troubleshooting

> Common problems and investigation paths.

## Application will not start

- Confirm Node.js version.
- Run `npm ci`.
- Check the Vite output.
- Check for port conflicts.

## Workspace cannot be opened

- Confirm browser File System Access support.
- Check directory permission prompts.
- Confirm the folder is available locally.
- Try refreshing the workspace.

## Files are missing from the workspace

- Refresh the workspace scan.
- Check ignored file names and extensions.
- Confirm browser permission remains active.
- Inspect the workspace manifest.

## Model request fails

- Confirm the selected provider.
- Confirm the API key or local endpoint.
- Check model availability.
- Check provider rate limits.
- Review the agent timeline and error message.

## Local model does not connect

- Confirm Ollama/LM Studio is running.
- Confirm the endpoint URL.
- Confirm CORS/network settings.
- Confirm the selected model exists.

## PDF or Markdown reading problem

- Confirm the source file exists.
- Check browser PDF support.
- Try the Markdown acquisition workflow.
- Inspect conversion/helper logs.

## Extraction problem

- Confirm the source has usable text.
- Confirm the extraction schema.
- Check provider capability for PDF input.
- Review the generated evidence and tool timeline.

## Build or lint failure

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
```

## Reporting a bug

- Include browser and operating system.
- Include provider/model information without exposing credentials.
- Include reproduction steps.
- Include relevant console or agent error output.
- Attach a minimal example when possible.
