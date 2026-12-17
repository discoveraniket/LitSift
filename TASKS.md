# LitSift2 Implementation Checklist

## Current Phase: Persistent PMC Status & Manifest Write Serialization

- [x] Task 1: Serialize `litsift.json` I/O (`withManifestLock`, `mutateWorkspaceManifest`), guard against overwriting non-missing files, enforce write permissions, and preserve `papers`/`triage` during `handleRenameWorkspace`.
- [x] Task 2: Add `paperOnlineMetadata` table (v3) in `src/services/db.ts`.
- [x] Task 3: Persist and resolve `onlineCheckStatus` / `isOpenAccess` / `bibliographicMetadata` across both `litsift.json` and Dexie in `src/services/doiMetadataService.ts`.
- [x] Task 4: Hydrate `activePaperManifest` from Dexie fallback and request write permission on user-triggered PMC refetch in `src/components/layout/EditorArea.tsx`.
- [x] Task 5: Verify `npx tsc --noEmit` and `npm run build`.

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
