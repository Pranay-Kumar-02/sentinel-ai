"""
Exploitation-aware vulnerability prioritisation.

CVSS says how bad a flaw would be if exploited; it is a poor guide to what
attackers actually use. This module combines four public, free sources and
explains every priority it assigns:

  * CISA KEV   — confirmed exploitation in the wild (+ ransomware use, due date)
  * FIRST EPSS — modelled probability of exploitation in the next 30 days
  * CISA SSVC  — CISA's exploitation / automatable / impact assessment (via NVD)
  * CVSS       — 4.0 when present, else 3.1 / 3.0 / 2.0 (via NVD)

KEV and EPSS are loaded as daily snapshots (one download each per day) and
held in compact sorted arrays, so prioritising thousands of CVEs needs no
per-CVE network calls. If a refresh fails the previous snapshot is kept and
its date is reported, so staleness is visible rather than hidden.

The tier rule is a transparent heuristic modelled on CISA's SSVC deployer
outcomes (Act / Attend / Track*/ Track); it is not a validated predictive
model. backend/eval/evaluate_cve_priority.py measures it against KEV.
"""
from __future__ import annotations

import asyncio
import csv
import gzip
import io
import math
import re
import time
from array import array
from bisect import bisect_left
from datetime import UTC, datetime

import httpx

KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
EPSS_URL = "https://epss.empiricalsecurity.com/epss_scores-current.csv.gz"
REFRESH_SECONDS = 24 * 3600
RETRY_SECONDS = 15 * 60
CVE_RE = re.compile(r"\bCVE-(\d{4})-(\d{4,7})\b", re.IGNORECASE)

# Tier thresholds (documented in docs/SENTINEL_AI_ARCHITECTURE.md).
EPSS_ATTEND = 0.10       # ≥10% modelled chance of exploitation within 30 days
EPSS_PCTL_TRACK = 0.90   # top decile of all scored CVEs

TIERS = ("act", "attend", "track_closely", "track")
TIER_LABEL = {"act": "Act now", "attend": "Attend", "track_closely": "Track closely", "track": "Track"}


def _pct(x: float) -> str:
    """Percent rounded down, so 0.99999 reads 99.9%, never an overstated 100%."""
    return f"{math.floor(x * 1000) / 10:.1f}%"


def cve_key(cve_id: str) -> int | None:
    m = CVE_RE.fullmatch(cve_id.strip())
    return int(m.group(1)) * 10_000_000 + int(m.group(2)) if m else None


def extract_cve_ids(text: str, limit: int = 5000) -> list[str]:
    """Unique CVE IDs in order of appearance (e.g. from scanner output)."""
    seen, out = set(), []
    for year, num in CVE_RE.findall(text or ""):
        cve = f"CVE-{year}-{num}"
        if cve not in seen:
            seen.add(cve)
            out.append(cve)
            if len(out) >= limit:
                break
    return out


# ── Snapshots ─────────────────────────────────────────────────────────────────
class _EpssSnapshot:
    """CVE → (probability, percentile) in sorted parallel arrays (~5 MB for 430k CVEs)."""

    def __init__(self, keys: array, scores: array, pctls: array, score_date: str, model: str):
        self.keys, self.scores, self.pctls = keys, scores, pctls
        self.score_date, self.model = score_date, model

    @classmethod
    def parse(cls, raw_gz: bytes) -> "_EpssSnapshot":
        text = gzip.decompress(raw_gz).decode()
        header = text.split("\n", 1)[0]
        model = re.search(r"model_version:([^,\s]+)", header)
        date = re.search(r"score_date:([^,\s]+)", header)
        rows = []
        for row in csv.reader(io.StringIO(text)):
            if not row or row[0].startswith("#") or row[0] == "cve":
                continue
            key = cve_key(row[0])
            if key is not None:
                rows.append((key, round(float(row[1]) * 1e5), round(float(row[2]) * 1e5)))
        rows.sort()
        return cls(array("Q", (r[0] for r in rows)), array("I", (r[1] for r in rows)),
                   array("I", (r[2] for r in rows)),
                   date.group(1) if date else "unknown", model.group(1) if model else "unknown")

    def get(self, cve_id: str) -> dict | None:
        key = cve_key(cve_id)
        if key is None:
            return None
        i = bisect_left(self.keys, key)
        if i < len(self.keys) and self.keys[i] == key:
            return {"score": self.scores[i] / 1e5, "percentile": self.pctls[i] / 1e5,
                    "date": self.score_date[:10], "model": self.model}
        return None

    def __len__(self):
        return len(self.keys)


class Feeds:
    """Lazily refreshed KEV + EPSS snapshots shared by all requests."""

    def __init__(self):
        self.kev: dict[str, dict] = {}
        self.kev_version: str | None = None
        self.epss: _EpssSnapshot | None = None
        self._next_refresh = 0.0
        self._lock = asyncio.Lock()
        self.errors: dict[str, str] = {}

    async def ensure(self) -> None:
        if time.monotonic() < self._next_refresh:
            return
        async with self._lock:
            if time.monotonic() < self._next_refresh:
                return
            async with httpx.AsyncClient(timeout=60, follow_redirects=True,
                                         headers={"User-Agent": "Sentinel-AI"}) as client:
                kev, epss = await asyncio.gather(client.get(KEV_URL), client.get(EPSS_URL), return_exceptions=True)
            ok = True
            try:
                if isinstance(kev, Exception):
                    raise kev
                kev.raise_for_status()
                data = kev.json()
                self.kev = {v["cveID"].upper(): v for v in data.get("vulnerabilities", [])}
                self.kev_version = data.get("catalogVersion")
                self.errors.pop("kev", None)
            except Exception as exc:  # keep the previous snapshot
                ok = False
                self.errors["kev"] = type(exc).__name__
            try:
                if isinstance(epss, Exception):
                    raise epss
                epss.raise_for_status()
                self.epss = await asyncio.to_thread(_EpssSnapshot.parse, epss.content)
                self.errors.pop("epss", None)
            except Exception as exc:
                ok = False
                self.errors["epss"] = type(exc).__name__
            self._next_refresh = time.monotonic() + (REFRESH_SECONDS if ok else RETRY_SECONDS)

    def status(self) -> dict:
        return {
            "kev": {"catalog_version": self.kev_version, "entries": len(self.kev),
                    "error": self.errors.get("kev"), "source": KEV_URL},
            "epss": {"score_date": self.epss.score_date if self.epss else None,
                     "model": self.epss.model if self.epss else None,
                     "entries": len(self.epss) if self.epss else 0,
                     "error": self.errors.get("epss"), "source": EPSS_URL},
        }


FEEDS = Feeds()


# ── NVD metric parsing ────────────────────────────────────────────────────────
def parse_cvss(metrics: dict) -> dict:
    """Best available CVSS: 4.0, then 3.1, 3.0, 2.0. Prefers the NVD
    ('Primary') entry within a version when several sources scored it."""
    for key, version in (("cvssMetricV40", "4.0"), ("cvssMetricV31", "3.1"),
                         ("cvssMetricV30", "3.0"), ("cvssMetricV2", "2.0")):
        entries = metrics.get(key) or []
        if not entries:
            continue
        m = next((e for e in entries if e.get("type") == "Primary"), entries[0])
        d = m.get("cvssData", {})
        return {
            "score": d.get("baseScore", 0),
            "severity": (d.get("baseSeverity") or m.get("baseSeverity") or "NONE").upper(),
            "vector": d.get("vectorString", ""),
            "version": version,
            "scored_by": "NVD" if m.get("type") == "Primary" else "CNA",
            "attack_vector": d.get("attackVector", d.get("accessVector", "")),
            "attack_complexity": d.get("attackComplexity", d.get("accessComplexity", "")),
            "privileges": d.get("privilegesRequired", ""),
            "user_interaction": d.get("userInteraction", ""),
            "confidentiality": d.get("confidentialityImpact", d.get("vulnConfidentialityImpact", "")),
            "integrity": d.get("integrityImpact", d.get("vulnIntegrityImpact", "")),
            "availability": d.get("availabilityImpact", d.get("vulnAvailabilityImpact", "")),
        }
    return {"score": None, "severity": "NONE", "vector": "", "version": None, "scored_by": None}


def parse_ssvc(metrics: dict) -> dict | None:
    for entry in metrics.get("ssvcV203") or metrics.get("ssvc") or []:
        data = entry.get("ssvcData", {})
        options = {k: v for opt in data.get("options", []) for k, v in opt.items()}
        if options:
            return {"exploitation": options.get("exploitation"), "automatable": options.get("automatable"),
                    "technical_impact": options.get("technicalImpact"),
                    "assessed_at": (data.get("timestamp") or "")[:10], "role": data.get("role")}
    return None


# ── Prioritisation ────────────────────────────────────────────────────────────
def prioritize(cve_id: str, cvss: dict | None = None, ssvc: dict | None = None, feeds: Feeds | None = None) -> dict:
    """Tier + reasons for one CVE. Each reason names its source and date."""
    feeds = feeds or FEEDS
    cve_id = cve_id.upper()
    kev = feeds.kev.get(cve_id)
    epss = feeds.epss.get(cve_id) if feeds.epss else None
    reasons, tier = [], "track"

    def bump(new: str):
        nonlocal tier
        if TIERS.index(new) < TIERS.index(tier):
            tier = new

    if kev:
        bump("act")
        ransomware = (kev.get("knownRansomwareCampaignUse") or "").lower() == "known"
        reasons.append({"source": "CISA KEV", "date": kev.get("dateAdded"),
                        "text": "Exploited in the wild (CISA Known Exploited Vulnerabilities)"
                                + ("; used in ransomware campaigns" if ransomware else "")})
    if ssvc and ssvc.get("exploitation") == "active":
        bump("act")
        reasons.append({"source": "CISA SSVC", "date": ssvc.get("assessed_at"),
                        "text": "CISA assesses exploitation as active"})
    if epss and epss["score"] >= EPSS_ATTEND:
        bump("attend")
        reasons.append({"source": "FIRST EPSS", "date": epss["date"],
                        "text": f"{_pct(epss['score'])} modelled chance of exploitation in the next 30 days"})
    if ssvc and ssvc.get("exploitation") == "poc" and ssvc.get("automatable") == "yes":
        bump("attend")
        reasons.append({"source": "CISA SSVC", "date": ssvc.get("assessed_at"),
                        "text": "Public proof-of-concept exists and exploitation can be automated"})
    score = (cvss or {}).get("score")
    if (score or 0) >= 9.0 and (cvss or {}).get("attack_vector", "").upper() == "NETWORK" \
            and (cvss or {}).get("privileges", "").upper() == "NONE":
        bump("attend")
        reasons.append({"source": f"CVSS {cvss.get('version')}", "date": None,
                        "text": f"Critical ({score}) and exploitable over the network without credentials"})
    if epss and epss["percentile"] >= EPSS_PCTL_TRACK and tier == "track":
        bump("track_closely")
        reasons.append({"source": "FIRST EPSS", "date": epss["date"],
                        "text": f"Higher exploitation likelihood than {_pct(epss['percentile'])} of scored CVEs"})
    if (score or 0) >= 7.0 and tier == "track":
        bump("track_closely")
        reasons.append({"source": f"CVSS {cvss.get('version')}", "date": None, "text": f"High severity ({score})"})
    if not reasons:
        reasons.append({"source": None, "date": None,
                        "text": "No evidence of exploitation and no high-severity score in the sources checked"})

    return {
        "tier": tier,
        "label": TIER_LABEL[tier],
        "reasons": reasons,
        "kev": {"date_added": kev.get("dateAdded"), "due_date": kev.get("dueDate"),
                "required_action": kev.get("requiredAction"),
                "ransomware": kev.get("knownRansomwareCampaignUse"),
                "name": kev.get("vulnerabilityName")} if kev else None,
        "epss": epss,
        "ssvc": ssvc,
        "evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"),
    }


def sort_key(item: dict) -> tuple:
    p = item.get("priority") or {}
    epss = (p.get("epss") or {}).get("score") or 0
    cvss = item.get("score") or 0
    return (TIERS.index(p.get("tier", "track")), -epss, -cvss)
