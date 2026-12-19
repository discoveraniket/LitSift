# Testing

> Testing strategy and verification commands for LitSift.

## Testing goals

- Protect deterministic transformations.
- Keep CI credential-free.
- Detect TypeScript and production-build failures.
- Preserve core grid, parsing, context, and export behavior.

## Test layers

### Unit tests

- Grid operations.
- Filename sanitization.
- Schema and parsing.
- Citation export.
- Context and provider capability logic.

### Integration/manual tests

- Browser File System Access.
- PDF rendering.
- External metadata services.
- Model-provider requests.
- Local model endpoints.

### Build checks

- TypeScript project build.
- TypeScript checks for Vite configuration and maintenance scripts.
- Vite production bundle.
- Biome formatting.
- Biome linting.

## Commands

```bash
npm test
npm test -- tests/filenameSanitizer.test.ts
npm test -- -t "test name"
npm run format:check
npm run lint
npm run typecheck
npm run build
```

## Test boundaries

- Do not require paid API keys in unit tests.
- Mock external providers.
- Keep browser-only integration tests separate.
- Avoid tests that depend on a real user workspace.

## Adding a test

1. Identify a deterministic boundary.
2. Add a focused fixture.
3. Cover success and failure behavior.
4. Run the targeted test.
5. Run the full suite.

## CI

- Install with `npm ci`.
- Run format check.
- Run lint.
- Run the Vite config and scripts TypeScript check.
- Run tests.
- Run production build.

## TODO

- Add browser smoke tests.
- Add provider adapter contract tests.
- Add coverage reporting if useful.
