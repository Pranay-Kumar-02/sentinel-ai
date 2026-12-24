import asyncio
import base64
import copy
import os
import time
from datetime import UTC, datetime

import httpx
from dotenv import load_dotenv

from core.domain import check_typosquatting, hostname_from
from core.netguard import is_public_ip, path_segment, resolve_ips
from core.errors import public_error
from core.findings import build_osint_findings, likely_defensive_registration, source_status

load_dotenv()

VIRUSTOTAL_KEY      = os.getenv("VIRUSTOTAL_API_KEY")
SAFE_BROWSING_KEY   = os.getenv("GOOGLE_SAFE_BROWSING_KEY")

# This many engines calling a URL malicious is a consensus; one or two is
# common for popular, legitimate sites.
VT_STRONG_HITS = 3

# ── Helpers ────────────────────────────────────────────────────────────────────
def extract_domain(url: str) -> str:
    """Extract the hostname from any URL (no scheme, port, path or leading www.)."""
    return hostname_from(url)

async def extract_ip(domain: str) -> str | None:
    """Resolve a domain to its first IPv4 address without blocking the event loop."""
    ips = await resolve_ips(domain)
    ipv4 = [ip for ip in ips if ":" not in ip]
    return (ipv4 or ips or [None])[0]

# ── VirusTotal ─────────────────────────────────────────────────────────────────
VT_API = "https://www.virustotal.com/api/v3"


def _vt_verdict(malicious: int, suspicious: int) -> str:
    return "MALICIOUS" if malicious >= VT_STRONG_HITS else "SUSPICIOUS" if malicious > 0 or suspicious > 2 else "CLEAN"


def _vt_report(url_hash: str, stats: dict, results: dict | None, scanned_at: int | None = None, **extra) -> dict:
    malicious, suspicious = stats.get("malicious", 0), stats.get("suspicious", 0)
    harmless, undetected = stats.get("harmless", 0), stats.get("undetected", 0)
    total = malicious + suspicious + harmless + undetected
    return {
        "malicious":     malicious,
        "suspicious":    suspicious,
        "harmless":      harmless,
        "undetected":    undetected,
        "total_engines": total,
        "threat_score":  round((malicious + suspicious) / total * 100) if total else 0,
        "verdict":       _vt_verdict(malicious, suspicious) if total else "PENDING",
        "flagged": [{"engine": name, "result": r.get("result", ""), "category": r.get("category", "")}
                    for name, r in (results or {}).items() if r.get("category") in ("malicious", "suspicious")][:10],
        "permalink":     f"https://www.virustotal.com/gui/url/{url_hash}",
        "scanned_at":    datetime.fromtimestamp(scanned_at, UTC).isoformat(timespec="seconds") if scanned_at else None,
        **extra,
    }


async def check_virustotal(url: str) -> dict:
    """
    What VirusTotal's engines say about a URL.

    Asks for the report VirusTotal already has first: one request, answered at
    once, and most links people meet are known to it. Before, every check
    submitted a new scan and stopped waiting after 2 seconds, so even
    wikipedia.org came back as "pending". Only an unknown URL is submitted now.
    The free tier allows 4 requests a minute.
    """
    if not VIRUSTOTAL_KEY:
        return {"error": "VirusTotal API key not configured"}
    full = url if "://" in url else f"http://{url}"
    url_id = base64.urlsafe_b64encode(full.encode()).decode().rstrip("=")
    try:
        async with httpx.AsyncClient(timeout=20, headers={"x-apikey": VIRUSTOTAL_KEY}) as client:
            known = await client.get(f"{VT_API}/urls/{url_id}")
            if known.status_code == 200:
                data = known.json().get("data", {})
                a = data.get("attributes", {})
                report = _vt_report(data.get("id", ""), a.get("last_analysis_stats") or {}, a.get("last_analysis_results"),
                                    a.get("last_analysis_date"))
                if report["total_engines"]:
                    return report
            elif known.status_code == 429:
                return {"error": "VirusTotal's free limit (4 checks a minute) is used up; try again in a minute"}

            submit = await client.post(f"{VT_API}/urls", data={"url": full})
            if submit.status_code == 429:
                return {"error": "VirusTotal's free limit (4 checks a minute) is used up; try again in a minute"}
            if submit.status_code != 200:
                return {"error": f"VirusTotal submission failed: {submit.status_code}"}
            analysis_id = submit.json().get("data", {}).get("id", "")
            if not analysis_id:
                return {"error": "No analysis ID returned"}
            url_hash = analysis_id.split("-")[1] if analysis_id.startswith("u-") else ""

            a = {}
            for _ in range(2):  # 1 look-up + 1 submission + 2 polls = the whole minute's allowance
                await asyncio.sleep(4)
                result = await client.get(f"{VT_API}/analyses/{analysis_id}")
                if result.status_code != 200:
                    break
                a = result.json().get("data", {}).get("attributes", {})
                if a.get("status") == "completed":
                    return _vt_report(url_hash, a.get("stats") or {}, a.get("results"), a.get("date"), analysis_id=analysis_id)
            pending = _vt_report(url_hash, a.get("stats") or {}, None, analysis_id=analysis_id)
            return {**pending, "verdict": "PENDING", "threat_score": 0,
                    "note": "VirusTotal scan not yet complete — this is an incomplete result, not a confirmed-clean verdict."}
    except Exception as e:
        return {"error": public_error(e, 'engines/osint.py')}


# ── WHOIS ──────────────────────────────────────────────────────────────────────
def _rdap_registrar(data: dict) -> str:
    """Registrar name from an RDAP response: the 'fn' property of the vCard
    of the entity with the 'registrar' role (RFC 9083 / RFC 7095 jCard).

    FIX: the previous code returned the vCard's first property, the version
    marker ['version', {}, 'text', '4.0'], which crashed the UI when RDAP
    lookups started succeeding."""
    for entity in data.get("entities") or []:
        if "registrar" not in (entity.get("roles") or []):
            continue
        vcard = entity.get("vcardArray") or []
        props = vcard[1] if len(vcard) > 1 and isinstance(vcard[1], list) else []
        for prop in props:
            if isinstance(prop, list) and len(prop) >= 4 and prop[0] == "fn" and isinstance(prop[3], str):
                return prop[3]
    return "Unknown"


async def check_whois(domain: str) -> dict:
    """
    Get WHOIS information for a domain.

    FIX: previously tried WhoisFreaks first, authenticating with the literal
    string "apiKey=free" — not a real credential against their actual API
    (their genuine free tier requires a real key from a real signup). That
    call has been silently failing on every single request, confirmed by
    real testing. RDAP is now primary: it's a free, keyless, standardized
    protocol maintained directly by domain registries — no account, no key,
    no third-party free-tier terms that can change. Structurally the most
    stable option available for this.
    """
    try:
        # rdap.org is a bootstrap service: it answers with a redirect to the
        # registry's own RDAP server (e.g. Verisign for .com). Without
        # following it, every lookup failed. Redirects are capped and must
        # stay on HTTPS.
        async with httpx.AsyncClient(timeout=10, follow_redirects=True, max_redirects=3) as client:
            res = await client.get(f"https://rdap.org/domain/{path_segment(domain)}")
            if res.url.scheme != "https":
                return {"error": "RDAP redirect left HTTPS; lookup refused"}
            if res.status_code == 200:
                data = res.json()
                events = {e["eventAction"]: e["eventDate"] for e in data.get("events", [])}
                return {
                    "registrar":    _rdap_registrar(data),
                    "created":      events.get("registration", "Unknown"),
                    "expires":      events.get("expiration", "Unknown"),
                    "updated":      events.get("last changed", "Unknown"),
                    "status":       data.get("status", []),
                    "name_servers": [ns.get("ldhName", "") for ns in data.get("nameservers", [])],
                    "country":      "Unknown",
                }
        return {"error": "WHOIS/RDAP lookup failed — domain may not support RDAP or does not exist"}
    except Exception as e:
        return {"error": public_error(e, 'engines/osint.py')}


# ── IP GEOLOCATION ─────────────────────────────────────────────────────────────
async def check_ip_geo(ip: str) -> dict:
    """Get geolocation data for an IP address."""
    if not ip:
        return {"error": "No IP provided"}
    if not is_public_ip(ip):
        return {"error": "Not a public IP address; geolocation skipped"}
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(f"http://ip-api.com/json/{ip}?fields=status,country,regionName,city,isp,org,as,proxy,hosting,lat,lon")
            if res.status_code == 200:
                data = res.json()
                if data.get("status") == "success":
                    return {
                        "ip":       ip,
                        "country":  data.get("country", "Unknown"),
                        "region":   data.get("regionName", "Unknown"),
                        "city":     data.get("city", "Unknown"),
                        "isp":      data.get("isp", "Unknown"),
                        "org":      data.get("org", "Unknown"),
                        "is_proxy": data.get("proxy", False),
                        "is_hosting": data.get("hosting", False),
                        "lat":      data.get("lat"),
                        "lon":      data.get("lon"),
                        "risk_flags": []
                            + (["⚠️ VPN/Proxy detected"] if data.get("proxy") else [])
                            + (["⚠️ Hosting/datacenter IP"] if data.get("hosting") else []),
                    }
        return {"error": "IP geolocation failed"}
    except Exception as e:
        return {"error": public_error(e, 'engines/osint.py')}


# ── GOOGLE SAFE BROWSING ───────────────────────────────────────────────────────
async def check_safe_browsing(url: str) -> dict:
    """Check URL against Google Safe Browsing API."""
    if not SAFE_BROWSING_KEY:
        return {"error": "Safe Browsing API key not configured"}
    try:
        payload = {
            "client": {"clientId": "sentinel-ai", "clientVersion": "1.0.0"},
            "threatInfo": {
                "threatTypes":      ["MALWARE", "SOCIAL_ENGINEERING", "UNWANTED_SOFTWARE", "POTENTIALLY_HARMFUL_APPLICATION"],
                "platformTypes":    ["ANY_PLATFORM"],
                "threatEntryTypes": ["URL"],
                "threatEntries":    [{"url": url}]
            }
        }
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.post(
                "https://safebrowsing.googleapis.com/v4/threatMatches:find",
                headers={"X-Goog-Api-Key": SAFE_BROWSING_KEY},  # key kept out of URLs and logs
                json=payload
            )
            if res.status_code == 200:
                data    = res.json()
                matches = data.get("matches", [])
                return {
                    "is_dangerous": len(matches) > 0,
                    "threats":      [m.get("threatType", "") for m in matches],
                    "verdict":      "DANGEROUS" if matches else "CLEAN",
                    "details":      matches,
                }
        return {"error": "Safe Browsing check failed"}
    except Exception as e:
        return {"error": public_error(e, 'engines/osint.py')}


# ── DOMAIN AGE CHECK ───────────────────────────────────────────────────────────
def _parse_registration_date(value: str):
    """Parse a registration date. RDAP (RFC 9083) uses RFC 3339 timestamps
    such as '1997-09-15T04:00:00Z'; some registries return a bare date or
    the WHOIS style '15-Sep-1997'. Returns an aware UTC datetime or None."""
    from datetime import UTC, datetime
    text = (value or "").strip()
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00").replace("z", "+00:00"))
    except ValueError:
        try:
            parsed = datetime.strptime(text, "%d-%b-%Y")
        except ValueError:
            return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


def calculate_domain_age(created_date: str) -> dict:
    """Calculate how old a domain is — new domains are red flags.

    FIX: the previous parser cut timestamps to 19 characters and then
    required a trailing 'Z', so every RDAP timestamp failed to parse and
    domain age was always reported as unavailable."""
    from datetime import UTC, datetime
    created = _parse_registration_date(created_date)
    if created is None:
        return {"age_days": -1, "age_text": "Unknown", "is_new": False, "risk": "Unknown"}
    age_days = max(0, (datetime.now(UTC) - created).days)
    return {
        "created_date": created_date,
        "age_days":     age_days,
        "age_text":     f"{age_days // 365} years, {(age_days % 365) // 30} months" if age_days > 30 else f"{age_days} days",
        "is_new":       age_days < 30,
        "is_very_new":  age_days < 7,
        "risk":         "🔴 VERY NEW — High risk" if age_days < 7
                        else "🟠 NEW — Moderate risk" if age_days < 30
                        else "🟡 RECENT" if age_days < 180
                        else "🟢 ESTABLISHED",
    }


# ── TYPOSQUATTING ─────────────────────────────────────────────────────────────
# Implemented in core/domain.py (Public Suffix List + look-alike folding).


# ── MASTER OSINT FUNCTION ──────────────────────────────────────────────────────
# Total number of independent signal sources this function can draw on. Used
# to compute `confidence` below — how much of the full picture we actually
# got, not just what the score happened to add up to.

# ── Result cache ───────────────────────────────────────────────────────────────
# Repeated scans of the same URL (common: a user re-runs a scan, or several
# features scan the same link) reuse the result instead of spending
# VirusTotal's 4-requests-per-minute free quota again. In memory, per instance.
OSINT_CACHE_TTL = int(os.getenv("OSINT_CACHE_TTL", "600"))
OSINT_CACHE_MAX = 512
_cache: dict[str, tuple[float, dict]] = {}


def _cache_get(key: str) -> dict | None:
    hit = _cache.get(key)
    if hit and hit[0] > time.monotonic():
        return copy.deepcopy(hit[1])
    _cache.pop(key, None)
    return None


def _cache_put(key: str, value: dict) -> None:
    if OSINT_CACHE_TTL <= 0:
        return
    if len(_cache) >= OSINT_CACHE_MAX:
        now = time.monotonic()
        for k in [k for k, (exp, _) in _cache.items() if exp <= now]:
            del _cache[k]
        while len(_cache) >= OSINT_CACHE_MAX:
            del _cache[next(iter(_cache))]  # oldest insertion first
    _cache[key] = (time.monotonic() + OSINT_CACHE_TTL, copy.deepcopy(value))


def _cacheable(result: dict) -> bool:
    """Cache only settled results: no pending scan and no transient failure."""
    if result["virustotal"].get("verdict") == "PENDING":
        return False
    for part in ("virustotal", "whois", "safe_browsing", "ip_geolocation"):
        err = result[part].get("error") if isinstance(result[part], dict) else None
        if err and "not configured" not in err and "Not a public IP" not in err:
            return False
    return True


async def _guard(coro, name: str):
    """Turn an unexpected exception from one check into an error entry,
    so one failing source never takes down the whole scan."""
    try:
        return await coro
    except Exception as e:  # noqa: BLE001 - each check is optional
        return {"error": public_error(e, f"osint {name}")}


TOTAL_POSSIBLE_CHECKS = 5  # VirusTotal, Safe Browsing, typosquatting, domain age, IP geolocation


async def run_osint(url: str) -> dict:
    """
    Run complete OSINT investigation on a URL/domain.
    This is the main function called by the API.

    FIX: previously, if VIRUSTOTAL_API_KEY or GOOGLE_SAFE_BROWSING_KEY weren't
    configured (or a check errored for any reason), that check silently
    contributed zero risk — identical to "checked and found clean." A
    genuinely malicious URL could score artificially low with zero
    indication that a signal source never actually ran. This version tracks
    which checks succeeded vs. were unavailable, returns a real `confidence`
    score reflecting how much of the full picture was actually gathered, and
    lists unavailable checks explicitly in risk_flags so it's never silently
    mistaken for "verified clean."
    """
    cache_key = url.strip()
    cached = _cache_get(cache_key)
    if cached is not None:
        cached["cached"] = True  # retrieved_at still shows when the data was fetched
        return cached

    domain = extract_domain(url)

    async def ip_and_geo():
        ip = await extract_ip(domain)
        return ip, await check_ip_geo(ip)

    # The checks are independent network calls, so run them together.
    # Total time is the slowest check instead of the sum of all of them.
    vt_result, whois_result, sb_result, ip_geo = await asyncio.gather(
        _guard(check_virustotal(url), "virustotal"),
        _guard(check_whois(domain), "whois"),
        _guard(check_safe_browsing(url), "safe_browsing"),
        _guard(ip_and_geo(), "ip_geo"),
    )
    ip, geo_result = ip_geo if isinstance(ip_geo, tuple) else (None, ip_geo)
    retrieved_at = datetime.now(UTC).isoformat(timespec="seconds")
    typo_result = check_typosquatting(domain)

    # Domain age from WHOIS
    age_result = {}
    if whois_result.get("created") and whois_result["created"] != "Unknown":
        age_result = calculate_domain_age(whois_result["created"])

    # Calculate overall OSINT risk score
    risk_score = 0
    risk_flags = []
    checks_run = 0
    checks_unavailable = []

    # ── VirusTotal ──────────────────────────────────────────────────────
    vt_pending = vt_result.get("verdict") == "PENDING"
    if "error" in vt_result or vt_pending:
        checks_unavailable.append("VirusTotal (scan pending)" if vt_pending else "VirusTotal")
    else:
        checks_run += 1
        malicious = vt_result.get("malicious", 0)
        if malicious >= VT_STRONG_HITS:
            risk_score += 40
            risk_flags.append(f"🔴 VirusTotal: {malicious} engines flagged as malicious")
        elif malicious > 0:
            # One or two engines flagging a URL is common for popular,
            # legitimate sites. It used to add the full +40, which together
            # with a hosting IP (+10) put google.com at DANGEROUS.
            risk_score += 10
            risk_flags.append(f"🟡 VirusTotal: {malicious} engine(s) flagged as malicious (weak signal on its own)")
        if vt_result.get("suspicious", 0) > 2:
            risk_score += 20
            risk_flags.append(f"🟠 VirusTotal: {vt_result['suspicious']} engines flagged as suspicious")

    # ── Google Safe Browsing ────────────────────────────────────────────
    if "error" in sb_result:
        checks_unavailable.append("Google Safe Browsing")
    else:
        checks_run += 1
        if sb_result.get("is_dangerous"):
            risk_score += 40
            risk_flags.append(f"🔴 Google Safe Browsing: {', '.join(sb_result.get('threats', []))}")

    # ── Typosquatting — always runs, no API key required ────────────────
    checks_run += 1
    if typo_result.get("is_typosquatting"):
        registrar = whois_result.get("registrar") if isinstance(whois_result.get("registrar"), str) else None
        if likely_defensive_registration(registrar, age_result.get("age_days")):
            risk_score += 10
            risk_flags.append(f"🟡 Look-alike of '{typo_result.get('matched_brand')}', but held by brand-protection registrar {registrar} for {age_result.get('age_days')} days (likely defensive)")
        else:
            risk_score += 30
            risk_flags.append(f"🔴 Typosquatting: Impersonating '{typo_result.get('matched_brand')}'")

    # ── Domain age — depends on WHOIS having returned a real creation date ──
    if age_result.get("age_days", -1) >= 0:
        checks_run += 1
        if age_result.get("is_very_new"):
            risk_score += 25
            risk_flags.append(f"🔴 Domain is only {age_result.get('age_days')} days old")
        elif age_result.get("is_new"):
            risk_score += 15
            risk_flags.append(f"🟠 Domain registered recently ({age_result.get('age_text')})")
    else:
        checks_unavailable.append("Domain age (WHOIS)")

    # ── IP geolocation ───────────────────────────────────────────────────
    if "error" in geo_result:
        checks_unavailable.append("IP geolocation")
    else:
        checks_run += 1
        if geo_result.get("is_proxy"):
            risk_score += 15
            risk_flags.append("🟠 IP is behind VPN/Proxy")
        if geo_result.get("is_hosting"):
            risk_score += 10
            risk_flags.append("🟡 IP is a hosting/datacenter IP")

    risk_score = min(risk_score, 100)

    # Confidence reflects how many of the possible signal sources actually
    # ran — NOT how high the risk score is. A SAFE verdict built on 1/5
    # checks is a very different claim than a SAFE verdict built on 5/5.
    confidence = round((checks_run / TOTAL_POSSIBLE_CHECKS) * 100)

    if checks_unavailable:
        risk_flags.append(
            f"⚪ Unavailable checks (not counted toward score, confidence reduced): {', '.join(checks_unavailable)}"
        )

    overall_verdict = (
        "CRITICAL"   if risk_score >= 70 else
        "DANGEROUS"  if risk_score >= 50 else
        "SUSPICIOUS" if risk_score >= 25 else
        "SAFE"
    )
    if overall_verdict == "SAFE" and not ip:
        # Nothing answered at this address, so there was nothing to check.
        overall_verdict = "UNKNOWN"
        risk_flags.append("⚪ The address did not resolve: the site is down, taken away or mistyped")

    result = {
        "domain":              domain,
        "ip":                  ip,
        "url_analyzed":        url,
        "virustotal":          vt_result,
        "whois":               whois_result,
        "ip_geolocation":      geo_result,
        "safe_browsing":       sb_result,
        "typosquatting":       typo_result,
        "domain_age":          age_result,
        "risk_score":          risk_score,
        "risk_flags":          risk_flags,
        "overall_verdict":     overall_verdict,
        "confidence":          confidence,
        "checks_run":          checks_run,
        "checks_unavailable":  checks_unavailable,
        # Evidence model (core/findings.py): each conclusion with its source,
        # time, and separate severity and confidence. Additive: the fields
        # above are unchanged for existing clients.
        "retrieved_at":        retrieved_at,
        "cached":              False,
        "findings":            build_osint_findings(
            url=url, domain=domain, retrieved_at=retrieved_at, vt=vt_result,
            safe_browsing=sb_result, whois=whois_result, domain_age=age_result,
            geo=geo_result, typo=typo_result, vt_strong_hits=VT_STRONG_HITS,
        ),
        "sources": [
            source_status("VirusTotal", vt_result, retrieved_at),
            source_status("Google Safe Browsing", sb_result, retrieved_at),
            source_status("RDAP (registration)", whois_result, retrieved_at),
            source_status("ip-api.com (hosting)", geo_result, retrieved_at),
            {"source": "Sentinel look-alike analysis", "status": "ok", "retrieved_at": retrieved_at},
        ],
    }
    if _cacheable(result):
        _cache_put(cache_key, result)
    return result