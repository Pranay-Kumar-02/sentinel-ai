"""Exploitation-aware CVE prioritisation (core/vulnintel.py, routers/cve.py).

KEV, EPSS and NVD are stubbed with small fixtures shaped like the real feeds
(checked live on 2026-12-21); these tests do not validate the live services.
"""
import asyncio
import gzip

import pytest

from core import vulnintel
from routers import cve as cve_router

EPSS_CSV = (
    "#model_version:v2026.06.15,score_date:2026-12-20T12:00:21Z\n"
    "cve,epss,percentile\n"
    "CVE-2021-44228,0.99999,1.00000\n"
    "CVE-2023-0286,0.59800,0.98000\n"
    "CVE-2022-1111,0.02000,0.93000\n"
    "CVE-2022-2222,0.00100,0.10000\n"
)
KEV = {"CVE-2021-44228": {"cveID": "CVE-2021-44228", "vendorProject": "Apache", "product": "Log4j2",
                          "vulnerabilityName": "Apache Log4j2 Remote Code Execution", "dateAdded": "2021-12-10",
                          "dueDate": "2021-12-24", "requiredAction": "Apply updates", "knownRansomwareCampaignUse": "Known",
                          "shortDescription": "JNDI lookup RCE", "cwes": ["CWE-917"]},
       "CVE-2019-17571": {"cveID": "CVE-2019-17571", "vendorProject": "Apache", "product": "Log4j",
                          "vulnerabilityName": "Apache Log4j SocketServer deserialization", "dateAdded": "2022-01-01",
                          "knownRansomwareCampaignUse": "Unknown", "shortDescription": "Deserialization", "cwes": []}}


@pytest.fixture
def feeds(monkeypatch):
    f = vulnintel.Feeds()
    f.kev = dict(KEV)
    f.kev_version = "2026.12.18"
    f.epss = vulnintel._EpssSnapshot.parse(gzip.compress(EPSS_CSV.encode()))
    f._next_refresh = float("inf")  # never hit the network
    monkeypatch.setattr(vulnintel, "FEEDS", f)
    return f


def test_epss_snapshot_lookup_and_metadata(feeds):
    e = feeds.epss.get("cve-2023-0286")
    assert e == {"score": 0.598, "percentile": 0.98, "date": "2026-12-20", "model": "v2026.06.15"}
    assert feeds.epss.get("CVE-2099-0001") is None and feeds.epss.get("not-a-cve") is None
    assert len(feeds.epss) == 4


def test_extract_cve_ids_dedupes_and_rejects_malformed():
    text = "CVE-2021-44228, cve-2021-44228; CVE-2023-0286 CVE-2024-99999999 CVE-21-1 xCVE-2022-1111"
    assert vulnintel.extract_cve_ids(text) == ["CVE-2021-44228", "CVE-2023-0286"]


@pytest.mark.parametrize("cve, cvss, ssvc, tier", [
    ("CVE-2021-44228", None, None, "act"),                                                 # KEV
    ("CVE-2022-2222", None, {"exploitation": "active"}, "act"),                            # SSVC active
    ("CVE-2023-0286", None, None, "attend"),                                               # EPSS >= 10%
    ("CVE-2022-2222", None, {"exploitation": "poc", "automatable": "yes"}, "attend"),
    ("CVE-2022-2222", {"score": 9.8, "version": "3.1", "attack_vector": "NETWORK", "privileges": "NONE"}, None, "attend"),
    ("CVE-2022-1111", None, None, "track_closely"),                                        # EPSS top decile
    ("CVE-2022-2222", {"score": 7.5, "version": "3.1", "attack_vector": "LOCAL", "privileges": "LOW"}, None, "track_closely"),
    ("CVE-2022-2222", {"score": 4.0, "version": "3.1"}, None, "track"),
])
def test_tiers(feeds, cve, cvss, ssvc, tier):
    p = vulnintel.prioritize(cve, cvss, ssvc)
    assert p["tier"] == tier
    assert all(r["text"] for r in p["reasons"])


def test_reasons_cite_sources_and_never_round_up_to_certainty(feeds):
    p = vulnintel.prioritize("CVE-2021-44228")
    sources = [r["source"] for r in p["reasons"]]
    assert sources == ["CISA KEV", "FIRST EPSS"]
    assert "ransomware" in p["reasons"][0]["text"]
    assert "99.9%" in p["reasons"][1]["text"] and "100" not in p["reasons"][1]["text"]
    assert p["kev"]["due_date"] == "2021-12-24"


def test_unknown_cve_says_no_evidence_rather_than_safe(feeds):
    p = vulnintel.prioritize("CVE-2099-12345")
    assert p["tier"] == "track" and p["epss"] is None
    assert "No evidence" in p["reasons"][0]["text"]


def test_cvss_prefers_v4_then_v31_and_primary_source():
    v4_only = {"cvssMetricV40": [{"type": "Secondary", "cvssData": {"version": "4.0", "baseScore": 9.3,
                                  "baseSeverity": "CRITICAL", "attackVector": "NETWORK"}}]}
    both = {"cvssMetricV31": [{"type": "Secondary", "cvssData": {"baseScore": 7.0, "baseSeverity": "HIGH"}},
                              {"type": "Primary", "cvssData": {"baseScore": 9.8, "baseSeverity": "CRITICAL"}}]}
    assert vulnintel.parse_cvss(v4_only)["score"] == 9.3   # was 0 / NONE before
    assert vulnintel.parse_cvss(v4_only)["version"] == "4.0"
    assert vulnintel.parse_cvss(both)["score"] == 9.8 and vulnintel.parse_cvss(both)["scored_by"] == "NVD"
    assert vulnintel.parse_cvss({})["score"] is None


def test_ssvc_parsing():
    metrics = {"ssvcV203": [{"ssvcData": {"timestamp": "2026-12-10T19:08:54Z", "role": "CISA Coordinator",
                                          "options": [{"exploitation": "poc"}, {"automatable": "yes"},
                                                      {"technicalImpact": "partial"}]}}]}
    assert vulnintel.parse_ssvc(metrics) == {"exploitation": "poc", "automatable": "yes", "technical_impact": "partial",
                                             "assessed_at": "2026-12-10", "role": "CISA Coordinator"}
    assert vulnintel.parse_ssvc({}) is None


def test_failed_refresh_keeps_previous_snapshot(feeds, monkeypatch):
    class Boom:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def get(self, url): raise vulnintel.httpx.ConnectError("offline")
    monkeypatch.setattr(vulnintel.httpx, "AsyncClient", Boom)
    feeds._next_refresh = 0
    asyncio.run(feeds.ensure())
    assert len(feeds.kev) == 2 and len(feeds.epss) == 4          # old data kept
    assert feeds.status()["kev"]["error"] == "ConnectError"         # and the failure is visible


# ── Router ──────────────────────────────────────────────────────────────────
def _nvd_item(cve_id, score, published="2021-12-10T10:15:09.143"):
    return {"cve": {"id": cve_id, "published": published, "descriptions": [{"lang": "en", "value": cve_id}],
                    "metrics": {"cvssMetricV31": [{"type": "Primary", "cvssData": {
                        "baseScore": score, "baseSeverity": "CRITICAL" if score >= 9 else "MEDIUM",
                        "attackVector": "NETWORK", "privilegesRequired": "NONE"}}]}}}


@pytest.fixture
def nvd(monkeypatch):
    calls = []

    async def fake(params, timeout=30.0):
        calls.append(params)
        items = [_nvd_item("CVE-2022-2222", 5.0), _nvd_item("CVE-2021-44228", 10.0), _nvd_item("CVE-2023-0286", 7.4)]
        return {"totalResults": len(items), "vulnerabilities": items}
    monkeypatch.setattr(cve_router, "_nvd", fake)
    return calls


def test_search_covers_all_years_and_ranks_by_exploitation(client, feeds, nvd):
    res = client.get("/cve/search?keyword=log4j")
    assert res.status_code == 200
    body = res.json()
    assert "pubStartDate" not in nvd[-1]                           # no silent 90-day window
    ids = [c["id"] for c in body["cves"]]
    assert ids[0] == "CVE-2021-44228"                              # KEV first
    assert "CVE-2019-17571" in ids                                 # KEV-only match merged in
    assert ids.index("CVE-2023-0286") < ids.index("CVE-2022-2222")  # EPSS beats raw CVSS order
    assert body["feeds"]["kev"]["catalog_version"] == "2026.12.18"


def test_prioritize_endpoint(client, feeds):
    res = client.post("/cve/prioritize", json={"text": "found CVE-2022-2222 and CVE-2021-44228, CVE-2099-0001"})
    body = res.json()
    assert [i["id"] for i in body["items"]] == ["CVE-2021-44228", "CVE-2022-2222", "CVE-2099-0001"]
    assert body["not_scored_by_epss"] == ["CVE-2099-0001"]
    assert client.post("/cve/prioritize", json={"text": "nothing here"}).status_code == 400
