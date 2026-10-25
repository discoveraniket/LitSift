"""Production loopback PyMuPDF4LLM helper for LitSift."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import sys
import threading
from typing import Any

# Ensure cleaner is importable when executed directly
HERE = Path(__file__).resolve().parent
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

# Ensure stdout/stderr are valid when running under pythonw.exe without a console
LOG_FILE = HERE / "helper.log"
if sys.stdout is None:
    try:
        sys.stdout = open(LOG_FILE, "a", encoding="utf-8", buffering=1)
    except Exception:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")

if sys.stderr is None:
    try:
        sys.stderr = open(LOG_FILE, "a", encoding="utf-8", buffering=1)
    except Exception:
        sys.stderr = open(os.devnull, "w", encoding="utf-8")

from cleaner import clean_page_chunks  # noqa: E402

HOST = "127.0.0.1"
PORT = 8765
MAX_PDF_BYTES = 100 * 1024 * 1024

ALLOWED_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}


class MissingParserDependency(Exception):
    pass


def is_allowed_origin(origin: str | None) -> bool:
    if not origin:
        return True  # Allow non-browser requests (e.g. curl or internal tests)
    return origin in ALLOWED_ORIGINS


def convert_pdf(pdf_bytes: bytes) -> dict[str, Any]:
    if not pdf_bytes.startswith(b"%PDF-"):
        raise ValueError("Request body is not a valid PDF file.")

    try:
        import pymupdf
        import pymupdf4llm
    except ImportError as error:
        raise MissingParserDependency(
            "PyMuPDF or PyMuPDF4LLM is not installed. Run scripts/start_helper.bat to initialize environment."
        ) from error

    document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    try:
        chunks = pymupdf4llm.to_markdown(
            document,
            page_chunks=True,
            header=False,
            footer=False,
        )
        if not isinstance(chunks, list):
            raise ValueError("PyMuPDF4LLM did not return page chunks.")

        raw_pages = [
            {"pageNumber": page_number, "markdown": str(chunk.get("text", ""))}
            for page_number, chunk in enumerate(chunks, start=1)
        ]

        cleaned_result = clean_page_chunks(raw_pages)

        return {
            "pageCount": len(document),
            "title": cleaned_result.get("title", ""),
            "markdown": cleaned_result.get("cleanMarkdown", ""),
            "pages": cleaned_result.get("pages", []),
        }
    finally:
        document.close()


class HelperHandler(BaseHTTPRequestHandler):
    server_version = "LitSiftHelper/1.0"

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = b"" if status == 204 else json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        origin = self.headers.get("Origin")
        if is_allowed_origin(origin) and origin:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        origin = self.headers.get("Origin")
        if not is_allowed_origin(origin):
            self._send_json(403, {"error": "Request origin is not allowed."})
            return
        self._send_json(204, {})

    def do_GET(self) -> None:
        if self.path != "/health":
            self._send_json(404, {"error": "Endpoint not found."})
            return
        origin = self.headers.get("Origin")
        if not is_allowed_origin(origin):
            self._send_json(403, {"error": "Request origin is not allowed."})
            return
        self._send_json(200, {"status": "ready", "version": "1.0.0"})

    def do_POST(self) -> None:
        origin = self.headers.get("Origin")
        if not is_allowed_origin(origin):
            self._send_json(403, {"error": "Request origin is not allowed."})
            return

        if self.path == "/shutdown":
            self._send_json(200, {"status": "shutting_down"})
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return

        if self.path != "/parse":
            self._send_json(404, {"error": "Endpoint not found."})
            return

        content_type = self.headers.get_content_type()
        if content_type != "application/pdf":
            self._send_json(415, {"error": "Content-Type must be application/pdf."})
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0

        if content_length <= 0:
            self._send_json(400, {"error": "PDF request body is empty."})
            return
        if content_length > MAX_PDF_BYTES:
            self._send_json(413, {"error": "PDF exceeds 100 MB limit."})
            return

        try:
            pdf_bytes = self.rfile.read(content_length)
            result = convert_pdf(pdf_bytes)
            self._send_json(200, result)
        except MissingParserDependency as error:
            self._send_json(503, {"error": str(error)})
        except ValueError as error:
            self._send_json(400, {"error": str(error)})
        except Exception as error:
            self._send_json(422, {"error": f"Could not parse this PDF: {error}"})

    def log_message(self, _format: str, *_args: object) -> None:
        return


def main() -> None:
    try:
        server = ThreadingHTTPServer((HOST, PORT), HelperHandler)
    except OSError as err:
        if getattr(err, "winerror", None) == 10048 or err.errno in (98, 48):
            print(f"LitSift PDF helper is already running on http://{HOST}:{PORT}.")
            return
        raise

    print(f"LitSift PDF helper listening on http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
