# Domain Spec: Academic Paper Reader & PDF Viewer

## 1. Overview
LitSift2 features a distraction-free, multi-representation document viewer supporting both clean typographic Markdown and continuous academic PDFs.

## 2. Key Components
- `src/components/reader/MarkdownReaderView.tsx`: Markdown canvas with KaTeX math rendering, responsive typography (`rem`-based), and reading column width toggles.
- `src/components/reader/PdfReaderView.tsx`: Continuous vertical multi-page PDF viewer powered by `pdfjs-dist`.
- `src/components/reader/PdfAcquisitionModal.tsx`: Minimal user-invoked modal to auto-download Open Access PDFs (PMC, Europe PMC) or manually attach local PDF files.

## 3. Reader Invariants
- **Continuous Multi-Page Scroll**: PDFs render as a continuous vertical scroll using `IntersectionObserver` virtualization so only visible and neighboring pages render high-res canvases.
- **Selectable Text Layer**: Crisp HTML text layer overlay precisely aligned over canvas pages for highlighting and text copying.
- **Dynamic Fit Toggle**: Single floating control pill switches between "Fit to Width" and "Fit to Page" without jumping.
- **Format-Aware Tab Deduplication**: Clicking `{fileBase}.md` or `{fileBase}.pdf` in the explorer switches the format of an already-open tab instead of opening duplicate tabs.
- **Inline Table of Contents**: Left Explorer file items expand an inline collapsible TOC (`H2`/`H3`), synchronizing active viewport position with smooth scrolling.
