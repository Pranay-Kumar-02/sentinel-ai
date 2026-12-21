"""Endpoint contract tests. External services are stubbed or blocked."""


def test_root_lists_engines(client):
    res = client.get("/")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "operational"
    assert len(body["engines"]) > 0


def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"


def test_analyze_rejects_blank_input(client):
    assert client.post("/analyze", json={"text": "   "}).status_code == 400


def test_analyze_rejects_oversized_input(client):
    assert client.post("/analyze", json={"text": "a" * 10001}).status_code == 400


def test_analyze_returns_llm_result(client, fake_llm):
    res = client.post("/analyze", json={"text": "Your account is locked, click here"})
    assert res.status_code == 200
    assert res.json() == fake_llm


def test_fullscan_master_verdict(client):
    res = client.post("/fullscan", json={"text": "hello", "run_osint": False})
    assert res.status_code == 200
    assert res.json()["master_verdict"] == "SUSPICIOUS"


def test_osint_rejects_blank_url(client):
    assert client.post("/osint", json={"url": " "}).status_code == 400


def test_email_rejects_blank_and_oversized(client):
    assert client.post("/analyze/email", json={"raw_email": " "}).status_code == 400
    assert client.post("/analyze/email", json={"raw_email": "a" * 50001}).status_code == 400


def test_breach_rejects_invalid_email(client):
    assert client.get("/breach/check", params={"email": "not-an-email"}).status_code == 400


def test_typosquat_rejects_invalid_domain(client):
    assert client.get("/typosquat/check", params={"domain": "nodot"}).status_code == 400


def test_upload_rejects_disallowed_type(client):
    res = client.post(
        "/forensics/upload",
        files={"file": ("evil.exe", b"MZ\x90\x00", "application/x-msdownload")},
    )
    assert res.status_code == 400


def test_upload_rejects_file_over_10mb(client):
    big = b"\x00" * (10 * 1024 * 1024 + 1)
    res = client.post("/forensics/upload", files={"file": ("big.png", big, "image/png")})
    assert res.status_code == 413


def test_qr_rejects_non_image(client):
    res = client.post("/qr/decode", files={"file": ("a.txt", b"hello", "text/plain")})
    assert res.status_code == 400


def test_threat_feed_without_key_is_503_not_500(client, monkeypatch):
    from engines import threat_feed
    monkeypatch.setattr(threat_feed, "URLHAUS_AUTH_KEY", None)
    res = client.get("/threat-feed/live?limit=5")
    assert res.status_code == 503
    assert "URLHAUS_AUTH_KEY" in res.json()["detail"]
