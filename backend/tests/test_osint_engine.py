"""run_osint: concurrency, scoring and the result cache. All sources are stubbed."""
import asyncio
import time

import pytest

import engines.osint as osint

DELAY = 0.2


@pytest.fixture
def sources(monkeypatch):
    """Stub every network source with a fixed delay; returns a call counter and knobs."""
    state = {"calls": 0, "vt": {"malicious": 0, "suspicious": 0, "verdict": "CLEAN"},
             "geo": {"country": "US", "is_proxy": False, "is_hosting": False}}
    osint._cache.clear()

    def slow(value_fn):
        async def fn(*args, **kwargs):
            state["calls"] += 1
            await asyncio.sleep(DELAY)
            return value_fn()
        return fn

    monkeypatch.setattr(osint, "check_virustotal", slow(lambda: dict(state["vt"])))
    monkeypatch.setattr(osint, "check_whois", slow(lambda: {"created": "Unknown"}))
    monkeypatch.setattr(osint, "check_safe_browsing", slow(lambda: {"is_dangerous": False, "threats": []}))
    monkeypatch.setattr(osint, "extract_ip", slow(lambda: "142.250.1.1"))
    monkeypatch.setattr(osint, "check_ip_geo", slow(lambda: dict(state["geo"])))
    yield state
    osint._cache.clear()


def test_checks_run_concurrently(sources):
    start = time.perf_counter()
    asyncio.run(osint.run_osint("https://example.com"))
    elapsed = time.perf_counter() - start
    # 5 stubbed calls of 0.2 s: sequential would take ~1.0 s. Concurrent runs
    # take the longest chain, DNS then geolocation, ~0.4 s.
    assert elapsed < 0.7, f"took {elapsed:.2f}s"


def test_one_failing_source_does_not_break_the_scan(sources, monkeypatch):
    async def broken(url):
        raise RuntimeError("boom")
    monkeypatch.setattr(osint, "check_safe_browsing", broken)
    result = asyncio.run(osint.run_osint("https://example.com"))
    assert "Google Safe Browsing" in result["checks_unavailable"]
    assert "boom" not in str(result)


def test_single_engine_hit_on_hosting_ip_is_not_dangerous(sources):
    """The google.com case from the readiness report: 1 engine + hosting IP."""
    sources["vt"] = {"malicious": 1, "suspicious": 0, "verdict": "SUSPICIOUS"}
    sources["geo"] = {"country": "US", "is_proxy": False, "is_hosting": True}
    result = asyncio.run(osint.run_osint("https://google.com"))
    assert result["overall_verdict"] == "SAFE"
    assert result["risk_score"] == 20  # 10 weak VirusTotal signal + 10 hosting
    assert any("weak signal" in f for f in result["risk_flags"])


def test_strong_virustotal_consensus_still_scores_high(sources):
    sources["vt"] = {"malicious": 5, "suspicious": 0, "verdict": "MALICIOUS"}
    result = asyncio.run(osint.run_osint("https://paypa1-login.example"))
    assert result["risk_score"] >= 40


def test_repeat_scan_is_served_from_cache(sources):
    asyncio.run(osint.run_osint("https://example.com"))
    calls = sources["calls"]
    second = asyncio.run(osint.run_osint("https://example.com"))
    assert sources["calls"] == calls
    second["risk_flags"].append("mutated")
    assert "mutated" not in asyncio.run(osint.run_osint("https://example.com"))["risk_flags"]


def test_pending_virustotal_result_is_not_cached(sources):
    sources["vt"] = {"verdict": "PENDING"}
    asyncio.run(osint.run_osint("https://new-site.example"))
    calls = sources["calls"]
    asyncio.run(osint.run_osint("https://new-site.example"))
    assert sources["calls"] > calls


def test_transient_errors_are_not_cached(sources, monkeypatch):
    async def down(url):
        return {"error": "Upstream service timed out (error id x)"}
    monkeypatch.setattr(osint, "check_safe_browsing", down)
    asyncio.run(osint.run_osint("https://example.org"))
    assert "https://example.org" not in osint._cache


def test_fullscan_scans_urls_concurrently(client, monkeypatch):
    import main

    async def analysis(text):
        return {"auto_extracted": {"urls": ["http://a.example", "http://b.example", "http://c.example"]},
                "summary": {"verdict": "SAFE", "confidence": 50}, "pre_analysis": {}}

    async def slow_osint(url):
        await asyncio.sleep(DELAY)
        return {"overall_verdict": "SAFE", "risk_score": 0, "risk_flags": [], "url_analyzed": url}

    monkeypatch.setattr(main, "full_analysis", analysis)
    monkeypatch.setattr(main, "run_osint", slow_osint)
    start = time.perf_counter()
    res = client.post("/fullscan", json={"text": "links", "run_osint": True})
    elapsed = time.perf_counter() - start
    assert res.status_code == 200
    assert res.json()["urls_scanned"] == 3
    assert elapsed < 0.5, f"took {elapsed:.2f}s (sequential would be ~{3 * DELAY:.1f}s)"


# ── Domain age parsing (regression: RDAP timestamps never parsed) ──────────
@pytest.mark.parametrize("value", [
    "1997-09-15T04:00:00Z",          # RDAP / RFC 3339, the format registries use
    "1997-09-15T04:00:00.000Z",
    "1997-09-15T04:00:00+00:00",
    "1997-09-15",
    "15-Sep-1997",                   # WHOIS style
])
def test_registration_dates_parse(value):
    age = osint.calculate_domain_age(value)
    assert age["age_days"] > 10_000
    assert age["is_new"] is False


@pytest.mark.parametrize("value", ["", "Unknown", "not a date", None])
def test_unparseable_registration_dates_are_unknown(value):
    assert osint.calculate_domain_age(value)["age_days"] == -1


def test_rdap_lookup_follows_the_bootstrap_redirect(monkeypatch):
    """rdap.org redirects to the registry; the lookup must follow it."""
    import httpx

    def handler(request):
        if request.url.host == "rdap.org":
            return httpx.Response(302, headers={"location": "https://rdap.registry.example/domain/example.com"})
        return httpx.Response(200, json={
            "events": [{"eventAction": "registration", "eventDate": "1995-08-14T04:00:00Z"}],
            "entities": [],
        })

    real_client = httpx.AsyncClient
    monkeypatch.setattr(osint.httpx, "AsyncClient",
                        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    result = asyncio.run(osint.check_whois("example.com"))
    assert result.get("created") == "1995-08-14T04:00:00Z"
    assert osint.calculate_domain_age(result["created"])["age_days"] > 10_000


def test_rdap_redirect_to_plain_http_is_refused(monkeypatch):
    import httpx

    def handler(request):
        if request.url.host == "rdap.org":
            return httpx.Response(302, headers={"location": "http://rdap.registry.example/domain/x.com"})
        return httpx.Response(200, json={"events": [], "entities": []})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(osint.httpx, "AsyncClient",
                        lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    assert "error" in asyncio.run(osint.check_whois("x.com"))
