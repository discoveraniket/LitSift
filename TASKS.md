# LitSift2 Implementation Checklist

## Current Phase: Check-Once Bibliographic Metadata & Dynamic LLM Fallback

- [x] Task 1: Persist `isOpenAccess`, `hasOnlineJson`, `onlineCheckStatus`, `onlineCheckedAt`, `checkedDoi`, and `bibliographicMetadata` in `litsift.json` (`fileSystemService.ts`, `openAccessService.ts`).
- [x] Task 2: Add check-once resolver `resolvePaperMetadataWithCache` (DOI / PMID / title lookup, caching hits and misses), shared `applyMetadataToRow`, and `getUnresolvedMetadataColumns` (`doiMetadataService.ts`, `csvGridParser.ts`).
- [x] Task 3: Preserve front-matter author blocks in `.llm.txt` and extract unresolved metadata via single-object `_paperMeta` + `_paperMetaEvidence` fallback (`pdfLlmContextFormatter.ts`, `documentIngestionAdapter.ts`, `structuredExtraction.ts`, `extractionSubAgent.ts`, `gridTools.ts`).
- [x] Task 4: Reuse `applyMetadataToRow` across `BottomPanelDataGrid.tsx` and `DataGridWorkspace.tsx`, and add `Backfill Missing Metadata` to `BottomPanel.tsx` `···` menu.
- [x] Task 5: Verify build and runtime unit checks (`npm run build` + verification script).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
