# LitSift2 Implementation Checklist

## Current Phase: Universal Tabular Parser & Multi-CSV Agent Target Grounding

- [x] Task 1: Install `papaparse` & `@types/papaparse` and implement `parseTabularText` & `exportGridToDelimitedText` in `src/utils/csvGridParser.ts` (auto-sniff delimiter, strip BOM, clean headers, pad ragged rows).
- [x] Task 2: Extend `WorkspaceManifest` in `src/services/fileSystemService.ts` with `activeExtractionTarget` and disk file save helpers.
- [x] Task 3: Ground agent tools (`extract_structured_rows`, `grid_get_schema`) to respect `activeExtractionTarget` and prompt user if ambiguous; auto-persist extracted rows to disk.
- [x] Task 4: Integrate into Data Grid sidebar (`DataGridSideBarPanel.tsx`) and header (`DataGridWorkspace.tsx`) with compact icon-only target indicator and 1-click target switcher.
- [x] Task 5: Verify build (`npm run build`) and test parsing across CSV, TSV, semicolon, and BOM formats.

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
