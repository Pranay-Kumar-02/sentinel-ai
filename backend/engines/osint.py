import httpx
import os
import re
import asyncio
import copy
import time
from dotenv import load_dotenv

from core.domain import check_typosquatting, hostname_from
from core.netguard import is_public_ip, path_segment, resolve_ips
from core.errors import public_error

load_dotenv()

VIRUSTOTAL_KEY      = os.getenv("VIRUSTOTAL_API_KEY")
SAFE_BROWSING_KEY   = os.getenv("GOOGLE_SAFE_BROWSING_KEY")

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
async def check_virustotal(url: str) -> dict:
    """Scan URL against 70+ antivirus engines via VirusTotal."""
    if not VIRUSTOTAL_KEY:
        return {"error": "VirusTotal API key not configured"}
    try:
        headers = {"x-apikey": VIRUSTOTAL_KEY}

        async with httpx.AsyncClient(timeout=30) as client:
            submit = await client.post(
                "https://www.virustotal.com/api/v3/urls",
                headers=headers,
                data={"url": url}
            )
            if submit.status_code != 200:
                return {"error": f"VirusTotal submission failed: {submit.status_code}"}

            analysis_id = submit.json().get("data", {}).get("id", "")
            if not analysis_id:
                return {"error": "No analysis ID returned"}

            # FIX: VirusTotal scans run asynchronously. A freshly-submitted
            # URL (exactly the kind of brand-new phishing domain we most
            # need this check for) is often still "queued" the instant we
            # ask for results, returning 0 engines reported. This was
            # previously reported as verdict "CLEAN" — identical to a
            # genuinely scanned, confirmed-safe result. Now we poll briefly
            # for real completion (capped at 2 total GET requests, on top of
            # the 1 POST — VirusTotal's free tier allows only 4 requests per
            # minute, so this stays safely within budget even when checking
            # multiple URLs in one /fullscan call). If still incomplete
            # after that, we say so explicitly instead of mislabeling it.
            status = None
            data = {}
            max_polls = 2
            for attempt in range(max_polls):
                result = await client.get(
                    f"https://www.virustotal.com/api/v3/analyses/{analysis_id}",
                    headers=headers
                )
                if result.status_code != 200:
                    return {"error": f"VirusTotal result fetch failed: {result.status_code}"}
                data = result.json()
                status = data.get("data", {}).get("attributes", {}).get("status")
                if status == "completed":
                    break
                if attempt < max_polls - 1:
                    await asyncio.sleep(2)

            stats  = data.get("data", {}).get("attributes", {}).get("stats", {})
            malicious   = stats.get("malicious", 0)
            suspicious  = stats.get("suspicious", 0)
            harmless    = stats.get("harmless", 0)
            undetected  = stats.get("undetected", 0)
            total       = malicious + suspicious + harmless + undetected

            if status != "completed" or total == 0:
                return {
                    "malicious": malicious,
                    "suspicious": suspicious,
                    "harmless": harmless,
                    "undetected": undetected,
                    "total_engines": total,
                    "threat_score": 0,
                    "verdict": "PENDING",
                    "analysis_id": analysis_id,
                    "note": "VirusTotal scan not yet complete — this is an incomplete result, not a confirmed-clean verdict.",
                }

            return {
                "malicious":   malicious,
                "suspicious":  suspicious,
                "harmless":    harmless,
                "undetected":  undetected,
                "total_engines": total,
                "threat_score": round((malicious + suspicious) / total * 100) if total > 0 else 0,
                "verdict": "MALICIOUS" if malicious > 2 else "SUSPICIOUS" if malicious > 0 or suspicious > 2 else "CLEAN",
                "analysis_id": analysis_id,
            }
    except Exception as e:
        return {"error": public_error(e, 'engines/osint.py')}


# ── WHOIS ──────────────────────────────────────────────────────────────────────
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
        async with httpx.AsyncClient(timeout=10) as client:
            res = await client.get(f"https://rdap.org/domain/{path_segment(domain)}")
            if res.status_code == 200:
                data = res.json()
                events = {e["eventAction"]: e["eventDate"] for e in data.get("events", [])}
                return {
                    "registrar":    next((e.get("vcardArray", [[]])[1] for e in data.get("entities", []) if "registrar" in e.get("roles", [])), [{}])[0] if data.get("entities") else "Unknown",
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
def calculate_domain_age(created_date: str) -> dict:
    """Calculate how old a domain is — new domains are red flags."""
    from datetime import datetime
    try:
        for fmt in ["%Y-%m-%dT%H:%M:%SZ", "%Y-%m-%d", "%d-%b-%Y", "%Y-%m-%dT%H:%M:%S.%fZ"]:
            try:
                created = datetime.strptime(created_date[:19], fmt[:len(created_date[:19])])
                age_days = (datetime.now() - created).days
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
            except:
                continue
        return {"age_days": -1, "age_text": "Unknown", "is_new": False, "risk": "Unknown"}
    except:
        return {"age_days": -1, "age_text": "Unknown", "is_new": False, "risk": "Unknown"}


# ── TYPOSQUATTING ─────────────────────────────────────────────────────────────
# Implemented in core/domain.py (Public Suffix List + look-alike folding).


# ── MASTER OSINT FUNCTION ──────────────────────────────────────────────────────
# Total number of independent signal sources this function can draw on. Used
# to compute `confidence` below — how much of the full picture we actually
# got, not just what the score happened to add up to.
# Matches check_virustotal's own MALICIOUS verdict (more than 2 engines).
VT_STRONG_HITS = 3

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
    }
    if _cacheable(result):
        _cache_put(cache_key, result)
    return result