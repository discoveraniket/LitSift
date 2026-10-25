"""Independent GROBID extraction path for local/cloud parser evaluation."""

from __future__ import annotations

from pathlib import Path
import os
import re
import sys
import urllib.request
import urllib.error
import uuid
import xml.etree.ElementTree as ET

HERE = Path(__file__).resolve().parent
INPUT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else HERE / "sample_3page.pdf"
OUTPUT = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else HERE / "sample_3page.grobid.llm.txt"

TEI_NS = {"tei": "http://www.tei-c.org/ns/1.0"}

GROBID_SERVERS = [
    os.getenv("GROBID_URL"),
    "http://127.0.0.1:8070",
    "https://grobidorg-grobid-crf.hf.space",
    "https://grobidorg-grobid.hf.space",
]
GROBID_SERVERS = [s.rstrip("/") for s in GROBID_SERVERS if s]


def find_active_server() -> str:
    for base in GROBID_SERVERS:
        try:
            req = urllib.request.Request(f"{base}/api/isalive", headers={"User-Agent": "LitSiftEval/1.0"})
            with urllib.request.urlopen(req, timeout=5) as resp:
                if resp.status == 200:
                    return base
        except Exception:
            continue
    raise RuntimeError(
        "No active GROBID server found. Start a local server (http://localhost:8070) "
        "or ensure internet connectivity for public testing."
    )


def process_pdf_fulltext(pdf_path: Path, server_url: str) -> str:
    boundary = f"----WebKitFormBoundary{uuid.uuid4().hex}"
    headers = {
        "Content-Type": f"multipart/form-data; boundary={boundary}",
        "User-Agent": "LitSiftEval/1.0",
    }

    body = bytearray()

    def add_field(name: str, value: str) -> None:
        body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode("utf-8"))

    def add_file(name: str, filename: str, data: bytes) -> None:
        body.extend(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"{filename}\"\r\n"
            f"Content-Type: application/pdf\r\n\r\n".encode("utf-8")
        )
        body.extend(data)
        body.extend(b"\r\n")

    pdf_bytes = pdf_path.read_bytes()
    add_file("input", pdf_path.name, pdf_bytes)
    add_field("consolidateHeader", "1")
    add_field("consolidateCitations", "0")
    add_field("teiCoordinates", "head")
    add_field("teiCoordinates", "p")
    add_field("teiCoordinates", "figure")
    add_field("teiCoordinates", "table")
    body.extend(f"--{boundary}--\r\n".encode("utf-8"))

    req = urllib.request.Request(f"{server_url}/api/processFulltextDocument", data=bytes(body), headers=headers)
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read().decode("utf-8")


def get_coords_page(elem: ET.Element | None) -> int:
    if elem is None:
        return 1
    coords = elem.attrib.get("coords")
    if not coords:
        return 1
    first_chunk = coords.split(";")[0]
    parts = first_chunk.split(",")
    if parts and parts[0].isdigit():
        return int(parts[0])
    return 1


def clean_xml_text(elem: ET.Element | None) -> str:
    if elem is None:
        return ""
    text = "".join(elem.itertext())
    text = re.sub(r"[\t ]+", " ", text)
    return text.strip()


def tei_table_to_markdown(table_elem: ET.Element) -> str:
    rows: list[list[str]] = []
    for row_elem in table_elem.findall(".//tei:row", TEI_NS):
        row_cells = []
        for cell_elem in row_elem.findall("tei:cell", TEI_NS):
            text = clean_xml_text(cell_elem)
            cols = int(cell_elem.attrib.get("cols", "1"))
            row_cells.append(text)
            for _ in range(cols - 1):
                row_cells.append("")
        if any(row_cells):
            rows.append(row_cells)
    if not rows:
        return ""

    col_count = max(len(r) for r in rows)
    padded = [r + [""] * (col_count - len(r)) for r in rows]

    lines = []
    header = padded[0]
    lines.append("| " + " | ".join(header) + " |")
    lines.append("| " + " | ".join(["---"] * col_count) + " |")
    for row in padded[1:]:
        lines.append("| " + " | ".join(row) + " |")
    return "\n".join(lines)


def tei_to_structured_markdown(xml_content: str) -> str:
    root = ET.fromstring(xml_content)

    # Dictionary of page_number -> list of markdown strings
    pages_dict: dict[int, list[str]] = {}

    def append_to_page(page: int, text: str) -> None:
        if not text.strip():
            return
        pages_dict.setdefault(page, []).append(text.strip())

    # 1. Title (page 1)
    title_elem = root.find(".//tei:titleStmt/tei:title[@type='main']", TEI_NS)
    if title_elem is not None:
        title = clean_xml_text(title_elem)
        if title:
            append_to_page(1, f"# {title}")

    # 2. Authors (page 1)
    authors = []
    for author_elem in root.findall(".//tei:sourceDesc//tei:author", TEI_NS):
        forenames = [clean_xml_text(f) for f in author_elem.findall(".//tei:forename", TEI_NS)]
        surname = clean_xml_text(author_elem.find(".//tei:surname", TEI_NS))
        full = f"{' '.join(forenames)} {surname}".strip()
        if full:
            authors.append(full)
    if authors:
        append_to_page(1, f"**Authors:** {', '.join(authors)}")

    # 3. Abstract (page 1)
    abstract_elem = root.find(".//tei:profileDesc/tei:abstract", TEI_NS)
    if abstract_elem is not None:
        p_texts = [clean_xml_text(p) for p in abstract_elem.findall(".//tei:p", TEI_NS)]
        abstract_body = "\n\n".join(t for t in p_texts if t)
        if abstract_body:
            append_to_page(1, f"### Abstract\n\n{abstract_body}")

    # 4. Keywords (page 1 or 2)
    keywords = [clean_xml_text(term) for term in root.findall(".//tei:profileDesc//tei:keywords//tei:term", TEI_NS)]
    if keywords:
        append_to_page(1, f"**Keywords:** {', '.join(keywords)}")

    # 5. Body Divs (Sections, Paragraphs)
    body_elem = root.find(".//tei:text/tei:body", TEI_NS)
    if body_elem is not None:
        for div_elem in body_elem.findall("tei:div", TEI_NS):
            head_elem = div_elem.find("tei:head", TEI_NS)
            if head_elem is not None:
                h_page = get_coords_page(head_elem)
                head_text = clean_xml_text(head_elem)
                head_n = head_elem.attrib.get("n", "")
                prefix = f"{head_n} " if head_n and not head_text.startswith(head_n) else ""
                append_to_page(h_page, f"## {prefix}{head_text}")

            for child in div_elem:
                tag = child.tag.split("}")[-1]
                if tag == "head":
                    continue
                p_page = get_coords_page(child)
                if tag == "p":
                    p_text = clean_xml_text(child)
                    if p_text:
                        append_to_page(p_page, p_text)

        # 6. Tables & Figures (located under body)
        for fig_elem in body_elem.findall("tei:figure", TEI_NS):
            fig_page = get_coords_page(fig_elem)
            fig_type = fig_elem.attrib.get("type", "")
            fig_head = clean_xml_text(fig_elem.find("tei:head", TEI_NS))
            fig_desc = clean_xml_text(fig_elem.find("tei:figDesc", TEI_NS))
            caption_parts = [p for p in [fig_head, fig_desc] if p]
            caption = " — ".join(caption_parts)

            if fig_type == "table":
                table_elem = fig_elem.find("tei:table", TEI_NS)
                chunk = []
                if caption:
                    chunk.append(f"**{caption}**")
                if table_elem is not None:
                    table_md = tei_table_to_markdown(table_elem)
                    if table_md:
                        chunk.append(table_md)
                if chunk:
                    append_to_page(fig_page, "\n\n".join(chunk))
            else:
                if caption:
                    append_to_page(fig_page, f"*{caption}*")

    # 7. Back matter (omit references & acknowledgements, keep conclusions / declarations)
    back_elem = root.find(".//tei:text/tei:back", TEI_NS)
    if back_elem is not None:
        for div_elem in back_elem.findall("tei:div", TEI_NS):
            div_type = div_elem.attrib.get("type", "")
            head_text = clean_xml_text(div_elem.find("tei:head", TEI_NS)) or div_type.capitalize()
            b_page = get_coords_page(div_elem)

            if div_type in {"references", "acknowledgement"}:
                append_to_page(b_page, f"<!-- omitted section: {div_type} ({head_text}) -->")
            else:
                chunk = [f"### {head_text}"]
                for p in div_elem.findall("tei:p", TEI_NS):
                    chunk.append(clean_xml_text(p))
                append_to_page(b_page, "\n\n".join(chunk))

    # Construct sequential markdown pages
    max_page = max(pages_dict.keys()) if pages_dict else 1
    page_blocks = []
    for p_num in range(1, max_page + 1):
        items = pages_dict.get(p_num, [])
        content = "\n\n".join(items) if items else "<!-- empty page content -->"
        page_blocks.append(f"<!-- page: {p_num} -->\n{content}")

    full_output = "\n\n".join(page_blocks)
    return re.sub(r"\n{3,}", "\n\n", full_output).strip() + "\n"


def main() -> int:
    if not INPUT.is_file():
        print(f"Missing input PDF: {INPUT}", file=sys.stderr)
        return 2

    # Allow re-parsing if XML already exists, avoiding redundant network calls
    xml_output = OUTPUT.with_suffix(".tei.xml")
    if xml_output.is_file() and os.getenv("GROBID_REPARSE_XML") == "1":
        print(f"Using cached TEI XML: {xml_output.name}")
        tei_xml = xml_output.read_text(encoding="utf-8")
    else:
        try:
            server = find_active_server()
            print(f"Using GROBID server: {server}")
            print(f"Processing: {INPUT.name}...")
            tei_xml = process_pdf_fulltext(INPUT, server)
            xml_output.write_text(tei_xml, encoding="utf-8")
        except Exception as error:
            print(f"GROBID extraction failed: {error}", file=sys.stderr)
            return 1

    structured_text = tei_to_structured_markdown(tei_xml)
    result = f"<!-- parser: grobid -->\n\n{structured_text}"
    OUTPUT.write_text(result, encoding="utf-8")

    print(f"GROBID: -> {OUTPUT.name} (and {xml_output.name})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
