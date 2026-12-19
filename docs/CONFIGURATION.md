# Configuration

> Configuration reference for local development, model providers, and browser capabilities.

## Configuration sources

- `.env.example` and local environment variables.
- Browser-local model configuration.
- Workspace-local files and manifest.
- Vite/build configuration.

## Environment variables

Document each variable from `.env.example` here:

- `GEMINI_API_KEY` — Google Gemini access.
- `OPENROUTER_API_KEY` — OpenRouter access.
- `NVIDIA_API_KEY` — NVIDIA NIM access.
- `GENERIC_ENDPOINT_API_KEY` — custom OpenAI-compatible endpoint access.

## Provider configuration

- Google Gemini.
- OpenAI-compatible hosted endpoints.
- Ollama.
- LM Studio.
- Custom compatible endpoints.

## Model settings

- Active model preset.
- Endpoint URL.
- API key.
- Thinking effort.
- Dedicated extraction model.
- Local versus frontier strategy.
- Optional meta-tooling.

## Browser requirements

- File System Access API.
- IndexedDB/local storage.
- PDF rendering support.

## Security guidance

- Never commit real credentials.
- Never place credentials in screenshots.
- Use `.env.local` for local-only values.
- Prefer application settings for user-specific configuration.

## TODO

- Add a provider capability matrix.
- Document recommended local model configurations.
- Document configuration precedence and reset behavior.
