"""General-purpose text and Markdown cleaner for PyMuPDF4LLM extraction."""

from __future__ import annotations

import re
from typing import Any

# Match markdown headings (# Title) or standalone bold headings (**Title**)
HEADING_RE = re.compile(r"^(?:\s{0,3}#{1,6}\s+|\*{2})([A-Za-z0-9\s.,&/\-—:]{2,80}?)(?:\*{2})?\s*$")
SECTION_NUMBER_PREFIX = re.compile(r"^\s*(?:(?:\d+(?:\.\d+)*|[IVXLCDM]+)[.)]\s+|\d+\s+)")

FRONT_MATTER_LINE = re.compile(
    r"(?i)^\s*(?:received\s*:|revised\s*:|accepted\s*:|published online\s*:|"
    r"available online\s*:|communicated by\b|©|copyright\b|all rights reserved\b|publisher['’]s note\b)"
)
AFFILIATION_LINE = re.compile(
    r"^\s*[-*>]?\s*\d*\s*(?:department|faculty|school|institute|laboratory|university|centre|center)\b",
    re.IGNORECASE,
)
EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")

REFERENCES_HEADINGS = {
    "references",
    "bibliography",
    "literature cited",
    "literature references",
    "works cited",
}
ACKNOWLEDGEMENT_HEADINGS = {
    "acknowledgement",
    "acknowledgements",
    "acknowledgment",
    "acknowledgments",
    "funding",
    "author contributions",
    "data availability",
    "declarations",
    "conflict of interest",
    "competing interests",
    "ethical approval",
}
RECOVERY_HEADINGS = {
    "appendix",
    "appendices",
    "supplementary material",
    "supplementary information",
    "extended data",
}


def normalize_heading(line: str) -> str | None:
    match = HEADING_RE.match(line)
    if not match:
        return None
    raw = match.group(1).strip()
    un_numbered = SECTION_NUMBER_PREFIX.sub("", raw).strip()
    return re.sub(r"\s+", " ", un_numbered).casefold()


def clean_text_basic(text: str) -> str:
    # 1. Remove non-printing and zero-width characters
    cleaned = text.replace("\u00ad", "").replace("\u200b", "").replace("\ufeff", "")

    # 2. Rejoin soft-hyphenated words broken across line breaks
    # e.g., "bacterio-\nphage" -> "bacteriophage", "antimi-\ncrobial" -> "antimicrobial"
    cleaned = re.sub(r"(?<=[A-Za-z]{2})[-‐]\s*\n\s*(?=[a-z]{2})", "", cleaned)

    # 3. Clean trailing spaces and excessive blank lines
    cleaned = re.sub(r"[\t ]+\n", "\n", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def extract_title_candidate(page_one_text: str) -> str:
    # Look for top-most markdown level 1/2 heading or top bold line
    for line in page_one_text.splitlines()[:20]:
        line_clean = line.strip()
        if line_clean.startswith("#"):
            candidate = re.sub(r"^#+\s*", "", line_clean).replace("**", "").strip()
            if len(candidate) > 10:
                return candidate
        if line_clean.startswith("**") and line_clean.endswith("**"):
            candidate = line_clean.replace("**", "").strip()
            if len(candidate) > 10:
                return candidate
    return ""


def clean_page_chunks(raw_chunks: list[dict[str, Any]]) -> dict[str, Any]:
    """Applies general-purpose cleanup to a sequence of PyMuPDF page chunks."""
    cleaned_pages: list[dict[str, Any]] = []
    detected_title = ""

    references_started = False
    inside_acknowledgements = False

    for item in raw_chunks:
        page_number = int(item.get("pageNumber", 1))
        raw_text = clean_text_basic(str(item.get("markdown", "")))

        if page_number == 1 and not detected_title:
            detected_title = extract_title_candidate(raw_text)

        kept_lines: list[str] = []

        if references_started:
            # Check if this page introduces an Appendix / Supplementary section that recovers content
            recovered = False
            for line in raw_text.splitlines():
                h = normalize_heading(line)
                if h and any(rec in h for rec in RECOVERY_HEADINGS):
                    references_started = False
                    recovered = True
                    break
            if not recovered:
                cleaned_pages.append({
                    "pageNumber": page_number,
                    "markdown": "<!-- omitted section: references and subsequent back matter -->",
                })
                continue

        for line in raw_text.splitlines():
            line_str = line.rstrip()
            h = normalize_heading(line_str)

            if h:
                # Check for start of references
                if any(ref == h or h.startswith(ref) for ref in REFERENCES_HEADINGS):
                    references_started = True
                    kept_lines.append("<!-- omitted section: references -->")
                    break

                # Check if recovering from references
                if any(rec in h for rec in RECOVERY_HEADINGS):
                    references_started = False
                    inside_acknowledgements = False

                # Check for acknowledgements/declarations
                if any(ack == h or h.startswith(ack) for ack in ACKNOWLEDGEMENT_HEADINGS):
                    inside_acknowledgements = True
                    kept_lines.append(f"<!-- omitted section: {h} -->")
                    continue
                else:
                    if inside_acknowledgements:
                        # Encountered a non-acknowledgement heading, reset
                        inside_acknowledgements = False

            if inside_acknowledgements:
                continue

            # Front-matter filtering (principally on page 1)
            if page_number == 1:
                if FRONT_MATTER_LINE.match(line_str) or AFFILIATION_LINE.match(line_str):
                    continue
                # Strip email from author line rather than deleting author name
                if EMAIL_RE.search(line_str):
                    line_str = EMAIL_RE.sub("", line_str)
                    line_str = re.sub(r" +", " ", line_str).strip()
                    if not line_str:
                        continue

            kept_lines.append(line_str)

        page_content = "\n".join(kept_lines).strip()
        cleaned_pages.append({
            "pageNumber": page_number,
            "markdown": page_content,
        })

    # Assemble full document markdown with page provenance
    full_markdown_parts = []
    for p in cleaned_pages:
        full_markdown_parts.append(f"<!-- page: {p['pageNumber']} -->\n{p['markdown']}")

    full_markdown = "\n\n".join(full_markdown_parts).strip() + "\n"

    return {
        "title": detected_title,
        "cleanMarkdown": full_markdown,
        "pages": cleaned_pages,
    }
