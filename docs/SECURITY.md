# Security

Security boundaries, implemented protections, and verified security/safety gaps in LitSift.

## Implemented Protections

- **Markdown HTML sanitization:** `src/utils/markdownAstConfig.ts` applies `rehypeRaw` followed by `[rehypeSanitize, academicSanitizeSchema]` when rendering Markdown (`src/utils/markdownRenderer.tsx`).
- **Credential isolation:** Provider API keys live in browser-local storage (`litsift_*_api_key`) or build-time `.env.local`. `workspaceStateService.ts` strips `apiKey` from `savedModelPresets` both on write and on `applyPortableWorkspaceState()`. Closing a workspace (`clearActiveBrowserWorkspaceState()`) clears workspace-scoped state while preserving credentials.
- **Workspace & filesystem safety:** Write operations verify directory permissions (`verifyHandlePermission()` in `workspaceAccessService.ts`), scans skip `IGNORED_NAMES`, triage skips `isNonPaperTriageKey()` (temp/swap/dotfiles), manifest and state writes are serialized (`withManifestLock()`, `writeQueue`), and `.litsift/backups/` retains up to `5` prior valid snapshots. Invalid or unsupported `.litsift/state.json` throws instead of silently overwriting.

## Known Found Security Issues & Gaps

- **Dev/preview folder-reveal endpoint (`scripts/viteRevealPlugin.ts`):** `POST /api/reveal-folder` and `/api/reveal-in-explorer` (active only in Vite `dev`/`preview`, not static `dist/` builds) accept an arbitrary `absolutePath` in the JSON body and pass resolved paths or `folderName` into `exec()` / `execSync()` (`explorer.exe`, `open`, `xdg-open`, PowerShell) without input escaping or workspace-root confinement.
- **Client-bundle keys & query parameter:** Env keys in `.env.local` are inlined into the static JS bundle (`vite.config.ts` `define`) and are inspectable by users. `src/services/geminiService.ts` sends the Gemini API key in the URL query string (`?key=...`).
- **No per-tool authorization gate:** `executeToolCall()` (`src/agent/tools/registry.ts`) runs any tool exposed to the active strategy immediately without per-call user confirmation prompts (`AGENT_SYSTEM.md`). Local meta-tooling (`load_tool_suite`) reduces context tokens; it is not a security boundary.

## Data Flow & Secrets

- Workspace files stay on the user's machine; only content included in a turn or lookup leaves the browser to the selected provider or Europe PMC.
- Never commit `.env.local`, API keys, PDFs, user workspaces, or generated artifacts.

## Vulnerability Reporting

<!-- TODO: Owner to configure the preferred private reporting channel. -->

- Do not publish undisclosed vulnerabilities, live credentials, or private documents publicly.
- Include affected version/commit, impact, and minimal reproduction steps.

## Security Review Checklist

- [ ] No secrets or `.env.local` files staged.
- [ ] Provider data flow reviewed.
- [ ] Destructive filesystem operations remain explicit and permission-checked.
- [ ] Markdown rendering changes preserve `rehypeSanitize`.
