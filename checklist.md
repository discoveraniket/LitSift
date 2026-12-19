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
- [ ] Run a final secrets and hardcoded-path scan.
- [ ] Remove the untracked temporary `repo-polish-brief.md`.
- [x] Run final verification:
  - [x] `npm run format:check`
  - [x] `npm run lint`
  - [x] `npm test`
  - [x] `npm run build`
  - [x] `git diff --check`

### Current code-quality status

- [x] Hook dependency cleanup completed.
- [x] Initial type-safety cleanup completed for PDF page rendering, PDF reader boundaries, grid state, prompt registry, and triage events.
- [x] Grid tool dynamic `any` cleanup completed.
- [x] Explicit `any` cleanup completed across the targeted agent, grid, reader, filesystem, provider, and parser boundaries.
- [x] Remaining non-null assertions removed with explicit guards and narrowed values.
- [ ] Accessibility cleanup: remaining grid, reader, sidebar, and context-menu findings.
- [ ] Low-risk style cleanup: `forEach`, array-index keys, regex, and assignment rules.

### Portfolio presentation

- [ ] Capture 1–2 screenshots of the working product.
- [ ] Optionally create a 30–60 second screen recording or GIF.
- [ ] Add screenshots/GIF to `README.md`.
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

- Start with `AGENTS.md` for repository commands and guardrails, then use this checklist for current progress. Read `repo-polish-brief.md` for the original repo-polish objective and remaining portfolio/security work.
- Latest committed implementation is `5e719cc`. The user confirmed the update loop is fixed.
- Current working tree has an uncommitted change to this checklist. Untracked files `docs/temp.txt`, `litsift.json`, and `repo-polish-brief.md` are user data; inspect and preserve them.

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
- Consider pinning the repository once screenshots and final lint cleanup are complete.
