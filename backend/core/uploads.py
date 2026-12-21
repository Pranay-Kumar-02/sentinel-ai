"""
Upload handling for anonymous files.

The client-supplied content type and file name cannot be trusted, so the
real type is detected from the file's first bytes ("magic numbers") and only
a short allow-list is accepted. Image decoding is restricted to the same
formats, so a file can't reach Pillow's rarely used decoders (TIFF, FPX,
EPS/Ghostscript, ...) by pretending to be a PNG.
"""
from __future__ import annotations

import io
import zipfile

from fastapi import HTTPException, UploadFile

MAX_UPLOAD_BYTES = 10 * 1024 * 1024

# Pillow format names allowed for untrusted images.
SAFE_IMAGE_FORMATS = ("PNG", "JPEG", "WEBP", "BMP")

IMAGE_TYPES = {"png", "jpeg", "webp", "bmp"}
EXTENSIONS = {"png": ".png", "jpeg": ".jpg", "webp": ".webp", "bmp": ".bmp", "pdf": ".pdf", "docx": ".docx"}


def sniff_type(data: bytes) -> str | None:
    """Detect the real file type from its leading bytes, or None if not allowed."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"BM") and len(data) > 26:
        return "bmp"
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"PK\x03\x04"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as zf:
                if "word/document.xml" in zf.namelist():
                    return "docx"
        except zipfile.BadZipFile:
            return None
    return None


async def read_upload(file: UploadFile, max_bytes: int = MAX_UPLOAD_BYTES) -> bytes:
    """Read at most max_bytes + 1, so an oversized upload is never fully loaded."""
    data = await file.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise HTTPException(413, f"File too large. Max {max_bytes // (1024 * 1024)}MB.")
    return data
