# LitSift2 Implementation Checklist

## Current Phase: Dedicated PDF Sync Sidebar & MinerU Zip Ingestion

- [x] Task 1: Install `fflate` and extend `fileSystemService.ts` with binary asset I/O, manifest fields, and cascade cleanup for `.litsift/assets/` and `.mineru.json`.
- [x] Task 2: Implement `src/services/mineruImportService.ts` (zip unpacking, PMID/DOI/title matching, frontmatter/footnote/image-link normalization) and MinerU LLM context bridge in `localPdfLlmContextService.ts`.
- [x] Task 3: Add `![alt](src)` image rendering in `markdownRenderer.tsx` and live asset URL resolution + reload in `MarkdownReaderView.tsx` and `PaperReaderContainer.tsx`.
- [x] Task 4: Add `pdf-sync` Activity Bar icon (`ArrowLeftRight`) and minimal `PdfConversionSideBarPanel.tsx` in `PrimarySideBar.tsx` (keeping Explorer untouched).
- [x] Task 5: Verify build (`npm run build`).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
