# LitSift2 Implementation Checklist

## Current Task: PyMuPDF4LLM Adaptation & Legacy PDF.js Cleanup

- [x] Create `scripts/helper/cleaner.py` with general-purpose text cleaning, soft dehyphenation, flexible heading matching, and references exclusion.
- [x] Create `scripts/helper/server.py` with `/health` and `/parse` endpoints and support for Vite origins.
- [x] Create `scripts/helper/test_server.py` to test endpoints and cleaning logic.
- [x] Create `scripts/start_helper.bat` and `scripts/register_protocol.bat` / `unregister_protocol.bat` for Pattern 2 (`litsift://`).
- [x] Create `src/services/pdfHelperClient.ts` to manage helper connectivity, 1-click launch, and parsing.
- [x] Update `src/services/pdfLlmContextFormatter.ts` to format PyMuPDF page chunks directly into canonical `.llm.txt`.
- [x] Update `src/services/localPdfLlmContextService.ts` to use `pdfHelperClient.parsePdf()`.
- [x] Remove legacy extraction heuristics from `src/utils/pdfMarkdownExtractor.ts` (retain DOI scanner).
- [x] Delete legacy evaluation files (`PdfLlmContextComparisonView.tsx`, `pdfLlmEvaluationService.ts`, `pdfLlmEvaluationAdapter.ts`).
- [x] Update `src/components/reader/MarkdownAcquisitionModal.tsx` and `PaperReaderContainer.tsx` to use the helper and remove evaluation views.
- [x] Add prominent `[ 🚀 Launch Parser (1-Click) ]` actions with auto-polling to `MarkdownReaderView.tsx`, `PaperReaderContainer.tsx`, and `EditorArea.tsx`.
- [x] Update `SPEC.md` architectural invariants to reflect PyMuPDF4LLM as the primary extraction engine.
- [x] Verify test suite, TypeScript build (`npm run build`), and protocol launcher.

## Next Task: Per-Cell Evidence Quotes

- [ ] Update structured extraction output to request an `_evidence` map keyed by grid column name, with one quote per populated cell.
- [ ] Keep extraction validation lightweight to observe model behavior; require only the expected evidence object shape, without strict document quote matching.
- [ ] Store each cell's quote in its own provenance anchor and remove row-level quote provenance/fallbacks from grid extraction, insertion, and readers.
- [ ] Preserve, clear, or discard cell evidence consistently when grid rows/cells are split, merged, or edited.
- [ ] Verify type checking and production build; inspect extraction output and per-cell navigation behavior.
- [ ] Update the evidence pill: collapsed one-line truncated preview by default; click expands horizontally then vertically to show the full quote; provide a subtle minimize control.
- [ ] Dismiss the pill on outside click. On hover, reveal a copy-quote control; verify copy feedback and keyboard/accessibility behavior.



