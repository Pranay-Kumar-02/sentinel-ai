# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — CVE Pulse Router (Production-Grade)
# Uses NIST NVD API v2 — completely FREE, no API key needed.
# Real CVE data: IDs, CVSS scores, severity, descriptions, affected versions.
#
# Add to main.py:
#   from routers.cve import router as cve_router
#   app.include_router(cve_router)
# ─────────────────────────────────────────────────────────────────────────────

import os
import re
import time

import httpx
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from typing import Optional

from pydantic import BaseModel

from core import vulnintel
from datetime import datetime, timedelta

router = APIRouter(prefix="/cve", tags=["CVE Pulse"])

NVD_BASE = "https://services.nvd.nist.gov/rest/json/cves/2.0"

SEVERITY_ORDER = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3, "NONE": 4}


def parse_cvss(vuln: dict) -> dict:
    """Best available CVSS (4.0 > 3.1 > 3.0 > 2.0).
    FIX: CVSS 4.0 was ignored; in a 2026-12 NVD sample 7.5% of new CVEs had
    only a 4.0 score and were shown as score 0 / severity NONE."""
    return vulnintel.parse_cvss(vuln.get("metrics", {}))


def parse_cve(cve_item: dict) -> dict:
    """Parse a single CVE item into clean format."""
    vuln    = cve_item.get("cve", {})
    cve_id  = vuln.get("id", "")
    
    # Description (English preferred)
    descriptions = vuln.get("descriptions", [])
    description  = next(
        (d["value"] for d in descriptions if d.get("lang") == "en"),
        descriptions[0]["value"] if descriptions else "No description available"
    )
    
    # References
    refs = [
        {
            "url":  r.get("url", ""),
            "tags": r.get("tags", []),
        }
        for r in vuln.get("references", [])[:5]  # limit to 5
    ]
    
    # Affected configurations
    configs      = vuln.get("configurations", [])
    affected_software = []
    for config in configs[:3]:
        for node in config.get("nodes", []):
            for cpe in node.get("cpeMatch", [])[:3]:
                if cpe.get("vulnerable"):
                    criteria = cpe.get("criteria", "")
                    parts    = criteria.split(":")
                    if len(parts) >= 5:
                        affected_software.append({
                            "vendor":  parts[3] if len(parts) > 3 else "",
                            "product": parts[4] if len(parts) > 4 else "",
                            "version": parts[5] if len(parts) > 5 else "*",
                        })

    # Weakness (CWE)
    weaknesses = vuln.get("weaknesses", [])
    cwes = []
    for w in weaknesses:
        for desc in w.get("description", []):
            if desc.get("lang") == "en":
                cwes.append(desc.get("value", ""))

    cvss = parse_cvss(vuln)

    return {
        "id":                cve_id,
        "description":       description,
        "published":         vuln.get("published", ""),
        "last_modified":     vuln.get("lastModified", ""),
        "status":            vuln.get("vulnStatus", ""),
        "cvss":              cvss,
        "ssvc":              vulnintel.parse_ssvc(vuln.get("metrics", {})),
        "score":             cvss["score"],
        "severity":          cvss["severity"],
        "references":        refs,
        "affected_software": affected_software[:10],
        "cwes":              cwes[:3],
        "url":               f"https://nvd.nist.gov/vuln/detail/{cve_id}",
    }


# ── NVD access with a small response cache ─────────────────────────────────
# Without an API key NVD allows ~5 requests per 30 s; identical searches
# within 10 minutes are answered from memory.
_NVD_CACHE: dict[tuple, tuple[float, dict]] = {}
_NVD_TTL = 600
_NVD_MAX = 256


async def _nvd(params: dict, timeout: float = 30.0) -> dict:
    key = tuple(sorted(params.items()))
    hit = _NVD_CACHE.get(key)
    if hit and time.monotonic() - hit[0] < _NVD_TTL:
        return hit[1]
    headers = {"User-Agent": "Sentinel-AI-CTI-Platform"}
    if os.getenv("NVD_API_KEY"):
        headers["apiKey"] = os.environ["NVD_API_KEY"]
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            res = await client.get(NVD_BASE, params=params, headers=headers)
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="NVD API timed out. Try again.")
    except httpx.HTTPError:
        raise HTTPException(status_code=503, detail="Could not connect to NVD API.")
    if res.status_code in (403, 429):
        raise HTTPException(status_code=429, detail="NVD API rate limit reached. Wait 30 seconds, or set NVD_API_KEY.")
    if res.status_code == 404:
        return {"totalResults": 0, "vulnerabilities": []}
    if res.status_code != 200:
        raise HTTPException(status_code=502, detail=f"NVD API error (HTTP {res.status_code})")
    data = res.json()
    if len(_NVD_CACHE) >= _NVD_MAX:
        _NVD_CACHE.pop(next(iter(_NVD_CACHE)))
    _NVD_CACHE[key] = (time.monotonic(), data)
    return data


def _with_priority(cves: list[dict]) -> list[dict]:
    for c in cves:
        c["priority"] = vulnintel.prioritize(c["id"], c.get("cvss"), c.get("ssvc"))
    return cves


def _kev_matches(keyword: str, exclude: set[str]) -> list[dict]:
    """KEV entries whose vendor/product/name mention the keyword, as minimal
    CVE records, so exploited CVEs are not lost to NVD result paging."""
    kw = keyword.lower()
    out = []
    for cve_id, v in vulnintel.FEEDS.kev.items():
        if cve_id in exclude:
            continue
        hay = f"{v.get('vendorProject', '')} {v.get('product', '')} {v.get('vulnerabilityName', '')}".lower()
        if kw in hay:
            out.append({"id": cve_id, "description": v.get("shortDescription", ""), "published": "",
                        "last_modified": "", "status": "", "cvss": vulnintel.parse_cvss({}), "ssvc": None,
                        "score": None, "severity": "NONE", "references": [], "affected_software": [
                            {"vendor": v.get("vendorProject", ""), "product": v.get("product", ""), "version": "*"}],
                        "cwes": v.get("cwes", [])[:3], "url": f"https://nvd.nist.gov/vuln/detail/{cve_id}",
                        "source_note": "From CISA KEV; NVD details not loaded in this search"})
    return out


@router.get("/search")
async def search_cve(
    keyword:  str           = Query(..., min_length=2, max_length=100, description="Software or keyword (e.g. 'log4j', 'chrome')"),
    severity: Optional[str] = Query(None, description="Filter by CVSS severity: CRITICAL, HIGH, MEDIUM, LOW"),
    days:     int           = Query(0, ge=0, le=3650, description="Only CVEs published in the last N days (0 = all years)"),
    limit:    int           = Query(20, ge=1, le=50, description="Max results to return"),
):
    """
    Search NVD and rank results by exploitation evidence (CISA KEV, FIRST EPSS,
    CISA SSVC), then CVSS.

    FIX: the default used to be the last 90 days, so searching 'log4j' never
    returned Log4Shell (CVE-2021-44228); results were ranked by CVSS alone.
    """
    keyword = keyword.strip()
    await vulnintel.FEEDS.ensure()
    params: dict = {"keywordSearch": keyword}
    if days > 0:
        end_date = datetime.utcnow()
        params["pubStartDate"] = (end_date - timedelta(days=days)).strftime("%Y-%m-%dT00:00:00.000")
        params["pubEndDate"] = end_date.strftime("%Y-%m-%dT23:59:59.999")
    if severity and severity.upper() in SEVERITY_ORDER:
        params["cvssV3Severity"] = severity.upper()

    # NVD returns oldest first; fetch the newest page (up to 2000 records).
    head = await _nvd({**params, "resultsPerPage": 1, "startIndex": 0})
    total = head.get("totalResults", 0)
    page_size = 2000
    data = await _nvd({**params, "resultsPerPage": page_size, "startIndex": max(0, total - page_size)}) if total else head
    cves = [parse_cve(item) for item in data.get("vulnerabilities", [])]
    truncated = total > page_size
    if not severity:  # KEV has no CVSS, so it cannot satisfy a severity filter
        cves += _kev_matches(keyword, {c["id"] for c in cves})
    cves = sorted(_with_priority(cves), key=vulnintel.sort_key)

    tiers = {t: sum(1 for c in cves if c["priority"]["tier"] == t) for t in vulnintel.TIERS}
    shown = cves[:limit]
    return JSONResponse(content={
        "cves":    shown,
        "total":   total,
        "ranked":  len(cves),
        "showing": len(shown),
        "keyword": keyword,
        "truncated": truncated,
        "note": (f"NVD has {total:,} matches; the newest {page_size:,} were ranked. Narrow the keyword to rank all."
                 if truncated else None),
        "stats":   {
            "critical": sum(1 for c in shown if c["severity"] == "CRITICAL"),
            "high":     sum(1 for c in shown if c["severity"] == "HIGH"),
            "medium":   sum(1 for c in shown if c["severity"] == "MEDIUM"),
            "low":      sum(1 for c in shown if c["severity"] == "LOW"),
        },
        "tiers":   tiers,
        "feeds":   vulnintel.FEEDS.status(),
    })


@router.get("/recent")
async def recent_critical(days: int = Query(7, ge=1, le=30, description="Last N days")):
    """Recent CRITICAL and HIGH CVEs, ranked by exploitation evidence."""
    await vulnintel.FEEDS.ensure()
    end_date = datetime.utcnow()
    window = {"pubStartDate": (end_date - timedelta(days=days)).strftime("%Y-%m-%dT00:00:00.000"),
              "pubEndDate": end_date.strftime("%Y-%m-%dT23:59:59.999")}
    results = {}
    for sev in ("CRITICAL", "HIGH"):
        try:
            data = await _nvd({**window, "cvssV3Severity": sev, "resultsPerPage": 200, "startIndex": 0})
            cves = sorted(_with_priority([parse_cve(i) for i in data.get("vulnerabilities", [])]), key=vulnintel.sort_key)
            results[sev.lower()] = cves[:10]
        except HTTPException:
            results[sev.lower()] = []
    return JSONResponse(content={"critical": results["critical"], "high": results["high"], "days": days,
                                 "feeds": vulnintel.FEEDS.status()})


class PrioritizeRequest(BaseModel):
    text: str


@router.post("/prioritize")
async def prioritize_cves(req: PrioritizeRequest):
    """
    Rank the CVE IDs found in any text (scanner output, advisories, tickets)
    by exploitation evidence. Uses the KEV and EPSS daily snapshots only, so
    thousands of CVEs are ranked without per-CVE network calls. CVSS and SSVC
    need per-CVE NVD lookups and are not included; open a CVE for them.
    """
    if len(req.text) > 500_000:
        raise HTTPException(status_code=413, detail="Text too large (max 500 KB).")
    ids = vulnintel.extract_cve_ids(req.text)
    if not ids:
        raise HTTPException(status_code=400, detail="No CVE IDs (CVE-YYYY-NNNN) found in the text.")
    await vulnintel.FEEDS.ensure()
    items = [{"id": cve, "score": None, "priority": vulnintel.prioritize(cve)} for cve in ids]
    items.sort(key=vulnintel.sort_key)
    return {
        "count": len(items),
        "tiers": {t: sum(1 for i in items if i["priority"]["tier"] == t) for t in vulnintel.TIERS},
        "items": items,
        "not_scored_by_epss": [i["id"] for i in items if not i["priority"]["epss"]],
        "feeds": vulnintel.FEEDS.status(),
        "limitations": "Ranks by KEV and EPSS only; CVSS and CISA SSVC are shown per CVE in its detail view.",
    }


@router.get("/feeds")
async def feed_status():
    """Freshness of the KEV and EPSS snapshots used for prioritisation."""
    await vulnintel.FEEDS.ensure()
    return vulnintel.FEEDS.status()


@router.get("/detail/{cve_id}")
async def get_cve_detail(cve_id: str):
    """Full details for one CVE, with its exploitation-aware priority."""
    cve_id = cve_id.upper().strip()
    if not re.fullmatch(r"CVE-\d{4}-\d{4,7}", cve_id):
        raise HTTPException(status_code=400, detail="Invalid CVE ID format. Use CVE-YYYY-NNNNN")
    await vulnintel.FEEDS.ensure()
    data = await _nvd({"cveId": cve_id}, timeout=15.0)
    vulns = data.get("vulnerabilities", [])
    if not vulns:
        raise HTTPException(status_code=404, detail=f"CVE {cve_id} not found")
    cve = parse_cve(vulns[0])
    cve["priority"] = vulnintel.prioritize(cve_id, cve["cvss"], cve["ssvc"])
    return cve
