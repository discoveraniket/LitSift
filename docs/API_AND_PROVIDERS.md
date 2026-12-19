# API and Providers

> Outline of external integrations and provider abstraction boundaries.

## Provider abstraction

- Resolved model target.
- Provider capabilities.
- Provider dialect.
- Endpoint configuration.
- API-key resolution.
- Error normalization.

## Google Gemini

- Content message format.
- Tool/function-call format.
- Inline PDF data support.
- Thinking and streaming behavior.
- Required credentials.

## OpenAI-compatible providers

- Message conversion.
- Tool-call conversion.
- Compatible endpoint configuration.
- Local provider support.
- Hosted compatible provider support.

## Supported provider categories

- Google Gemini.
- OpenRouter.
- NVIDIA NIM.
- Ollama.
- LM Studio.
- Custom OpenAI-compatible endpoints.

## Paper and metadata integrations

- DOI resolution.
- PMID resolution.
- Europe PMC or metadata sources.
- Open-access search.
- Paper download.

## Request lifecycle

1. Resolve credentials and provider settings.
2. Resolve model capabilities.
3. Build provider-specific messages.
4. Send the request.
5. Stream or parse the response.
6. Normalize tool calls and content.
7. Surface errors and metrics.

## Failure handling

- Missing credentials.
- Unsupported model capabilities.
- Rate limits.
- Network failures.
- Invalid responses.
- Aborted requests.

## Privacy and data handling

- What data leaves the browser.
- What remains local.
- Provider-specific considerations.

## TODO

- Add provider capability table.
- Add example configurations.
- Document API version assumptions.
