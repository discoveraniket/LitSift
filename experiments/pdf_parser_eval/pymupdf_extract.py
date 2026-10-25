"""Independent PyMuPDF4LLM extraction path for local parser evaluation."""

from __future__ import annotations

from pathlib import Path
import re
import sys

import pymupdf
import pymupdf4llm


HERE = Path(__file__).resolve().parent
INPUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE / "sample.pdf"
OUTPUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else HERE / "sample.pymupdf4llm.llm.txt"


def clean_page_markdown(value: str) -> str:
    text = value.replace("\u00ad", "").replace("\u200b", "").replace("\ufeff", "")
    text = re.sub(r"(?<=[A-Za-z])\s*([-‐])\s*\n\s*(?=[a-z])", r"\1", text)
    text = re.sub(r"[\t ]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def main() -> int:
    if not INPUT.is_file():
        print(f"Missing input PDF: {INPUT}", file=sys.stderr)
        return 2
    try:
        with pymupdf.open(INPUT) as document:
            chunks = pymupdf4llm.to_markdown(
                document,
                page_chunks=True,
                header=False,
                footer=False,
            )
            pages = [
                f"<!-- page: {number} -->\n{clean_page_markdown(str(chunk.get('text', '')))}"
                for number, chunk in enumerate(chunks, start=1)
            ]
            result = f"<!-- parser: pymupdf4llm; pages: {len(document)} -->\n\n" + "\n\n".join(pages)
            OUTPUT.write_text(result, encoding="utf-8")
            print(f"PyMuPDF4LLM: {len(document)} pages -> {OUTPUT.name}")
        return 0
    except Exception as error:  # Report parser errors without dumping document contents.
        print(f"PyMuPDF4LLM extraction failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
