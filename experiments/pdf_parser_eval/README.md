# Standalone PDF parser experiment

This sandbox compares independent PDF.js, PyMuPDF4LLM, and GROBID extraction paths. It does not import LitSift app code or call an LLM. Its PDF.js result is research output and may differ from LitSift's production context.

## Run

1. Put a research PDF at `experiments/pdf_parser_eval/sample.pdf`, or provide a path to a PDF elsewhere in `experiments/`. Full documents are supported.
2. From the repository root, run (pass a relative or absolute path when needed):

   ```powershell
   .\experiments\pdf_parser_eval\run.ps1
   ```

   For example: `.\experiments\pdf_parser_eval\run.ps1 -InputPdf .\experiments\sample_3page.pdf`.

The script prepares isolated Python and Node dependencies, then writes:

- `{inputName}.pdfjs.llm.txt`
- `{inputName}.pymupdf4llm.llm.txt`
- `{inputName}.pymupdf4llm.context.llm.txt` (conservatively cleaned PyMuPDF4LLM candidate)
- `{inputName}.grobid.llm.txt` (semantic TEI-parsed candidate with tables & metadata)

All outputs retain page markers. The PDF and generated `.llm.txt` files are ignored by Git. Parser extraction and cleanup code live in this folder so the strategies can be adjusted independently. Do not put sensitive PDFs here unless you are comfortable with locally installed parser packages processing them.

## Iteration points

- `pdfjs_extract.mjs`: PDF.js page text extraction and PDF.js-specific cleanup.
- `pymupdf_extract.py`: PyMuPDF4LLM page chunk extraction and PyMuPDF-specific cleanup.
- `clean_context.py`: front-matter and back-matter cleanup for the candidate LLM context.
- `grobid_extract.py`: GROBID fulltext TEI-XML extraction and Markdown table reconstruction.
- `run.ps1`: dependency setup and orchestration.

Keep both parser inputs identical and compare reading order, columns, headings, tables, equations, citations, hyphenation, repeated furniture, and page provenance. Port a strategy into the application only after deciding it works.
