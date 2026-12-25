# ─────────────────────────────────────────────────────────────────────────────
# SENTINEL AI — Threat Feed Engine (Phase 5, v2)
# Pulls REAL malicious URL data from URLhaus (abuse.ch) — replaces the old
# frontend-side random data generator entirely. Every item served here is a
# genuine indicator of compromise, not simulated.
#
# v2 fixes a race condition: multiple frontend components (LiveFeed, ThreatMap,
# ThreatTicker) each poll this endpoint independently. If they all hit a cold
# cache at the same moment, they'd previously each fire a separate concurrent
# request to URLhaus — which abuse.ch can reject as a duplicate burst, causing
# 500 errors. An asyncio.Lock now ensures only ONE real upstream fetch happens
# at a time; everyone else waits and reads the freshly-populated cache.
#
# It also fixes a related bug: different components request different `limit`
# values. The cache now always fetches a fixed, larger batch internally and
# slices per-request, so no caller silently gets fewer real items just because
# it wasn't first to populate the cache.
#
# Setup required:
#   1. Get a free Auth-Key at https://auth.abuse.ch/
#   2. Add to backend/.env:  URLHAUS_AUTH_KEY=your_key_here
#
# Honesty note on enrichment fields:
#   URLhaus does NOT tag individual URLs with a specific MITRE technique or
#   target sector. The `mitre` field below is a best-effort category mapping
#   based on the reported threat type/tags — a general classification, not a
#   verified per-indicator attribution. `sector` is left "Unclassified" rather
#   than guessed, to avoid presenting fabricated data as fact.
# ─────────────────────────────────────────────────────────────────────────────

import os
import re
import time
import asyncio
from typing import Optional
from datetime import datetime, timezone

import httpx
from dotenv import load_dotenv

from core import geo
from engines.osint import extract_ip

load_dotenv()

URLHAUS_AUTH_KEY   = os.getenv("URLHAUS_AUTH_KEY")
URLHAUS_RECENT_URL = "https://urlhaus-api.abuse.ch/v1/urls/recent/"

# abuse.ch fair-use policy: do not poll more often than every 5 minutes
CACHE_TTL_SECONDS = 5 * 60

# Always fetch this many from URLhaus internally. Each new address costs one
# of about 1,000 free location lookups a day.
FETCH_LIMIT = 25

_cache = {
    "items": [],
    "fetched_at": 0.0,
}

# Ensures only one real upstream request runs at a time, even if several
# frontend components poll concurrently against a cold cache.
_fetch_lock = asyncio.Lock()

# Reported hosts are often already dead, and their DNS can hang. Give up on the
# location rather than hold back the whole feed.
DNS_TIMEOUT_SECONDS = 5

IP_RE = re.compile(r"^\d{1,3}(\.\d{1,3}){3}$")


# Lookups at once, so that a cold start does not arrive as one burst.
_geo_slots = asyncio.Semaphore(6)

# ── Heuristic category → likely MITRE technique (see honesty note above) ──────
THREAT_TYPE_TO_MITRE = {
    "malware_download": "T1105",  # Ingress Tool Transfer
    "botnet_cc":         "T1071", # Application Layer Protocol (C2)
    "phishing":           "T1566", # Phishing
}
TAG_TO_MITRE = {
    "ransomware": "T1486",
    "phishing":   "T1566",
    "emotet":     "T1204",
    "heodo":      "T1204",
    "loader":     "T1105",
    "rat":        "T1219",
}


def _classify_severity(record: dict) -> str:
    """Derive severity from real URLhaus status + blacklist presence."""
    status = record.get("url_status", "")
    blacklists = record.get("blacklists", {}) or {}
    is_listed = any(v not in (None, "not listed") for v in blacklists.values())

    if status == "online" and is_listed:
        return "CRITICAL"
    if status == "online":
        return "HIGH"
    if is_listed:
        return "MEDIUM"
    return "LOW"


def _classify_type(record: dict) -> str:
    tags = record.get("tags") or []
    threat = record.get("threat", "malware_download")
    if tags:
        return tags[0].replace("_", " ").title()
    return threat.replace("_", " ").title()


def _likely_mitre(record: dict) -> Optional[str]:
    tags = [t.lower() for t in (record.get("tags") or [])]
    for tag in tags:
        if tag in TAG_TO_MITRE:
            return TAG_TO_MITRE[tag]
    return THREAT_TYPE_TO_MITRE.get(record.get("threat", ""), None)


def _confidence(record: dict) -> int:
    """Confidence based on real signal strength — active status + blacklist hits."""
    status = record.get("url_status", "")
    blacklists = record.get("blacklists", {}) or {}
    is_listed = any(v not in (None, "not listed") for v in blacklists.values())
    score = 70
    if status == "online":
        score += 15
    if is_listed:
        score += 10
    return min(score, 99)


async def _resolve(host: str) -> Optional[str]:
    """The host's IP address, or None if it does not resolve in time."""
    if IP_RE.match(host):
        return host
    try:
        return await asyncio.wait_for(extract_ip(host), DNS_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        return None


async def _geo_lookup(host: str, client: httpx.AsyncClient) -> dict:
    """Resolve host to IP + country code + lat/lon (for map/globe plotting)."""
    ip = await _resolve(host)
    if not ip:
        return {"ip": None, "country_code": None, "country": "Unknown", "lat": None, "lon": None}

    async with _geo_slots:
        place = await geo.locate(ip, client) or {}
    return {"ip": ip, "country_code": place.get("country_code"), "country": place.get("country", "Unknown"),
            "lat": place.get("lat"), "lon": place.get("lon")}


async def _transform(record: dict, client: httpx.AsyncClient) -> dict:
    """Convert a raw URLhaus record into Sentinel's ThreatItem shape."""
    host = record.get("host", "")
    place = await _geo_lookup(host, client)
    severity = _classify_severity(record)
    type_label = _classify_type(record)

    return {
        "id": record.get("id") or f"urlhaus-{host}-{record.get('date_added','')}",
        "timestamp": record.get("date_added", datetime.now(timezone.utc).isoformat()),
        "severity": severity,
        "type": type_label,
        "domain": host if not IP_RE.match(host) else None,
        "ip": place["ip"],
        "country": place["country_code"] or "Unknown",
        "lat": place["lat"],
        "lon": place["lon"],
        "mitre": _likely_mitre(record),
        "sector": "Unclassified",
        "confidence": _confidence(record),
        "ioc": host,
        "iocType": "ip" if IP_RE.match(host) else "domain",
        "description": f"{type_label} — {host} (status: {record.get('url_status', 'unknown')})",
        "source": "URLhaus (abuse.ch)",
        "reference": record.get("urlhaus_reference"),
        "isNew": True,
    }


async def _refresh_cache() -> None:
    """Actually hit URLhaus and repopulate the cache. Caller must hold the lock."""
    if not URLHAUS_AUTH_KEY:
        raise RuntimeError(
            "URLHAUS_AUTH_KEY not configured. Get a free key at "
            "https://auth.abuse.ch/ and add it to backend/.env"
        )

    headers = {"Auth-Key": URLHAUS_AUTH_KEY}

    async with httpx.AsyncClient(timeout=20) as client:
        res = await client.get(f"{URLHAUS_RECENT_URL}limit/{FETCH_LIMIT}/", headers=headers)

    if res.status_code != 200:
        raise RuntimeError(f"URLhaus API request failed: HTTP {res.status_code}")

    data = res.json()
    if data.get("query_status") != "ok":
        raise RuntimeError(f"URLhaus query failed: {data.get('query_status')}")

    records = data.get("urls", [])[:FETCH_LIMIT]
    # Run all transforms concurrently, sharing ONE httpx client/connection
    # pool across the whole batch (instead of spinning up a new client per
    # geo lookup, which is wasteful and slower). _geo_slots limits how many
    # location lookups run at once.
    async with httpx.AsyncClient(timeout=8) as geo_client:
        items = await asyncio.gather(*(_transform(r, geo_client) for r in records))
    items = list(items)
    items.sort(key=lambda x: x["timestamp"], reverse=True)

    _cache["items"] = items
    _cache["fetched_at"] = time.time()


async def fetch_recent_threats(limit: int = 30) -> list:
    """
    Fetch and transform recent REAL threats from URLhaus.
    Cached for CACHE_TTL_SECONDS to respect abuse.ch's fair-use policy.
    Safe under concurrent calls — only one real upstream request ever runs
    at a time; concurrent callers wait for it and share the result.
    """
    now = time.time()
    if _cache["items"] and (now - _cache["fetched_at"]) < CACHE_TTL_SECONDS:
        return _cache["items"][:limit]

    async with _fetch_lock:
        # Re-check after acquiring the lock — another request may have
        # already refreshed the cache while we were waiting for our turn.
        now = time.time()
        if _cache["items"] and (now - _cache["fetched_at"]) < CACHE_TTL_SECONDS:
            return _cache["items"][:limit]

        await _refresh_cache()

    return _cache["items"][:limit]