"""Uploads, error messages, rate limiting and API key handling."""
import asyncio
import io

import httpx
import pytest
from PIL import Image

from core.ratelimit import limiter
from core.uploads import sniff_type


def _image_bytes(fmt: str) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(buf, format=fmt)
    return buf.getvalue()


# ── File type detection ─────────────────────────────────────────────────────
@pytest.mark.parametrize("fmt, expected", [("PNG", "png"), ("JPEG", "jpeg"), ("WEBP", "webp"), ("BMP", "bmp")])
def test_sniff_recognises_allowed_images(fmt, expected):
    assert sniff_type(_image_bytes(fmt)) == expected


@pytest.mark.parametrize("data", [
    _image_bytes("TIFF"), _image_bytes("GIF"), b"%!PS-Adobe-3.0 EPSF-3.0", b"MZ\x90\x00",
    b"PK\x03\x04not-a-real-zip", b"",
])
def test_sniff_refuses_everything_else(data):
    assert sniff_type(data) is None


def test_upload_type_comes_from_content_not_client_claims(client):
    """A PNG sent as 'invoice.pdf' / application/pdf is handled as a PNG."""
    res = client.post("/forensics/upload",
                      files={"file": ("invoice.pdf", _image_bytes("PNG"), "application/pdf")})
    assert res.status_code == 200
    assert res.json()["forensics"]["filename"].endswith(".png")


def test_disguised_tiff_is_rejected(client):
    """TIFF is not on the allow-list, even when labelled as a PNG."""
    res = client.post("/forensics/upload",
                      files={"file": ("photo.png", _image_bytes("TIFF"), "image/png")})
    assert res.status_code == 400


def test_qr_endpoint_rejects_disguised_non_image(client):
    res = client.post("/qr/decode", files={"file": ("qr.png", b"%PDF-1.7 ...", "image/png")})
    assert res.status_code == 400


@pytest.mark.parametrize("fmt, decoded", [("PNG", True), ("TIFF", False), ("GIF", False)])
def test_image_decoder_allow_list(monkeypatch, fmt, decoded):
    """Only allow-listed formats get decoded and reach OCR (PNG is the control)."""
    import engines.forensics as forensics
    ocr_calls = []
    monkeypatch.setattr(forensics.pytesseract, "image_to_string",
                        lambda img, **kw: ocr_calls.append(img) or "")
    asyncio.run(forensics.analyze_image(_image_bytes(fmt), "x.png"))
    assert bool(ocr_calls) is decoded


def test_oversized_request_rejected_before_parsing(client):
    res = client.post("/analyze", content=b"x" * (12 * 1024 * 1024),
                      headers={"content-type": "application/json"})
    assert res.status_code == 413


# ── Error messages ─────────────────────────────────────────────────────────
def test_internal_errors_do_not_leak_details(client, monkeypatch):
    import main

    async def boom(text):
        raise RuntimeError(r"secret: C:\internal\path and key=abc123")
    monkeypatch.setattr(main, "full_analysis", boom)

    res = client.post("/analyze", json={"text": "hello"})
    assert res.status_code == 500
    detail = res.json()["detail"]
    assert "secret" not in detail and "abc123" not in detail
    assert "error id" in detail


# ── Safe Browsing key stays out of URLs ────────────────────────────────────
def test_safe_browsing_key_sent_in_header_not_url(monkeypatch):
    import engines.osint as osint
    monkeypatch.setattr(osint, "SAFE_BROWSING_KEY", "TEST-KEY-123")
    seen = []

    async def capture(self, request, *args, **kwargs):
        seen.append(request)
        return httpx.Response(200, json={}, request=request)
    monkeypatch.setattr(httpx.AsyncClient, "send", capture)

    asyncio.run(osint.check_safe_browsing("http://example.com"))
    assert seen, "Safe Browsing was not called"
    assert "TEST-KEY-123" not in str(seen[0].url)
    assert seen[0].headers["x-goog-api-key"] == "TEST-KEY-123"


# ── Rate limiting ──────────────────────────────────────────────────────────
def test_expensive_endpoints_are_rate_limited(client):
    limiter.configure(expensive="3/60", default="100/60", proxy_hops=0)
    codes = [client.post("/analyze", json={"text": "hi"}).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]

    blocked = client.post("/analyze", json={"text": "hi"})
    assert int(blocked.headers["retry-after"]) > 0
    assert client.get("/health").status_code == 200           # exempt
    assert client.get("/threat-feed/live").status_code != 429  # separate, larger budget


def test_429_still_carries_cors_headers(client):
    limiter.configure(expensive="1/60", default="100/60", proxy_hops=0)
    origin = {"Origin": "http://localhost:5173"}
    client.post("/analyze", json={"text": "hi"}, headers=origin)
    res = client.post("/analyze", json={"text": "hi"}, headers=origin)
    assert res.status_code == 429
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_forwarded_for_ignored_without_trusted_proxy(client):
    limiter.configure(expensive="1/60", default="100/60", proxy_hops=0)
    assert client.post("/analyze", json={"text": "a"}, headers={"X-Forwarded-For": "1.1.1.1"}).status_code == 200
    assert client.post("/analyze", json={"text": "a"}, headers={"X-Forwarded-For": "2.2.2.2"}).status_code == 429


def test_trusted_proxy_uses_rightmost_forwarded_entry(client):
    limiter.configure(expensive="1/60", default="100/60", proxy_hops=1)
    post = lambda xff: client.post("/analyze", json={"text": "a"}, headers={"X-Forwarded-For": xff}).status_code
    assert post("6.6.6.6, 9.9.9.9") == 200
    assert post("7.7.7.7, 9.9.9.9") == 429   # forged left part does not create a new identity
    assert post("8.8.8.8") == 200            # a different real client
