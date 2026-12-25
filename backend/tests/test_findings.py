"""Evidence model: findings built by run_osint from (stubbed) source data."""
import asyncio
import hashlib
from datetime import date, timedelta

import pytest

from engines import osint
from core.findings import Finding

REQUIRED = ("id", "category", "title", "entity", "severity", "confidence", "confidence_reason",
            "source", "retrieved_at", "explanation", "recommendation")


@pytest.fixture
def scan(monkeypatch):
    """Run run_osint with stubbed sources. Pass overrides per source."""
    osint._cache.clear()

    def run(url="https://example.com", *, vt=None, sb=None, whois=None, geo=None):
        async def const(value):
            return value
        monkeypatch.setattr(osint, "check_virustotal", lambda u: const(vt or {"malicious": 0, "suspicious": 0, "verdict": "CLEAN"}))
        monkeypatch.setattr(osint, "check_safe_browsing", lambda u: const(sb or {"is_dangerous": False, "threats": []}))
        monkeypatch.setattr(osint, "check_whois", lambda d: const(whois or {"created": "Unknown"}))
        monkeypatch.setattr(osint, "extract_ip", lambda d: const("93.184.216.34"))
        monkeypatch.setattr(osint, "check_ip_geo", lambda ip: const(geo or {"country": "US", "is_proxy": False, "is_hosting": False}))
        return asyncio.run(osint.run_osint(url))

    yield run
    osint._cache.clear()


def test_clean_scan_has_no_findings_and_full_coverage(scan):
    result = scan()
    assert result["findings"] == []
    assert {s["status"] for s in result["sources"]} == {"ok"}
    assert result["retrieved_at"].endswith("+00:00")


def test_weak_virustotal_signal_is_medium_severity_low_confidence(scan):
    """The google.com case: potentially serious, weakly supported."""
    result = scan("https://google.com",
                  vt={"malicious": 1, "suspicious": 0, "harmless": 70, "undetected": 20, "total_engines": 91},
                  geo={"country": "US", "is_proxy": False, "is_hosting": True})
    [finding] = result["findings"]
    assert (finding["severity"], finding["confidence"]) == ("medium", "low")
    assert "1 of 91" in finding["confidence_reason"]
    assert result["overall_verdict"] == "SAFE"


def test_strong_virustotal_consensus_links_to_the_evidence(scan):
    url = "http://paypa1-login.example/verify"
    result = scan(url, vt={"malicious": 9, "suspicious": 2, "total_engines": 90})
    [finding] = [f for f in result["findings"] if f["source"] == "VirusTotal"]
    assert (finding["severity"], finding["confidence"]) == ("high", "high")
    assert finding["source_url"].endswith(hashlib.sha256(url.encode()).hexdigest())


def test_safe_browsing_listing(scan):
    url = "http://bad.example/a?b=c"
    result = scan(url, sb={"is_dangerous": True, "threats": ["SOCIAL_ENGINEERING"]})
    [finding] = result["findings"]
    assert finding["source"] == "Google Safe Browsing"
    assert "SOCIAL_ENGINEERING" in finding["title"]
    assert "http%3A%2F%2Fbad.example%2Fa%3Fb%3Dc" in finding["source_url"]


@pytest.mark.parametrize("url, confidence", [
    ("https://paypa1.com", "high"),                 # look-alike characters
    ("https://paypal-secure-login.com", "medium"),  # brand plus other words
])
def test_lookalike_domain_confidence_depends_on_technique(scan, url, confidence):
    [finding] = scan(url)["findings"]
    assert finding["category"] == "impersonation"
    assert finding["severity"] == "high"
    assert finding["confidence"] == confidence


def test_new_domain_finding_cites_registration(scan):
    created = (date.today() - timedelta(days=3)).isoformat() + "T00:00:00Z"
    [finding] = scan("https://fresh-shop.example", whois={"created": created})["findings"]
    assert finding["category"] == "registration"
    assert (finding["severity"], finding["confidence"]) == ("medium", "high")
    assert finding["source_url"] == "https://rdap.org/domain/fresh-shop.example"


def test_missing_sources_produce_coverage_records_not_findings(scan):
    result = scan(vt={"error": "VirusTotal API key not configured"},
                  sb={"error": "Upstream service timed out (error id x)"},
                  whois={"error": "lookup failed"})
    statuses = {s["source"]: s["status"] for s in result["sources"]}
    assert statuses["VirusTotal"] == "not_configured"
    assert statuses["Google Safe Browsing"] == "unavailable"
    assert result["findings"] == []
    assert all(s["retrieved_at"] is None for s in result["sources"] if s["status"] != "ok")


def test_every_finding_is_complete_and_ids_are_stable(scan):
    kwargs = dict(vt={"malicious": 5, "total_engines": 90},
                  sb={"is_dangerous": True, "threats": ["MALWARE"]},
                  geo={"country": "NL", "is_tor": True, "is_proxy": True, "is_hosting": True, "org": "Example Relay"})
    first = scan("https://paypa1.com", **kwargs)["findings"]
    osint._cache.clear()
    second = scan("https://paypa1.com", **kwargs)["findings"]
    assert len(first) == 4
    for f in first:
        assert all(f[k] for k in REQUIRED), f
    assert [f["id"] for f in first] == [f["id"] for f in second]
    assert len({f["id"] for f in first}) == len(first)


def test_cached_result_keeps_original_retrieval_time(scan):
    first = scan()
    second = asyncio.run(osint.run_osint("https://example.com"))
    assert second["cached"] is True and first["cached"] is False
    assert second["retrieved_at"] == first["retrieved_at"]


def test_invalid_levels_are_rejected():
    base = dict(category="x", title="t", entity="e", source="s", retrieved_at="now",
                explanation="x", recommendation="y", confidence_reason="r")
    with pytest.raises(ValueError):
        Finding(severity="severe", confidence="high", **base)
    with pytest.raises(ValueError):
        Finding(severity="high", confidence="87%", **base)


def test_defensive_registration_lowers_confidence_not_severity(scan):
    """paypa1.com: registered in 2000 through MarkMonitor (PayPal's registrar)."""
    result = scan("https://paypa1.com",
                  whois={"created": "2000-10-20T23:17:07Z", "registrar": "MarkMonitor Inc."})
    [finding] = result["findings"]
    assert (finding["severity"], finding["confidence"]) == ("high", "low")
    assert "MarkMonitor" in finding["confidence_reason"]
    assert result["risk_score"] < 25 and result["overall_verdict"] == "SAFE"


@pytest.mark.parametrize("whois", [
    {"created": (date.today() - timedelta(days=20)).isoformat(), "registrar": "MarkMonitor Inc."},  # too new
    {"created": "2000-10-20T23:17:07Z", "registrar": "NameCheap, Inc."},                            # ordinary registrar
])
def test_defensive_rule_needs_both_age_and_registrar(scan, whois):
    [finding] = [f for f in scan("https://paypa1.com", whois=whois)["findings"] if f["category"] == "impersonation"]
    assert finding["confidence"] == "high"
