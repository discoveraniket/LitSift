## Remaining work checklist

### Code quality

- [x] Update `npm run lint` to include `src`.
- [x] Update `format` and `format:check` to include `src`.
- [x] Resolve remaining source lint findings:
  - [x] Keyboard accessibility
  - [x] React hook dependencies
  - [x] `any` types and assertions
  - [x] Array-index keys
  - [x] `forEach` style findings
  - [x] Minor regex and assignment rules
- [x] Declare Node.js >=20 support with `package.json` `engines` and `.nvmrc`; CI already runs Node 20.
- [x] Scan tracked files for secrets and hardcoded developer paths; no suspicious matches found.
- [x] Remove the untracked temporary `repo-polish-brief.md`.
- [x] Run final verification after the current accessibility and README changes:
  - [x] `npm run format:check`
  - [x] `npm run lint`
  - [x] `npm test` (22 tests passed)
  - [x] `npm run build`
  - [x] `git diff --check`

### Current code-quality status

- [x] Hook dependency cleanup completed.
- [x] Initial type-safety cleanup completed for PDF page rendering, PDF reader boundaries, grid state, prompt registry, and triage events.
- [x] Grid tool dynamic `any` cleanup completed.
- [x] Explicit `any` cleanup completed across the targeted agent, grid, reader, filesystem, provider, and parser boundaries.
- [x] Remaining non-null assertions removed with explicit guards and narrowed values.
- [x] Accessibility cleanup: grid, reader, sidebar, and context-menu findings.
- [x] Low-risk style cleanup: `forEach`, array-index keys, regex, and assignment rules.

### Portfolio presentation

- [x] Capture a screenshot of the working product using synthetic data.
- [ ] Optionally create a 30–60 second screen recording or GIF.
- [x] Add the screenshot to `README.md`.
- [x] Configure GitHub About metadata.
- [x] Decide whether to pin the repository.

### Portable workspace state

- [x] Implement portable workspace state in commits `235f137`, `020ded4`, and `5e719cc`.
- [x] Add versioned `.litsift/state.json` persistence for grid data and provenance, triage, chat sessions, workbench layout, editor session, reader preferences, and portable non-secret settings.
- [x] Migrate matching legacy browser state when opening a workspace; reconcile the designated CSV while retaining provenance for matching rows.
- [x] Keep provider API keys device-local and exclude preset API keys from portable state.
- [x] Add validation and recovery choices for restoring a valid backup or reinitializing managed state.
- [x] Add automated tests for workspace-state validation and CSV/provenance reconciliation.
- [x] Fix the recovery dialog path and stop the workspace restore / reader-format update loops; user confirmed the loop is fixed.
- [ ] Manually verify migration, workspace switching, recovery, and copy-to-another-browser restoration.
- [ ] Review `.litsift/` contents and user-facing behavior in the browser before treating portability as fully verified.

### Handoff notes

- Start with `AGENTS.md` for repository commands and guardrails, then use this checklist for current progress.
- Latest committed implementation is `5e719cc`. The user confirmed the update loop is fixed.
- A synthetic workspace-folder check was attempted, but the browser automation could not expose the native directory picker. The migration, workspace switching, recovery, and copied-workspace checks remain unverified; do not describe portability as fully verified.
- Preserve unrelated user files such as `docs/temp.txt` and `litsift.json`, along with the ignored local `.env.local`.

## GitHub About fields

### Description

```text
LitSift is an AI-assisted literature research workbench for discovering, triaging, reading, and extracting structured evidence from research papers with human review and provenance tracking.
```

### Website

```text
https://litsift.onrender.com/
```

### Topics

Add these six lowercase topics:

```text
ai
literature-review
research-tools
react
typescript
document-ai
```

Recommended GitHub settings:

- Keep Releases unchecked.
- Keep Packages unchecked.
- Keep Deployments unchecked unless you actively want Render deployment details shown.
- Consider pinning the repository; the screenshot and final lint cleanup are now in place.
