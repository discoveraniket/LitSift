# LitSift2 Implementation Checklist

## Current Phase: AST Markdown, Math & Sanitized HTML Architecture

- [x] Task 1: Install `react-markdown`, `remark-gfm`, `remark-math`, `rehype-raw`, `rehype-sanitize`, and `rehype-katex` (`package.json`).
- [x] Task 2: Add `src/utils/markdownAstConfig.ts` with extended academic sanitize schema (`colSpan`/`rowSpan`, `<details>`, `<small>`, `<figure>`, `<figcaption>`) and `rehypeMathInSanitizedHtml` for `$...$` / `$$...$$` inside HTML subtrees.
- [x] Task 3: Rewrite `src/utils/markdownRenderer.tsx` on top of `react-markdown` with semantic `h1`–`h4` ToC anchors, `CodeBlockView`, responsive tables, and collapsed-by-default `<details>`.
- [x] Task 4: Fix `normalizeMinerUMarkdown` in `src/services/mineruImportService.ts` to preserve `<small>` / `<br />` footnotes without wrapping math in `*...*`.
- [x] Task 5: Verify strict TypeScript (`npx tsc --noEmit`), production Vite build (`npm run build`), and AST rendering behavior across edge cases.

## Next Phase: Human-Agent Collaborative Artifacts & In-App File/Folder Management

- [ ] Task 1: Enable creating, editing, and collaboratively modifying documents and notes in workbench.
- [ ] Task 2: Add right-click context actions and editable canvas.
