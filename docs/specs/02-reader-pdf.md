# Domain Spec: Academic Paper Reader & PDF Viewer

## 1. Overview
LitSift2 features a distraction-free, multi-representation document viewer supporting both clean typographic Markdown and continuous academic PDFs.

## 2. Key Components
- `src/components/reader/MarkdownReaderView.tsx` & `src/utils/markdownRenderer.tsx`: AST-driven Markdown canvas (`react-markdown`, `remark-gfm`, `remark-math`, `rehype-raw`, `rehype-sanitize`, `rehype-katex`, configured in `src/utils/markdownAstConfig.ts`) supporting composable emphasis/math (`*$1$*`), KaTeX inside sanitized HTML (`<table>` with `colSpan`/`rowSpan`, `<small>` footnotes, `<figcaption>`), collapsed-by-default `<details>` image/VLM disclosures, semantic `h1`–`h4` headings with `tocParser.ts`-deduplicated `data-section-slug` anchors, responsive typography (`rem`-based), and reading column width toggles.
- `src/components/reader/PdfReaderView.tsx`: Continuous vertical multi-page PDF viewer powered by `pdfjs-dist`.
- `src/components/reader/PdfAcquisitionModal.tsx`: Minimal user-invoked modal to auto-download Open Access PDFs (PMC, Europe PMC) or manually attach local PDF files.

## 3. Reader Invariants
- **Continuous Multi-Page Scroll**: PDFs render as a continuous vertical scroll using `IntersectionObserver` virtualization so only visible and neighboring pages render high-res canvases.
- **Selectable Text Layer**: Crisp HTML text layer overlay precisely aligned over canvas pages for highlighting and text copying.
- **Dynamic Fit Toggle**: Single floating control pill switches between "Fit to Width" and "Fit to Page" without jumping.
- **Format-Aware Tab Deduplication**: Clicking `{fileBase}.md` or `{fileBase}.pdf` in the explorer switches the format of an already-open tab instead of opening duplicate tabs.
- **Inline Table of Contents**: Left Explorer file items expand an inline collapsible TOC (`H2`/`H3`), synchronizing active viewport position with smooth scrolling.
- **Unified Provenance Navigation & Two-Tier Highlighting (PDF & Markdown)**: Jumping to provenance evidence activates/switches to the target tab (retaining pending navigation while loading), scrolls smoothly to center the matched quote line, directionally expands fallback matches to sentence boundaries (`exact` stays verbatim, `prefix` expands forward only, `suffix` expands backward only, guarded against decimals, academic abbreviations, and runaway expansion), and renders an identical non-destructive geometry overlay in both PDF and Markdown views: a subtle `#4ec9b0` underline beneath the matched line(s) (persisting until the next jump or `Escape`), plus a `3s` double-flash glowing highlight around exact `cellValue` matches inside that span (or document/page-wide when `quote` is omitted) that fades out smoothly. When exact full-quote matching fails, fall back to binary-searched longest word-boundary prefix and suffix matching ($\ge 24$ chars and $\ge 4$ words).

## 4. Abstract-Only Online Results
- Treat an online result as full text only when parsed JATS contains body sections. If only an abstract is available, save and display it with metadata identifying it as abstract-only.
- Show a compact **Try PDF extraction** action for abstract-only Markdown. Extraction starts only after user activation and keeps the abstract available while running.
- On success, preserve the online abstract and append locally extracted PDF text. Remove a clearly labeled extracted Abstract section; when no such section can be identified, remove only extracted paragraphs that closely match the online abstract.
- Save the merged Markdown and mark it as locally extracted. If extraction fails, keep the abstract and allow retry. Full-text JATS imports do not show the action.

## 5. On-Demand LLM Context for Local PDF Text
- Keep `markdown/{fileBase}.md` as the reader copy. Generate `.litsift/llm/{paperId}.llm.txt` only when the user opens the LLM view or an agent requests full context.
- Use the existing PDF.js extraction path and a conservative cleanup pass. Preserve section hierarchy, paragraph text, page numbers, inline citations, formulas, units, and existing table/caption content. Do not summarize or paraphrase.
- Remove high-confidence layout noise, including standalone page numbers and repeated lines in page header/footer regions. Exclude References and Acknowledgements from the default LLM context while retaining them in reader Markdown.
- Store semantic XML compatible with the existing LLM context representation. Mark source fingerprint so a changed Markdown or PDF causes regeneration.
- If the local PDF or Markdown cannot be read, surface a retryable reader error or an actionable agent-tool error and do not save partial output.

## 6. Temporary PDF Parser Evaluation
- A development-only **Compare PDF parsers** view may compare the current PDF.js context with a PyMuPDF4LLM candidate for the same local PDF.
- Enable the comparison only when both Vite development mode and the explicit `VITE_ENABLE_PDF_EVAL=true` flag are active.
- Run PyMuPDF4LLM through a small local Python helper bound to loopback and restricted to the LitSift development origin. Process PDF bytes in memory; do not upload to a hosted service or persist candidate output by default.
- Format both parser results through the same LitSift metadata, abstract, semantic XML envelope, and References/Acknowledgements filtering. Preserve per-page provenance and display the contexts side by side with a text diff and size/page counts.
- Provide a temporary **Save both outputs** button that downloads separate PDF.js and PyMuPDF4LLM `.llm.txt` files to the browser's configured download destination. This explicit export must not write into the workspace, update the manifest/canonical `.llm.txt`, call an LLM, or enter reader-agent/grid-extraction production paths. Existing PDF.js context generation remains the default.
- Keep the helper, feature flag, adapter, and comparison UI isolated for removal after evaluation. Review PyMuPDF licensing before any production distribution.
- Provide a standalone, isolated local experiment under `experiments/pdf_parser_eval/`: the user supplies a PDF of any length, and one command writes separate PDF.js and PyMuPDF4LLM outputs beside it. Preserve page markers throughout the full document. Ignore the input PDF and generated outputs in Git.
- Keep experiment scripts, dependencies, and candidate cleanup/formatting logic inside the experiment folder; do not import or modify app modules. This permits rapid independent iteration. It is parser research, so its PDF.js output may differ from the app's production context until a chosen strategy is deliberately ported.
- Feed identical PDF bytes to both parsers. Retain page provenance and use equivalent output conventions where practical, but keep each parser's extraction and cleanup path independently tweakable. Do not call LLMs, touch workspace files/manifests, or change production behavior.
- The next experimental pipeline treats PyMuPDF4LLM as the candidate LLM-context source and PDF.js as a comparison/diagnostic source. Do not concatenate parser outputs. A conservative postprocessor may remove publication furniture and References/Acknowledgements while retaining section hierarchy, inline citations, captions, tables, and page markers. Validate the cleanup first on the three-page sample; use the full-paper output separately to verify References removal because the short sample ends before that section.
