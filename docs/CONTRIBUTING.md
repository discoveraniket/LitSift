# Contributing

> Contribution standards for code, documentation, and product changes.

## Before starting

- Read `AGENTS.md`.
- Check the existing issues or task context.
- Inspect the relevant architecture and service boundaries.
- Avoid changing persistence formats without a migration plan.

## Development setup

```bash
npm ci
npm run dev
```

## Change guidelines

- Keep behavior changes separate from broad structural refactors.
- Prefer small, reviewable commits.
- Preserve provider and browser boundaries.
- Keep deterministic logic testable.
- Do not commit secrets, PDFs, user workspaces, or generated artifacts.
- Keep accessibility behavior explicit.
- Update documentation when user workflows change.

## Code style

- TypeScript and React conventions.
- Biome formatting and linting.
- Explicit types at domain boundaries.
- Reusable services for external integrations.
- Clear error handling for async workflows.

## Testing requirements

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

## Commit guidance

- Use clear imperative commit messages.
- Keep one logical change per commit.
- Mention tests or verification in the pull request.

## Pull requests

- Explain the user or engineering problem.
- Summarize the implementation.
- Include screenshots for UI changes.
- List tests run.
- Call out provider, persistence, or migration impact.

## Review checklist

- [ ] No credentials or local artifacts are included.
- [ ] Tests cover new deterministic behavior.
- [ ] Accessibility is considered.
- [ ] Documentation is updated.
- [ ] Build and lint pass.
