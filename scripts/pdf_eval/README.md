# Temporary PDF parser evaluation

This helper is only for local parser comparison. It binds to `127.0.0.1:8765`, accepts requests only from the LitSift development origins on port 3000, and processes PDF bytes in memory.

1. Start the Vite app with `VITE_ENABLE_PDF_EVAL=true` in `.env.local`.
2. Run `scripts/pdf_eval/run.ps1` in a separate PowerShell window. The first run creates an ignored local virtual environment and installs the pinned PyMuPDF packages.
3. Open a paper with a local PDF, switch to its LLM view, then choose **Compare PDF parsers**.
4. Stop the helper with Ctrl+C. Remove `.env.local` and `scripts/pdf_eval/.venv` when evaluation is complete.

The comparison action does not call an LLM, update `litsift.json`, or write either context to disk. The existing LLM view uses an in-memory PDF.js result while evaluation mode is enabled for local-PDF papers.

PyMuPDF packages are dual-licensed under AGPL-3.0 or a commercial license. This temporary local evaluation setup is not approval to distribute them as part of LitSift.
