## Remaining work checklist

### Code quality

- [x] Update `npm run lint` to include `src`.
- [x] Update `format` and `format:check` to include `src`.
- [ ] Resolve remaining source lint findings:
  - [ ] Keyboard accessibility
  - [x] React hook dependencies
  - [ ] `any` types and assertions (explicit `any` cleared; 12 non-null assertions remain)
  - [ ] Array-index keys
  - [ ] `forEach` style findings
  - [ ] Minor regex and assignment rules
- [ ] Add Node.js version enforcement with `engines`, `.nvmrc`, or `.node-version`.
- [ ] Run a final secrets and hardcoded-path scan.
- [ ] Remove the untracked temporary `repo-polish-brief.md`.
- [ ] Run final verification:
  - [x] `npm run format:check`
  - [ ] `npm run lint` (source lint cleanup remains)
  - [x] `npm test`
  - [x] `npm run build`
  - [x] `git diff --check`

### Current code-quality status

- [x] Hook dependency cleanup completed.
- [x] Initial type-safety cleanup completed for PDF page rendering, PDF reader boundaries, grid state, prompt registry, and triage events.
- [x] Grid tool dynamic `any` cleanup completed.
- [x] Explicit `any` cleanup completed across the targeted agent, grid, reader, filesystem, provider, and parser boundaries.
- [ ] Remaining type-safety cleanup: 12 non-null assertions.
- [ ] Accessibility cleanup: remaining grid, reader, sidebar, and context-menu findings.
- [ ] Low-risk style cleanup: `forEach`, array-index keys, regex, and assignment rules.

### Portfolio presentation

- [ ] Capture 1–2 screenshots of the working product.
- [ ] Optionally create a 30–60 second screen recording or GIF.
- [ ] Add screenshots/GIF to `README.md`.
- [x] Configure GitHub About metadata.
- [x] Decide whether to pin the repository.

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
