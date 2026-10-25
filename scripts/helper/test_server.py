"""Tests for LitSift helper server and general-purpose cleaner."""

from __future__ import annotations

from pathlib import Path
import unittest

from cleaner import clean_page_chunks, clean_text_basic, normalize_heading
from server import convert_pdf, is_allowed_origin

SAMPLE_PDF = Path(__file__).resolve().parents[2] / "experiments" / "sample_3page.pdf"


class CleanerTests(unittest.TestCase):
    def test_clean_text_basic(self) -> None:
        raw = "bacterio-\nphage was tested with antimi-\ncrobial\u00ad efficacy\u200b.   \n\n\n\nDone."
        cleaned = clean_text_basic(raw)
        self.assertIn("bacteriophage", cleaned)
        self.assertIn("antimicrobial", cleaned)
        self.assertNotIn("\u00ad", cleaned)
        self.assertNotIn("\u200b", cleaned)
        self.assertNotIn("\n\n\n", cleaned)

    def test_normalize_heading(self) -> None:
        self.assertEqual(normalize_heading("# 1. Introduction"), "introduction")
        self.assertEqual(normalize_heading("## Materials and Methods"), "materials and methods")
        self.assertEqual(normalize_heading("**Acknowledgements**"), "acknowledgements")
        self.assertEqual(normalize_heading("### 12. References"), "references")
        self.assertEqual(normalize_heading("Regular paragraph line."), None)

    def test_clean_page_chunks_title_and_metadata(self) -> None:
        raw = [
            {
                "pageNumber": 1,
                "markdown": (
                    "# **Study on Phage Therapy**\n\n"
                    "John Doe jdoe@example.com · Jane Smith\n\n"
                    "1 Department of Microbiology, City University\n\n"
                    "Received: 10 Jan 2026 / Accepted: 20 Feb 2026\n\n"
                    "### Abstract\n\n"
                    "This is the abstract text.\n\n"
                    "## Introduction\n\n"
                    "Intro text."
                ),
            },
            {
                "pageNumber": 2,
                "markdown": (
                    "## Methods\n\n"
                    "Method body.\n\n"
                    "**Acknowledgements**\n\n"
                    "We thank our lab.\n\n"
                    "## Results\n\n"
                    "Result text."
                ),
            },
            {
                "pageNumber": 3,
                "markdown": (
                    "## References\n\n"
                    "1. First ref 2020.\n"
                    "2. Second ref 2021."
                ),
            },
        ]

        result = clean_page_chunks(raw)
        self.assertEqual(result["title"], "Study on Phage Therapy")

        page1 = result["pages"][0]["markdown"]
        self.assertIn("John Doe · Jane Smith", page1)
        self.assertNotIn("jdoe@example.com", page1)
        self.assertNotIn("Department of Microbiology", page1)
        self.assertNotIn("Received:", page1)
        self.assertIn("This is the abstract text.", page1)

        page2 = result["pages"][1]["markdown"]
        self.assertIn("Method body.", page2)
        self.assertNotIn("We thank our lab", page2)
        self.assertIn("Result text.", page2)

        page3 = result["pages"][2]["markdown"]
        self.assertIn("<!-- omitted section: references -->", page3)
        self.assertNotIn("First ref 2020", page3)


class ServerConversionTests(unittest.TestCase):
    def test_allowed_origin(self) -> None:
        self.assertTrue(is_allowed_origin("http://localhost:3000"))
        self.assertTrue(is_allowed_origin("http://127.0.0.1:3000"))
        self.assertTrue(is_allowed_origin("http://localhost:5173"))
        self.assertTrue(is_allowed_origin("http://127.0.0.1:5173"))
        self.assertFalse(is_allowed_origin("http://malicious.com"))

    def test_convert_invalid_pdf(self) -> None:
        with self.assertRaises(ValueError):
            convert_pdf(b"not a valid pdf")

    @unittest.skipUnless(SAMPLE_PDF.is_file(), "sample_3page.pdf not found")
    def test_convert_sample_pdf(self) -> None:
        pdf_bytes = SAMPLE_PDF.read_bytes()
        result = convert_pdf(pdf_bytes)
        self.assertEqual(result["pageCount"], 3)
        self.assertTrue(len(result["markdown"]) > 500)
        self.assertEqual(len(result["pages"]), 3)
        # Check page provenance
        self.assertIn("<!-- page: 1 -->", result["markdown"])
        self.assertIn("<!-- page: 2 -->", result["markdown"])
        self.assertIn("<!-- page: 3 -->", result["markdown"])


if __name__ == "__main__":
    unittest.main()
