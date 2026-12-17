
## Completed Phase: Hybrid Empty-Grid Extraction & Bottom Panel Menu (2026-12-14)

- [x] Task 1: Extend `StatusBar.tsx` with `loading`/`success`/`error` pill states, sticky duration (`0`), and clickable panel navigation.
- [x] Task 2: Implement `src/services/quickExtractService.ts` and wire `useChat.ts` + `ChatContainer.tsx` for closed-sidebar orientation sync and `Ask Agent` handoff.
- [x] Task 3: Add icon-only floating pill (`Sparkles` + tooltip) and error handoff banner to `BottomPanelDataGrid.tsx`.
- [x] Task 4: Remove `×` and inline `Undo`/`Redo` from `BottomPanel.tsx` header; keep `Maximize` beside a portal-rendered `···` menu.
- [x] Task 5: Verify build (`npm run build`).

## Completed Phase: Check-Once Bibliographic Metadata & Dynamic LLM Fallback (2026-12-14)

- [x] Task 1: Persist `isOpenAccess`, `hasOnlineJson`, `onlineCheckStatus`, `onlineCheckedAt`, `checkedDoi`, and `bibliographicMetadata` in `litsift.json` (`fileSystemService.ts`, `openAccessService.ts`).
- [x] Task 2: Add check-once resolver `resolvePaperMetadataWithCache` (DOI / PMID / title lookup, caching hits and misses), shared `applyMetadataToRow`, and `getUnresolvedMetadataColumns` (`doiMetadataService.ts`, `csvGridParser.ts`).
- [x] Task 3: Preserve front-matter author blocks in `.llm.txt` and extract unresolved metadata via single-object `_paperMeta` + `_paperMetaEvidence` fallback (`pdfLlmContextFormatter.ts`, `documentIngestionAdapter.ts`, `structuredExtraction.ts`, `extractionSubAgent.ts`, `gridTools.ts`).
- [x] Task 4: Reuse `applyMetadataToRow` across `BottomPanelDataGrid.tsx` and `DataGridWorkspace.tsx`, and add `Backfill Missing Metadata` to `BottomPanel.tsx` `···` menu (and central Data Grid `···` menu).
- [x] Task 5: Verify build and runtime unit checks (`npm run build` + verification script).

## Completed Phase: Structured JSON Enforcement & LaTeX Normalization (2026-12-15)

- [x] Task 1: Create `src/utils/latexNormalization.ts` (`normalizeScientificTextForLlm`) and wire it into `pdfLlmContextFormatter.ts` and `documentIngestionAdapter.ts` (preserving human `.md`).
- [x] Task 2: Add `responseMimeType` (`geminiService.ts`) and `responseFormat` + HTTP 400/422 retry fallback (`openAiCompatibleService.ts`).
- [x] Task 3: Standardize `{ "rows": [...] }` output in `structuredExtraction.ts`, skip `json_object` when inline thinking is enabled on local models, and add `repairMalformedJson()` fallback in `extractionSubAgent.ts`.
- [x] Task 4: Verify `npm run build` and automated unit checks (`latexNormalization`, `parseExtractionPayload`, HTTP 400 retry).

## Completed Phase: Provider Dialect & Capability Registry (2026-12-15)

- [x] Task 1: Add `ProviderDialect` (`types/agent.ts`, `types/chat.ts`) and create `src/services/providerCapabilities.ts` (`PROVIDER_CAPABILITIES`, `resolveProviderDialect`, `applyThinkingEffortToOpenAiPayload`, `resolveStructuredOutputPayload`, downgrade cache).
- [x] Task 2: Persist `providerDialect` in `modelConfigService.ts` and `UnifiedModelSettings.tsx`.
- [x] Task 3: Refactor `openAiCompatibleService.ts` and `extractionSubAgent.ts` to use capability registry + thinking-compatible `json_schema` for LM Studio + cached 400/empty-content downgrade.
- [x] Task 4: Verify `npm run build` and run unit tests (`providerCapabilities`, LM Studio `json_schema`, cached downgrade).

## Completed Phase: PMC Check & Article Re-fetch Telemetry and Bug Fixes

- [x] Task 1: Add `agentLogger` telemetry inside `resolvePaperMetadataWithCache` (`doiMetadataService.ts`) and `preferredFileBase` / `existingPaperId` / `mdPath` support in `downloadPaperToWorkspaceFolder` (`openAccessService.ts`).
- [x] Task 2: Add `agentLogger` + clickable StatusBar (`actionTarget: 'output'`) to `handleRefetchPmcStatus` (`EditorArea.tsx`).
- [x] Task 3: Fix `PaperReaderContainer.handleRefetch` path (`markdown/<fileBase>.md`), identifier resolution, closed-access overwrite guard, `agentLogger`, and clickable StatusBar feedback.
- [x] Task 4: Verify build (`npm run build`) and run targeted telemetry/path unit checks.

## Completed Phase: AST Markdown, Math & Sanitized HTML Architecture

- [x] Task 1: Install `react-markdown`, `remark-gfm`, `remark-math`, `rehype-raw`, `rehype-sanitize`, and `rehype-katex` (`package.json`).
- [x] Task 2: Add `src/utils/markdownAstConfig.ts` with extended academic sanitize schema (`colSpan`/`rowSpan`, `<details>`, `<small>`, `<figure>`, `<figcaption>`) and `rehypeMathInSanitizedHtml` for `$...$` / `$$...$$` inside HTML subtrees.
- [x] Task 3: Rewrite `src/utils/markdownRenderer.tsx` on top of `react-markdown` with semantic `h1`–`h4` ToC anchors, `CodeBlockView`, responsive tables, and collapsed-by-default `<details>`.
- [x] Task 4: Fix `normalizeMinerUMarkdown` in `src/services/mineruImportService.ts` to preserve `<small>` / `<br />` footnotes without wrapping math in `*...*`.
- [x] Task 5: Verify strict TypeScript (`npx tsc --noEmit`), production Vite build (`npm run build`), and AST rendering behavior across edge cases.
