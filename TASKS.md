# LitSift2 Implementation Checklist

## Current Phase: PMC Check & Article Re-fetch Telemetry and Bug Fixes

- [x] Task 1: Add `agentLogger` telemetry inside `resolvePaperMetadataWithCache` (`doiMetadataService.ts`) and `preferredFileBase` / `existingPaperId` / `mdPath` support in `downloadPaperToWorkspaceFolder` (`openAccessService.ts`).
- [x] Task 2: Add `agentLogger` + clickable StatusBar (`actionTarget: 'output'`) to `handleRefetchPmcStatus` (`EditorArea.tsx`).
- [x] Task 3: Fix `PaperReaderContainer.handleRefetch` path (`markdown/<fileBase>.md`), identifier resolution, closed-access overwrite guard, `agentLogger`, and clickable StatusBar feedback.
- [x] Task 4: Verify build (`npm run build`) and run targeted telemetry/path unit checks.

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
