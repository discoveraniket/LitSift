"""Conservative, experiment-only cleanup for PyMuPDF4LLM page Markdown."""

from __future__ import annotations

from pathlib import Path
import re
import sys


PAGE_MARKER = re.compile(r"(?m)^<!-- page: (\d+) -->\s*$")
HEADING = re.compile(r"^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$")
FRONT_MATTER_LINE = re.compile(
    r"(?i)^\s*(?:received\s*:|revised\s*:|accepted\s*:|published online\s*:|"
    r"available online\s*:|communicated by\b|©|copyright\b|publisher['’]s note\b)"
)
AFFILIATION = re.compile(r"^\s*[-*>]?\s*\d+\s+Department of\b", re.IGNORECASE)
EMAIL = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")
REFERENCES_HEADINGS = {"references", "bibliography", "literature cited", "literature references"}
ACKNOWLEDGEMENT_HEADINGS = {"acknowledgement", "acknowledgements", "acknowledgment", "acknowledgments"}


def heading_text(line: str) -> str | None:
    match = HEADING.match(line)
    if not match:
        return None
    value = re.sub(r"[*_`]", "", match.group(1)).strip()
    return re.sub(r"\s+", " ", value).casefold()


def split_pages(text: str) -> list[tuple[int, str]]:
    matches = list(PAGE_MARKER.finditer(text))
    if not matches:
        raise ValueError("Input has no page markers; refusing to lose page provenance.")
    pages: list[tuple[int, str]] = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        pages.append((int(match.group(1)), text[match.end():end].strip()))
    return pages


def clean_front_matter_and_sections(pages: list[tuple[int, str]]) -> tuple[str, dict[str, int]]:
    kept_pages: list[str] = []
    stats = {"removed_metadata_lines": 0, "removed_affiliations": 0, "references_pages": 0, "acknowledgement_sections": 0}
    inside_acknowledgements = False
    references_started = False

    for page_number, page_text in pages:
        kept_lines: list[str] = []
        if references_started:
            stats["references_pages"] += 1
            kept_pages.append(f"<!-- page: {page_number} -->\n<!-- omitted section: references and subsequent back matter -->")
            continue

        for line in page_text.splitlines():
            heading = heading_text(line)
            if heading in REFERENCES_HEADINGS:
                references_started = True
                stats["references_pages"] += 1
                kept_lines.append("<!-- omitted section: references and subsequent back matter -->")
                break
            if heading and inside_acknowledgements:
                inside_acknowledgements = False
            if heading in ACKNOWLEDGEMENT_HEADINGS:
                inside_acknowledgements = True
                stats["acknowledgement_sections"] += 1
                continue
            if inside_acknowledgements:
                continue
            if FRONT_MATTER_LINE.match(line) or EMAIL.search(line):
                stats["removed_metadata_lines"] += 1
                continue
            if AFFILIATION.match(line):
                stats["removed_affiliations"] += 1
                continue
            kept_lines.append(line.rstrip())

        cleaned = re.sub(r"\n{3,}", "\n\n", "\n".join(kept_lines)).strip()
        kept_pages.append(f"<!-- page: {page_number} -->\n{cleaned}" if cleaned else f"<!-- page: {page_number} -->")

    return "\n\n".join(kept_pages).strip() + "\n", stats


def word_count(text: str) -> int:
    return len(re.findall(r"[\w]+(?:['’][\w]+)?", text, flags=re.UNICODE))


def main() -> int:
    if len(sys.argv) != 3:
        print("Usage: clean_context.py INPUT.llm.txt OUTPUT.llm.txt", file=sys.stderr)
        return 2
    source = Path(sys.argv[1]).resolve()
    destination = Path(sys.argv[2]).resolve()
    try:
        raw = source.read_text(encoding="utf-8")
        cleaned, stats = clean_front_matter_and_sections(split_pages(raw))
        destination.write_text(cleaned, encoding="utf-8")
    except (OSError, UnicodeError, ValueError) as error:
        print(f"Context cleanup failed: {error}", file=sys.stderr)
        return 1

    print(
        f"Cleaned context: {destination.name}; pages={len(PAGE_MARKER.findall(cleaned))}; "
        f"words={word_count(cleaned)}; bytes={len(cleaned.encode('utf-8'))}; "
        f"metadata_lines_removed={stats['removed_metadata_lines']}; "
        f"affiliation_lines_removed={stats['removed_affiliations']}; "
        f"reference_pages={stats['references_pages']}; "
        f"acknowledgement_sections={stats['acknowledgement_sections']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
