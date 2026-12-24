# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — QR Safe Scanner Router
# Decodes QR codes using pyzbar (free, no API key).
# Scans decoded URL through VirusTotal free tier.
#
# Install dependencies:
#   pip install pyzbar Pillow
#   On Windows also install: https://sourceforge.net/projects/zbar/
#
# Add to main.py:
#   from routers.qr import router as qr_router
#   app.include_router(qr_router)
# ─────────────────────────────────────────────────────────────────────────────

import asyncio
import io

from fastapi import APIRouter, HTTPException, UploadFile, File
from fastapi.responses import JSONResponse
from PIL import Image
from core.uploads import IMAGE_TYPES, SAFE_IMAGE_FORMATS, read_upload, sniff_type
from engines import osint

router = APIRouter(prefix="/qr", tags=["QR Safe Scanner"])


def decode_qr(image_bytes: bytes) -> list[str]:
    """Decode QR code from image bytes using pyzbar or OpenCV QRCodeDetector fallback."""
    # Method 1: pyzbar
    try:
        from pyzbar.pyzbar import decode
        img = Image.open(io.BytesIO(image_bytes), formats=SAFE_IMAGE_FORMATS)
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        decoded = decode(img)
        if decoded:
            return [d.data.decode("utf-8", errors="replace") for d in decoded]
    except Exception:
        pass

    # Method 2: OpenCV QRCodeDetector (cross-platform, no native DLL dependency)
    try:
        import cv2
        import numpy as np
        nparr = np.frombuffer(image_bytes, np.uint8)
        cv_img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
        if cv_img is not None:
            detector = cv2.QRCodeDetector()
            data, _, _ = detector.detectAndDecode(cv_img)
            if data:
                return [data]
    except Exception:
        pass

    return []


async def scan_url_virustotal(url: str) -> dict:
    vt = await osint.check_virustotal(url)
    if "error" in vt:
        return {"available": False, "reason": vt["error"]}
    if vt["verdict"] == "PENDING":
        return {"available": False, "reason": "VirusTotal had not seen this link before and is still scanning it"}
    return {"available": True, "total": vt["total_engines"],
            **{k: vt[k] for k in ("verdict", "malicious", "suspicious", "harmless", "flagged", "permalink", "scanned_at")}}


async def check_url_safe_browsing(url: str) -> dict:
    sb = await osint.check_safe_browsing(url)
    if "error" in sb:
        return {"available": False}
    return {"available": True, "flagged": sb["is_dangerous"], "threats": sb["threats"]}


@router.post("/decode")
async def decode_and_scan(file: UploadFile = File(...)):
    """
    Decode a QR code image and scan the extracted URL for threats.
    
    Steps:
    1. Decode QR using pyzbar (free, offline)
    2. Scan URL via VirusTotal (free tier, needs API key)
    3. Check Google Safe Browsing (free, needs API key)
    
    Returns: decoded content, URL analysis, threat verdict.
    """
    # Validate file type
    image_bytes = await read_upload(file)
    if sniff_type(image_bytes) not in IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="File must be an image (PNG, JPG, WEBP, BMP)")

    # Decode QR
    decoded_values = await asyncio.to_thread(decode_qr, image_bytes)

    if not decoded_values:
        return JSONResponse(content={
            "success":       False,
            "error":         "No QR code found in image. Make sure the QR code is clear and well-lit.",
            "decoded_values":[],
        })

    # Process each decoded value
    results = []
    for value in decoded_values:
        is_url = value.lower().startswith(("http://", "https://", "www."))

        result = {
            "value":   value,
            "is_url":  is_url,
            "type":    "URL" if is_url else "TEXT",
            "vt":      None,
            "gsb":     None,
            "verdict": "UNKNOWN",
        }

        if is_url:
            # Normalize URL
            url = value if "://" in value else f"https://{value}"

            # Scan through VirusTotal + Safe Browsing concurrently
            vt_result, gsb_result = await asyncio.gather(
                scan_url_virustotal(url),
                check_url_safe_browsing(url),
            )

            result["vt"]  = vt_result
            result["gsb"] = gsb_result

            # Final verdict
            if vt_result.get("verdict") == "MALICIOUS" or gsb_result.get("flagged"):
                result["verdict"] = "MALICIOUS"
            elif vt_result.get("verdict") == "SUSPICIOUS":
                result["verdict"] = "SUSPICIOUS"
            elif vt_result.get("available"):
                result["verdict"] = "CLEAN"
            else:
                result["verdict"] = "UNSCANNED"

        results.append(result)

    # Overall verdict — worst case wins
    order   = {"MALICIOUS": 0, "SUSPICIOUS": 1, "UNSCANNED": 2, "UNKNOWN": 3, "CLEAN": 4}
    overall = min(results, key=lambda r: order.get(r["verdict"], 99))["verdict"]

    return JSONResponse(content={
        "success":       True,
        "decoded_count": len(results),
        "results":       results,
        "overall_verdict": overall,
    })