# LitSift2 Implementation Checklist

## Current Phase: Unified Provenance Highlighting UI (PDF & Markdown)

- [x] Task 1: Move `HighlightBox`, `mergeClientRectsIntoLines`, and `computeProvenanceHighlightBoxes` into `src/utils/quoteMatchUtils.ts`.
- [x] Task 2: Create `src/components/reader/ProvenanceHighlightOverlay.tsx` and move unified underline/flash CSS into `src/index.css` (removing `::highlight` rules and duplicate PDF CSS).
- [x] Task 3: Refactor `PdfPageItem.tsx` to use `computeProvenanceHighlightBoxes` and `<ProvenanceHighlightOverlay />`.
- [x] Task 4: Refactor `MarkdownReaderView.tsx` to use `<ProvenanceHighlightOverlay />`, `ResizeObserver`, `Escape` dismissal, and `peekPendingNavigation()`.
- [x] Task 5: Verify build (`npm run build`).

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
