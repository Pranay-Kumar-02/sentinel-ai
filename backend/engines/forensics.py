import asyncio
import io
import os
import re
from datetime import UTC, datetime
from pathlib import Path

from core import fileparts
from core.errors import public_error
from core.uploads import SAFE_IMAGE_FORMATS
from core.urls import extract_urls
import pytesseract
from PIL import Image
import cv2
import numpy as np

import platform

# Set Tesseract path for Windows if installed; on Linux/Docker, pytesseract finds 'tesseract' in PATH
if platform.system() == "Windows":
    windows_tesseract = r'C:\Program Files\Tesseract-OCR\tesseract.exe'
    if os.path.exists(windows_tesseract):
        pytesseract.pytesseract.tesseract_cmd = windows_tesseract

# Text in photos stays readable at this size, and OCR time grows with the area.
OCR_MAX_SIDE = 2000


# ── SCREENSHOT / IMAGE ANALYSIS ────────────────────────────────────────────────
def _read_image(file_bytes: bytes, filename: str) -> dict:
    """
    Extract text from screenshot/image using OCR then analyze for threats.
    """
    try:
        # Convert bytes to PIL Image
        image = Image.open(io.BytesIO(file_bytes), formats=SAFE_IMAGE_FORMATS)

        # Convert to RGB if needed
        if image.mode not in ("RGB", "L"):
            image = image.convert("RGB")

        width, height = image.size
        if max(image.size) > OCR_MAX_SIDE:
            image.thumbnail((OCR_MAX_SIDE, OCR_MAX_SIDE), Image.LANCZOS)

        # Enhance image for better OCR
        img_array = np.array(image)
        gray = img_array if img_array.ndim == 2 else cv2.cvtColor(img_array, cv2.COLOR_RGB2GRAY)

        # Apply thresholding to improve OCR accuracy
        _, thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        enhanced = Image.fromarray(thresh)

        # Run OCR
        extracted_text = pytesseract.image_to_string(enhanced, config='--psm 6')
        extracted_text = extracted_text.strip()

        if not extracted_text:
            # Try without enhancement
            extracted_text = pytesseract.image_to_string(image)
            extracted_text = extracted_text.strip()

        # Extract URLs from OCR text
        urls = extract_urls(extracted_text)

        return {
            "file_type":       "image",
            "filename":        filename,
            "dimensions":      f"{width}x{height}px",
            "extracted_text":  extracted_text,
            "extracted_urls":  urls,
            "char_count":      len(extracted_text),
            "ocr_success":     len(extracted_text) > 10,
            "ready_for_analysis": len(extracted_text) > 5,
        }

    except Exception as e:
        return {
            "file_type":   "image",
            "filename":    filename,
            "error":       public_error(e, 'forensics'),
            "extracted_text": "",
            "extracted_urls": [],
            "ready_for_analysis": False,
        }


# ── QR CODE ANALYSIS ───────────────────────────────────────────────────────────
def _read_qr(file_bytes: bytes, filename: str) -> dict:
    """
    Decode QR code from image and extract the URL/data inside.
    """
    try:
        from pyzbar.pyzbar import decode as qr_decode

        # Convert to OpenCV image
        img_array = np.frombuffer(file_bytes, np.uint8)
        img = cv2.imdecode(img_array, cv2.IMREAD_COLOR)

        if img is None:
            return {"error": "Could not read image", "qr_data": None, "file_type": "qr"}

        # Try to decode QR
        decoded = qr_decode(img)

        if not decoded:
            # Try grayscale
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            decoded = qr_decode(gray)

        if not decoded:
            # Try with enhanced contrast
            clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
            enhanced = clahe.apply(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
            decoded = qr_decode(enhanced)

        if decoded:
            # A picture can hold several codes, and a code may be written in capitals.
            values = list(dict.fromkeys(d.data.decode("utf-8", errors="replace") for d in decoded))
            qr_data = "\n".join(values)
            qr_type = decoded[0].type

            return {
                "file_type":    "qr",
                "filename":     filename,
                "qr_data":      qr_data,
                "qr_type":      qr_type,
                "qr_values":    values,
                "is_url":       values[0].lower().startswith(("http://", "https://", "www.")),
                "extracted_urls": [v for v in values if v.lower().startswith(("http://", "https://"))],
                "extracted_text": qr_data,
                "ready_for_analysis": True,
            }
        else:
            return {
                "file_type":    "qr",
                "filename":     filename,
                "error":        "No QR code detected in image",
                "qr_data":      None,
                "extracted_urls": [],
                "ready_for_analysis": False,
            }

    except Exception as e:
        return {
            "file_type":   "qr",
            "filename":    filename,
            "error":       public_error(e, 'forensics'),
            "qr_data":     None,
            "extracted_urls": [],
            "ready_for_analysis": False,
        }


# ── PDF ANALYSIS ───────────────────────────────────────────────────────────────
def _read_pdf(file_bytes: bytes, filename: str) -> dict:
    """
    Extract text, links, and metadata from PDF files.
    """
    try:
        import fitz  # PyMuPDF

        pdf = fitz.open(stream=file_bytes, filetype="pdf")
        if pdf.needs_pass:  # expected, so not logged as a fault
            return {"file_type": "pdf", "filename": filename, "extracted_text": "", "extracted_urls": [], "ready_for_analysis": False,
                    "error": "The PDF is locked with a password, so its text could not be read"}

        all_text = ""
        all_urls = []
        page_count = len(pdf)
        metadata = pdf.metadata or {}

        for page_num in range(page_count):
            page = pdf[page_num]

            # Extract text
            text = page.get_text()
            all_text += text + "\n"

            # Extract embedded links
            links = page.get_links()
            for link in links:
                if link.get("uri"):
                    all_urls.append(link["uri"])

        # Also extract URLs from text
        text_urls = extract_urls(all_text)
        all_urls = list(dict.fromkeys(all_urls + text_urls))

        pdf.close()

        return {
            "file_type":       "pdf",
            "filename":        filename,
            "page_count":      page_count,
            "extracted_text":  all_text.strip()[:5000],  # Limit to 5000 chars
            "extracted_urls":  all_urls,
            "url_count":       len(all_urls),
            "char_count":      len(all_text),
            "metadata": {
                "title":    metadata.get("title", ""),
                "author":   metadata.get("author", ""),
                "creator":  metadata.get("creator", ""),
                "producer": metadata.get("producer", ""),
            },
            "ready_for_analysis": len(all_text.strip()) > 10 or len(all_urls) > 0,
        }

    except Exception as e:
        return {
            "file_type":   "pdf",
            "filename":    filename,
            "error":       public_error(e, 'forensics'),
            "extracted_text": "",
            "extracted_urls": [],
            "ready_for_analysis": False,
        }


# ── DOCX ANALYSIS ─────────────────────────────────────────────────────────────
def _read_docx(file_bytes: bytes, filename: str) -> dict:
    """
    Extract text and hyperlinks from Word documents.
    """
    try:
        from docx import Document
        import io

        doc = Document(io.BytesIO(file_bytes))

        all_text = ""
        all_urls = []

        # Extract paragraph text
        for para in doc.paragraphs:
            all_text += para.text + "\n"

        # Extract hyperlinks from relationships
        for rel in doc.part.rels.values():
            if "hyperlink" in rel.reltype:
                all_urls.append(rel.target_ref)

        # Extract from tables
        for table in doc.tables:
            for row in table.rows:
                for cell in row.cells:
                    all_text += cell.text + " "

        # Extract URLs from text
        text_urls = extract_urls(all_text)
        all_urls = list(dict.fromkeys(all_urls + text_urls))

        # Core properties
        props = doc.core_properties

        return {
            "file_type":       "docx",
            "filename":        filename,
            "paragraph_count": len(doc.paragraphs),
            "extracted_text":  all_text.strip()[:5000],
            "extracted_urls":  all_urls,
            "url_count":       len(all_urls),
            "char_count":      len(all_text),
            "metadata": {
                "title":    props.title or "",
                "author":   props.author or "",
                "created":  str(props.created) if props.created else "",
                "modified": str(props.modified) if props.modified else "",
            },
            "ready_for_analysis": len(all_text.strip()) > 10,
        }

    except Exception as e:
        return {
            "file_type":   "docx",
            "filename":    filename,
            # Files with macros and templates are refused by this reader. That is expected, so it is not logged as a fault.
            "error":       "This kind of Word file could not be read" if "is not a Word file" in str(e) else public_error(e, 'forensics'),
            "extracted_text": "",
            "extracted_urls": [],
            "ready_for_analysis": False,
        }


# Reading a file is pure computing and can take many seconds on a small server.
# In a worker thread it no longer stops every other request meanwhile.
def with_words(qr_result: dict, words: str) -> dict:
    """What a QR code holds together with the text printed around it."""
    # Text recognition reads the squares of a code as a few stray signs.
    if len(re.findall(r"[^\W\d_]{3,}", words)) < 3:
        return qr_result
    links = list(dict.fromkeys([*qr_result["extracted_urls"], *extract_urls(words)]))
    return qr_result | {"extracted_text": f"{qr_result['qr_data']}\n\n{words}", "picture_text": words, "extracted_urls": links}


async def analyze_image(file_bytes: bytes, filename: str) -> dict:
    return await asyncio.to_thread(_read_image, file_bytes, filename)


async def analyze_qr(file_bytes: bytes, filename: str) -> dict:
    return await asyncio.to_thread(_read_qr, file_bytes, filename)


async def analyze_pdf(file_bytes: bytes, filename: str) -> dict:
    return await asyncio.to_thread(_read_pdf, file_bytes, filename)


async def analyze_docx(file_bytes: bytes, filename: str) -> dict:
    return await asyncio.to_thread(_read_docx, file_bytes, filename)


# ── MASTER FORENSICS FUNCTION ──────────────────────────────────────────────────
async def run_forensics(file_bytes: bytes, filename: str, content_type: str, original_name: str | None = None) -> dict:
    """
    Main forensics function — routes to correct analyzer based on file type.
    """
    filename_lower = filename.lower()
    ext = Path(filename).suffix.lower()

    # Determine file type
    if ext in [".pdf"]:
        forensics_result = await analyze_pdf(file_bytes, filename)

    elif ext in [".docx", ".doc"]:
        forensics_result = await analyze_docx(file_bytes, filename)

    elif ext in [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tiff"]:
        # Try QR first, then OCR
        qr_result = await analyze_qr(file_bytes, filename)
        if qr_result.get("qr_data"):
            # A poster or screenshot tells its story in the words around the code.
            words = (await analyze_image(file_bytes, filename)).get("extracted_text", "")
            forensics_result = with_words(qr_result, words)
        else:
            forensics_result = await analyze_image(file_bytes, filename)

    else:
        return {
            "error": f"Unsupported file type: {ext}",
            "supported": [".png", ".jpg", ".jpeg", ".pdf", ".docx", ".webp"],
            "ready_for_analysis": False,
        }

    kind = {".pdf": "pdf", ".docx": "docx", ".doc": "docx", ".jpg": "jpeg"}.get(ext, "png")
    parts = await asyncio.to_thread(
        fileparts.inspect, file_bytes, kind, original_name or filename, forensics_result.get("qr_values", []),
        datetime.now(UTC).isoformat(timespec="seconds"))

    # The Word reader refuses files with macros and misses links in headers,
    # footnotes and fields. The parts give both.
    if kind == "docx" and forensics_result.get("error") and parts["text"]:
        text = parts["text"]
        forensics_result = {"file_type": "docx", "filename": filename, "extracted_text": text[:5000], "char_count": len(text),
                            "extracted_urls": extract_urls(text), "metadata": {}, "ready_for_analysis": len(text) > 10}
    if parts["links"]:
        links = list(dict.fromkeys([*forensics_result.get("extracted_urls", []), *parts["links"]]))
        forensics_result |= {"extracted_urls": links, "url_count": len(links)}

    if original_name and fileparts.extension(original_name) in ("docm", "dotx", "dotm"):
        forensics_result["filename"] = f"{Path(filename).stem}.{fileparts.extension(original_name)}"

    return {
        **forensics_result,
        "findings":   parts["findings"],
        "inspection": {"ran": parts["ran"], "limits": parts["limits"]},
        "file_size_bytes": len(file_bytes),
        "file_size_kb":    round(len(file_bytes) / 1024, 2),
    }