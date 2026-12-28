# Project Roadmap

Strictly tracks **verified uncompleted checks, known bugs, code smells, and concrete technical gaps** found in the repository (no speculative feature wishlists).

## Open Browser Verification

- [ ] Verify portable workspace migration, switching, backup recovery, and restoration from a copied workspace in another browser.
- [ ] Inspect `.litsift/` contents and confirm the workspace-state experience in the browser.

## Known Bugs & Security Issues

- [ ] **`scripts/viteRevealPlugin.ts` — dev/preview shell execution & path validation:** `POST /api/reveal-folder` and `/api/reveal-in-explorer` accept arbitrary `absolutePath` values and interpolate paths/`folderName` into `exec()` / `execSync()` (`explorer.exe`, `open`, `xdg-open`, PowerShell) without escaping or workspace-root confinement.
- [ ] **`src/services/openAiCompatibleService.ts` — misleading error prefix:** Errors from `parseProviderHttpError()` that include `suggestedAction` are formatted as `Provider Rate Limit (${response.status}): ...` even for non-429 statuses (such as HTTP `401` and `403`).

## Known Code Smells & Stale References

- [ ] **Stale OpenAlex copy:** `src/services/openAccessService.ts` header comment, `src/components/reader/MarkdownAcquisitionModal.tsx`, and `src/components/layout/PrimarySideBar.tsx` mention OpenAlex, though `src/` only calls Europe PMC + DOI/PMID/PMCID endpoints.
- [ ] **`src/agent/tools/registry.ts` — untyped `signal`:** `ToolExecutionContext` passes `signal` (`AbortSignal`) via `[key: string]: any` instead of an explicit optional property.
- [ ] **`src/hooks/useAgent.ts` — ignored loop event:** `agentLoop.ts` emits `step_start`, which `useAgent` currently ignores.

## Known Testing, Typecheck & Deployment Gaps

- [ ] **Provider HTTP transport tests:** `tests/` lacks HTTP-mocked unit tests for `geminiService.ts` and `openAiCompatibleService.ts` (SSE streaming, 429 retry, and `response_format` downgrade paths).
- [ ] **Unit-test typechecking:** `npm run typecheck` checks `tsconfig.tools.json` (`tests/e2e/` only), leaving `tests/*.test.ts` outside `typecheck`.
- [ ] **Static-host proxy parity (`vite.config.ts`):** `/api/nvidia` CORS proxy and `/api/reveal-folder` exist only in Vite `dev`/`preview`, not static `dist/` deployments.
