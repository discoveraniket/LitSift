# LitSift2 Implementation Checklist

## Current Phase: PDF Provenance Line Underline & Keyword Flash Highlighting

- [x] Task 1: Extract shared DOM quote-matching utilities (`src/utils/quoteMatchUtils.ts`) supporting PDF `TextLayer` span boundaries and reuse in `MarkdownReaderView.tsx`.
- [x] Task 2: Add pending provenance navigation handoff in `src/services/provenanceService.ts` for newly opened or loading PDF tabs.
- [x] Task 3: Scope and orchestrate PDF provenance highlighting & centered line scrolling in `PaperReaderContainer.tsx` and `PdfReaderView.tsx`.
- [x] Task 4: Render non-destructive line underline and fading double-flash exact-keyword overlays in `PdfPageItem.tsx` and `textLayer.css`.
- [ ] Task 5: Verify TypeScript and production build (`npm run build`).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
