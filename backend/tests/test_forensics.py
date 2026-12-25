"""
File parsing tests. These run the real Pillow / PyMuPDF / python-docx / OpenCV
code paths, so they catch breakage from dependency upgrades.
"""
import asyncio
import io
import shutil

import cv2
import numpy as np
import pytest
from PIL import Image, ImageDraw

from engines import forensics
from engines.forensics import run_forensics
from routers.qr import decode_qr

PHISH_URL = "http://paypa1-verify.example/login"


def _png_bytes(img: Image.Image) -> bytes:
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _qr_png(text: str) -> bytes:
    matrix = cv2.QRCodeEncoder.create().encode(text)
    big = cv2.resize(matrix, None, fx=8, fy=8, interpolation=cv2.INTER_NEAREST)
    big = cv2.copyMakeBorder(big, 32, 32, 32, 32, cv2.BORDER_CONSTANT, value=255)
    ok, png = cv2.imencode(".png", big)
    assert ok
    return png.tobytes()


def test_qr_decode_roundtrip():
    assert PHISH_URL in decode_qr(_qr_png(PHISH_URL))


def test_qr_decode_returns_empty_for_blank_image():
    blank = _png_bytes(Image.new("RGB", (200, 200), "white"))
    assert decode_qr(blank) == []


def test_qr_decode_survives_garbage_bytes():
    assert decode_qr(b"not an image at all") == []


def test_pdf_text_and_link_extraction():
    fitz = pytest.importorskip("fitz")
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), f"Payroll update required: {PHISH_URL}")
    pdf_bytes = doc.tobytes()

    result = asyncio.run(run_forensics(pdf_bytes, "payroll.pdf", "application/pdf"))
    assert result["ready_for_analysis"] is True
    assert "Payroll update required" in result["extracted_text"]
    assert any("paypa1-verify.example" in u for u in result["extracted_urls"])


def test_docx_text_extraction():
    docx = pytest.importorskip("docx")
    document = docx.Document()
    document.add_paragraph(f"Invoice overdue, pay now at {PHISH_URL}")
    buf = io.BytesIO()
    document.save(buf)

    result = asyncio.run(run_forensics(
        buf.getvalue(), "invoice.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ))
    assert result["ready_for_analysis"] is True
    assert "Invoice overdue" in result["extracted_text"]


def test_unsupported_extension_is_refused():
    result = asyncio.run(run_forensics(b"data", "script.sh", ""))
    assert result["ready_for_analysis"] is False


@pytest.mark.skipif(shutil.which("tesseract") is None, reason="Tesseract OCR binary not installed")
def test_image_ocr_extracts_text():
    img = Image.new("RGB", (900, 160), "white")
    ImageDraw.Draw(img).text((20, 50), "URGENT ACCOUNT SUSPENDED", fill="black", font_size=48)
    result = asyncio.run(run_forensics(_png_bytes(img), "shot.png", "image/png"))
    assert "URGENT" in result.get("extracted_text", "").upper()


def test_corrupt_image_does_not_crash():
    result = asyncio.run(run_forensics(b"\x89PNG\r\n\x1a\nbroken", "broken.png", "image/png"))
    assert isinstance(result, dict)


def test_words_around_a_qr_code_are_read_too():
    qr = {"qr_data": PHISH_URL, "extracted_text": PHISH_URL, "extracted_urls": [PHISH_URL]}
    got = forensics.with_words(qr, "Your parcel is held. Scan to pay or open http://pay.example.top/x")
    assert got["extracted_text"].startswith(PHISH_URL) and "parcel is held" in got["extracted_text"]
    assert got["extracted_urls"][0] == PHISH_URL and any("pay.example.top" in u for u in got["extracted_urls"])
    assert forensics.with_words(qr, "Il| .: a1 ~") is qr  # what text recognition makes of the squares
