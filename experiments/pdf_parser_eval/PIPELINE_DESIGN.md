# Lightweight LLM Context Pipeline Design

## Goal

Produce a compact, faithful, page-traceable text context from local research PDFs without adding a heavy model stack or changing LitSift's production pipeline during evaluation.

## Proposed flow

1. **Input and preflight** — Read one local PDF, record page count and a content fingerprint, and reject invalid or empty input. Keep the original bytes unchanged.
2. **Primary extraction** — Use PyMuPDF4LLM page chunks as the candidate source. Keep one chunk per source page and the parser's Markdown structure. The library handles layout and multi-column ordering; no custom column reconstruction is planned.
3. **Diagnostic comparison** — Run PDF.js on the same bytes during evaluation and retain its output as a separate diagnostic. Do not merge its text into PyMuPDF4LLM output. A blank or unusually short PyMu page may be flagged for review; PDF.js is not an automatic replacement because it can scramble columns and tables.
4. **Conservative normalization** — Normalize Unicode whitespace and repeated blank lines only. Preserve Greek letters, units, formulas, inline citations, meaningful hyphens, and Markdown headings. Do not apply generic dehyphenation or paraphrase. Record suspicious parser artifacts rather than guessing a correction.
5. **Front-matter cleanup** — Retain title, authors, abstract, and keywords. Remove journal running heads, page furniture, received/published dates, copyright statements, correspondence email, and affiliation blocks from the LLM context when confidently identifiable. Leave uncertain lines in place and flag them.
6. **Body cleanup** — Preserve ordered sections, paragraphs, table captions and cells, figure captions, and page markers. Keep tables in the parser's output form; flag malformed merged headers or cell boundaries for review instead of silently repairing values. Figures remain represented by captions and page provenance; image understanding is out of scope.
7. **Back-matter exclusion** — At a section-heading boundary, stop the default context before References/Bibliography/Literature Cited or Acknowledgements/Acknowledgments. Do not remove inline citations from body paragraphs. Keep the raw parser result unchanged for auditing.
8. **Output and report** — Write a separate cleaned candidate `.llm.txt` beside the raw parser outputs. Report page coverage, removed sections, normalized UTF-8 bytes, and Unicode word count. Byte/word counts are proxies only; use the actual target model tokenizer before claiming token savings.

## Quality gates

- Every parsed source page has an explicit page marker; missing/empty pages are reported.
- Output section order matches the PDF's reading order on reviewed pages.
- Title, abstract, keywords, body text, table values, captions, units, and inline citations survive cleanup.
- No References or Acknowledgements content remains after a confidently detected section boundary.
- Cleanup changes only the candidate output; it does not edit the PDF, manifest, reader Markdown, or application code.
- PDF.js remains a separately inspectable diagnostic. Never concatenate its output with the PyMuPDF4LLM candidate.

## Evaluation sequence

1. Run on `sample_3page.pdf` to check title/abstract/body order, page markers, and that cleanup does not over-trim a paper whose supplied excerpt has no References section.
2. Apply the same cleanup to the already generated full-paper PyMuPDF4LLM output to verify back-matter removal and estimate the reduction. The short excerpt alone cannot validate that behavior.
3. Review remaining parser defects against rendered pages, especially table structure, figure content, hyphenation, and mathematical notation.

## Verification results

The pipeline was run on `sample_3page.pdf` and the existing 20-page `sample_full.pdf` using PyMuPDF4LLM 1.28.2 and PDF.js 6.4.299. The three-page source has no References section, so its reduction reflects only publication-metadata cleanup. The full-paper output verified that the References section beginning on page 17 and its following back matter were excluded while the conclusion remained.

| Input | Raw PyMuPDF candidate | Clean context | Reduction |
| --- | ---: | ---: | ---: |
| Three-page sample | 11,545 normalized bytes / 1,589 words | 10,992 bytes / 1,513 words | 4.8% bytes / 4.8% words |
| Full article | 90,196 normalized bytes / 14,991 words | 66,968 bytes / 10,296 words | 25.8% bytes / 31.3% words |

All 3 and 20 source-page markers remain, respectively. The short sample retained title, abstract, keywords, section headings, body text, and citations. The full context retained body citations, tables, captions, declarations, and conclusion; known PyMuPDF table and hyphenation defects remain visible for follow-up. These word and byte counts are not tokenizer measurements.

## Adoption boundary

This is an experiment only. The production app continues to use its current PDF.js path until this candidate is reviewed and deliberately ported. The current experiment uses no LLM calls, heavy layout models, or parser-output merging.
