"""
Certificate Transparency look-alike watch.

Every publicly trusted TLS certificate is logged in Certificate Transparency
(CT). A phishing site on paypal-login-secure.com needs a certificate for that
name, so searching CT for names containing a brand finds look-alike domains,
often before they are used.

Pipeline:
  1. Search crt.sh for unexpired certificates whose DNS names contain the brand
     (the only free keyword search over CT names; it can lag and fail, which is
     reported, never hidden).
  2. Group names by registrable domain. Hosting platforms (vercel.app, web.app)
     count as public suffixes, so each customer site is its own entry.
  3. Ownership triage, passive only: a domain served by the same DNS name
     servers as the official domain, parked with a brand-protection registrar,
     or registered through one (RDAP) is likely the brand's own.
  4. The rest is ranked for review: lure words, brand used as a subdomain of an
     unrelated domain, a free automated CA, recently issued.

Everything here is passive: public CT data, DNS and RDAP lookups. Nothing
connects to the look-alike sites themselves.
"""
from __future__ import annotations

import asyncio
import re
import time
from collections import Counter
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

import dns.asyncresolver
import dns.exception
import dns.resolver
import httpx
import tldextract

from core.domain import LURE_WORDS, OFFICIAL_RELATED_DOMAINS
from core.findings import BRAND_PROTECTION_REGISTRARS

CRTSH = "https://crt.sh/"
SEARCH_TTL = 6 * 3600
CRTSH_DEADLINE = 50  # the page's own connection is cut after about two minutes
MAX_DOMAINS = 400
MAX_RDAP = 30
_CACHE: dict[str, tuple[float, list[dict]]] = {}
_CRTSH_SLOTS = asyncio.Semaphore(2)  # be polite to a struggling free service

# Private PSL section on: paypal-login.vercel.app is its own site, not vercel.app.
_EXTRACT = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None, include_psl_private_domains=True)
_EXTRACT_ICANN = tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)

# Name servers that brand-protection registrars use to park defensive registrations.
PARKING_NS = ("markmonitor.com", "cscdns.net", "cscdns.uk", "comlaude-dns.com", "comlaude-dns.net",
              "comlaude-dns.co.uk", "comlaude-dns.eu", "safenames.net")
# Free, automated (ACME) certificate authorities. Most phishing certificates come
# from these, but so do most legitimate sites: a weak signal only.
AUTOMATED_CAS = ("let's encrypt", "zerossl", "google trust services", "cpanel", "buypass", "ssl.com")

_LABEL = re.compile(r"^[a-z0-9][a-z0-9-]{2,61}[a-z0-9]$")


class WatchError(ValueError):
    """Bad input; the message is safe to show."""


class SourceUnavailable(RuntimeError):
    """crt.sh did not answer; the message is safe to show."""


def parse_target(text: str) -> tuple[str, str | None]:
    """'paypal.com' -> ('paypal', 'paypal.com'); 'paypal' -> ('paypal', None)."""
    t = (text or "").strip().lower()
    t = re.sub(r"^[a-z]+://", "", t).split("/")[0].split(":")[0].strip(".")
    if t.startswith("www."):
        t = t[4:]
    if "." in t:
        parts = _EXTRACT_ICANN(t)
        if not parts.domain or not parts.suffix:
            raise WatchError("Enter your domain (paypal.com) or brand name (paypal).")
        label, official = parts.domain, f"{parts.domain}.{parts.suffix}"
    else:
        label, official = t, None
    try:
        label = label.encode("idna").decode("ascii")
    except UnicodeError:
        raise WatchError("That brand name cannot be used in a domain name.") from None
    if not _LABEL.match(label):
        raise WatchError("Use a brand of at least 4 letters or digits. Shorter names match too many unrelated domains.")
    return label, official


# ── Source ──────────────────────────────────────────────────────────────────

async def crtsh_search(label: str, client: httpx.AsyncClient | None = None) -> list[dict]:
    """Unexpired certificates with a DNS name containing `label`. Cached 6 h."""
    hit = _CACHE.get(label)
    if hit and time.monotonic() - hit[0] < SEARCH_TTL:
        return hit[1]
    own = client is None
    client = client or httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=10.0), headers={"User-Agent": "Sentinel-AI"})
    last = "no answer"
    try:
        async with _CRTSH_SLOTS:
            for attempt in range(3):
                try:
                    r = await client.get(CRTSH, params={"dNSName": f"%{label}%", "output": "json", "exclude": "expired"})
                    if r.status_code == 200:
                        rows = r.json()
                        if isinstance(rows, list):
                            if rows:  # an empty answer may be a timed-out query: never cache it
                                _CACHE[label] = (time.monotonic(), rows)
                            if len(_CACHE) > 200:
                                _CACHE.pop(next(iter(_CACHE)))
                            return rows
                    last = f"HTTP {r.status_code}"
                except (httpx.HTTPError, ValueError) as exc:
                    last = type(exc).__name__
                if attempt < 2:
                    await asyncio.sleep(2 * (attempt + 1))
    finally:
        if own:
            await client.aclose()
    raise SourceUnavailable(f"crt.sh did not answer ({last}). It is often overloaded; try again in a few minutes.")


# ── When crt.sh is down ─────────────────────────────────────────────────────
# crt.sh is the only free keyword search over certificates and it is often
# overloaded. Then the likeliest phishing names are looked up in DNS instead.
# That covers fewer names than a certificate search, and the answer says so.
CANDIDATE_WORDS = ("login", "signin", "verify", "secure", "security", "support", "help", "account", "update", "kyc", "pay",
                   "wallet", "refund", "reward", "offer", "care", "customer", "alert", "online", "app")
CANDIDATE_ENDINGS = ("com", "in", "net", "online", "top", "xyz")
PLAIN_ENDINGS = (*CANDIDATE_ENDINGS, "co", "co.in", "org", "info", "site", "shop", "app", "live", "club", "io", "me", "cc")


def candidate_names(label: str, official: str | None) -> list[str]:
    names = [f"{label}.{e}" for e in PLAIN_ENDINGS]
    names += [f"{stem}.{e}" for w in CANDIDATE_WORDS for stem in (f"{label}-{w}", f"{label}{w}", f"{w}-{label}")
              for e in CANDIDATE_ENDINGS]
    return [n for n in dict.fromkeys(names) if n != official]


async def names_in_dns(label: str, official: str | None) -> tuple[dict[str, dict], int]:
    """(sites, names tried): candidate names that exist in DNS now."""
    names = candidate_names(label, official)
    resolver = dns.asyncresolver.Resolver()
    resolver.lifetime = 4.0
    sem = asyncio.Semaphore(48)

    async def look(name: str):
        async with sem:
            return await _ns(resolver, name)
    answers = await asyncio.gather(*(look(n) for n in names))
    found = [n for n, a in zip(names, answers) if isinstance(a, set) or a == "none"]
    if official and found:
        found.insert(0, official)
    return {n: {"site": n, "names": {n}, "cert_ids": set(), "issuers": Counter(), "first_seen": None, "last_seen": None,
                "in_label": True, "subdomain_only": False} for n in found}, len(names)


# ── Matching ────────────────────────────────────────────────────────────────

def _site(name: str) -> tuple[str, str, str]:
    """(site, subdomain, label) for a certificate name; site is '' if unparseable."""
    p = _EXTRACT(name.lstrip("*.").lower())
    if not p.domain or not p.suffix:
        return "", "", ""
    return f"{p.domain}.{p.suffix}", p.subdomain, p.domain


def _boundary_hit(text: str, label: str) -> bool:
    """Brand as a whole word (bounded by start/end, hyphen, dot or digit on both sides), or next to a lure word."""
    for m in re.finditer(re.escape(label), text):
        before, after = text[:m.start()], text[m.end():]
        if (not before or not before[-1].isalpha()) and (not after or not after[0].isalpha()):
            return True
        if any(before.endswith(w) or after.startswith(w) for w in LURE_WORDS):
            return True
    return False


def _lures(names: set[str], label: str) -> list[str]:
    found = set()
    for n in names:
        rest = n.replace(label, " ")
        for w in LURE_WORDS:
            if len(w) >= 4 and w in rest:
                found.add(w)
    return sorted(found)[:6]


def group(rows: list[dict], label: str, official: str | None) -> dict[str, dict]:
    """Certificates grouped by site (registrable domain or hosted site)."""
    sites: dict[str, dict] = {}
    for r in rows:
        for name in str(r.get("name_value", "")).lower().split("\n"):
            name = name.strip()
            if label not in name:
                continue
            site, sub, site_label = _site(name)
            if not site:
                continue
            # Short brands match inside ordinary words (sbin, oladipo): require a boundary.
            if len(label) < 6 and not _boundary_hit(name, label):
                continue
            g = sites.setdefault(site, {"site": site, "names": set(), "cert_ids": set(), "issuers": Counter(),
                                        "first_seen": None, "last_seen": None,
                                        "in_label": label in site_label, "subdomain_only": False})
            g["names"].add(name)
            if label not in site_label:
                g["subdomain_only"] = True
            cid = r.get("id")
            if cid not in g["cert_ids"]:
                g["cert_ids"].add(cid)
                issuer = str(r.get("issuer_name", ""))
                org = re.search(r"O=(\"[^\"]+\"|[^,]+)", issuer)
                g["issuers"][(org.group(1).strip('"') if org else issuer)[:60]] += 1
                nb = str(r.get("not_before", ""))[:10]
                if nb:
                    g["first_seen"] = min(filter(None, [g["first_seen"], nb]))
                    g["last_seen"] = max(filter(None, [g["last_seen"], nb]))
    if len(sites) > MAX_DOMAINS:  # keep the newest
        keep = sorted(sites.values(), key=lambda g: g["last_seen"] or "", reverse=True)[:MAX_DOMAINS]
        sites = {g["site"]: g for g in keep}
    return sites


# ── Ownership (passive) ─────────────────────────────────────────────────────

async def _ns(resolver: dns.asyncresolver.Resolver, domain: str) -> set[str] | str:
    try:
        ans = await resolver.resolve(domain, "NS")
        return {str(a.target).lower().rstrip(".") for a in ans}
    except dns.resolver.NXDOMAIN:
        return "nxdomain"
    except (dns.resolver.NoAnswer, dns.resolver.NoNameservers):
        return "none"
    except (dns.exception.DNSException, OSError):
        return "error"


_BOOTSTRAP: dict = {"at": 0.0, "map": {}}


async def _rdap_base(client: httpx.AsyncClient, tld: str) -> str | None:
    """Registry RDAP server for a TLD, from IANA's bootstrap file (cached 24 h)."""
    if time.monotonic() - _BOOTSTRAP["at"] > 24 * 3600 or not _BOOTSTRAP["map"]:
        r = await client.get("https://data.iana.org/rdap/dns.json")
        r.raise_for_status()
        _BOOTSTRAP["map"] = {t: urls[0] for tlds, urls in r.json().get("services", [])
                             for t in tlds if urls and urls[0].startswith("https://")}
        _BOOTSTRAP["at"] = time.monotonic()
    return _BOOTSTRAP["map"].get(tld)


async def _rdap_registrar(client: httpx.AsyncClient, domain: str) -> str | None:
    """Registrar from the registry's own RDAP server (no rdap.org middleman, whose
    burst limits failed most lookups in testing). None when unavailable."""
    from engines.osint import _rdap_registrar as parse_registrar
    try:
        base = await _rdap_base(client, domain.rsplit(".", 1)[-1])
        if not base:
            return None  # many ccTLDs publish no RDAP
        r = await client.get(base.rstrip("/") + "/domain/" + quote(domain, safe=""))
        if r.status_code != 200 or r.url.scheme != "https":
            return None
        name = parse_registrar(r.json())
        return None if name == "Unknown" else name
    except (httpx.HTTPError, ValueError):
        return None


def _ns_evidence(ns: set[str], official_ns: set[str], label: str, official: str | None) -> str | None:
    if not ns:
        return None
    if official_ns and ns == official_ns:
        return f"Same DNS name servers as {official}"
    if official and any(n == official or n.endswith("." + official) for n in ns):
        return f"DNS hosted on {official}'s own name servers"
    own = [n for n in ns if label in (_EXTRACT_ICANN(n).domain or "")]
    if own and len(own) == len(ns):
        return f"DNS hosted on the brand's own name servers ({sorted(own)[0]})"
    if official_ns and len(ns & official_ns) >= 2:
        return f"Shares DNS name servers with {official}"
    return None


async def triage(sites: dict[str, dict], label: str, official: str | None) -> None:
    """Adds 'status' and 'evidence' to each site. Passive DNS and RDAP only."""
    resolver = dns.asyncresolver.Resolver()
    resolver.lifetime = 5.0
    official_ns: set[str] = set()
    if official:
        got = await _ns(resolver, official)
        official_ns = got if isinstance(got, set) else set()

    sem = asyncio.Semaphore(32)

    async def ns_of(site: str):
        async with sem:
            return site, await _ns(resolver, site)
    ns_map = dict(await asyncio.gather(*(ns_of(s) for s in sites)))

    need_rdap = []
    for site, g in sites.items():
        icann = _EXTRACT_ICANN(site)
        registrable = f"{icann.domain}.{icann.suffix}"
        g["hosted_on"] = registrable if registrable != site else None
        ns = ns_map.get(site)
        g["evidence"] = []
        if site == official:
            g["status"] = "official"
            g["evidence"].append("Your domain")
            continue
        if site in OFFICIAL_RELATED_DOMAINS:
            g["status"] = "owned"
            g["evidence"].append("Listed as brand-owned (registrar verified through RDAP)")
            continue
        if ns == "nxdomain":
            g["status"] = "inactive"
            g["evidence"].append("Domain does not exist in DNS now (expired or taken down)")
            continue
        if isinstance(ns, set):
            ev = _ns_evidence(ns, official_ns, label, official)
            if ev:
                g["status"] = "owned"
                g["evidence"].append(ev)
                continue
            parked = sorted({p for p in PARKING_NS for n in ns if n.endswith(p)})
            if parked:
                g["status"] = "owned"
                g["evidence"].append(f"Parked with a brand-protection registrar ({parked[0]})")
                continue
        g["status"] = "investigate"
        if g["hosted_on"]:
            g["evidence"].append(f"Site on the shared platform {g['hosted_on']}; anyone can create one")
        elif ns in ("none", "error"):
            g["evidence"].append("Name servers could not be read")
        if not g["hosted_on"]:
            need_rdap.append(site)

    # RDAP for the domains left, highest risk first, capped: rdap.org rate-limits bursts.
    need_rdap.sort(key=lambda s: -_risk(sites[s], label)[0])
    rsem = asyncio.Semaphore(4)
    async with httpx.AsyncClient(timeout=10.0, follow_redirects=True, max_redirects=3,
                                 headers={"User-Agent": "Sentinel-AI"}) as client:
        async def rdap(site: str):
            async with rsem:
                return site, await _rdap_registrar(client, site)
        rdap_results = await asyncio.gather(*(rdap(s) for s in need_rdap[:MAX_RDAP]))
    for site, registrar in rdap_results:
        g = sites[site]
        g["registrar"] = registrar
        if registrar and any(b in registrar.lower() for b in BRAND_PROTECTION_REGISTRARS):
            g["status"] = "owned"
            g["evidence"] = [f"Registered through a brand-protection registrar ({registrar})"]


# ── Ranking ─────────────────────────────────────────────────────────────────

def _risk(g: dict, label: str, newest: str | None = None) -> tuple[int, list[str]]:
    score, why = 0, []
    lures = _lures(g["names"], label)
    if lures:
        score += 3
        why.append(f"Lure words next to the brand: {', '.join(lures)}")
    if g["subdomain_only"] and not g["in_label"]:
        score += 2
        why.append(f"Brand used only as a subdomain of {g['site']}")
    if g.get("hosted_on"):
        score += 1
    automated = [i for i in g["issuers"] if any(a in i.lower() for a in AUTOMATED_CAS)]
    if automated:
        score += 1
        why.append(f"Certificate from a free automated CA ({automated[0]})")
    if newest and g["first_seen"]:
        try:
            if datetime.fromisoformat(newest) - datetime.fromisoformat(g["first_seen"]) <= timedelta(days=30):
                score += 1
                why.append(f"First certificate {g['first_seen']}, within 30 days of the newest data")
        except ValueError:
            pass
    return score, why


def _public(g: dict, label: str, newest: str | None) -> dict:
    score, why = _risk(g, label, newest) if g["status"] == "investigate" else (0, [])
    names = sorted(g["names"], key=lambda n: (len(n), n))
    return {
        "site": g["site"], "status": g["status"], "evidence": g["evidence"], "risk_score": score, "signals": why,
        "hosted_on": g.get("hosted_on"), "registrar": g.get("registrar"),
        "names": names[:8], "name_count": len(names), "certificates": len(g["cert_ids"]),
        "issuers": [i for i, _ in g["issuers"].most_common(3)],
        "first_seen": g["first_seen"], "last_seen": g["last_seen"],
        "crtsh_url": f"https://crt.sh/?q={g['site']}",
    }


def summarize(sites: dict[str, dict], label: str, official: str | None, rows: int) -> dict:
    newest = max((g["last_seen"] for g in sites.values() if g["last_seen"]), default=None)
    items = [_public(g, label, newest) for g in sites.values()]
    order = {"investigate": 0, "inactive": 1, "owned": 2, "official": 3}
    items.sort(key=lambda i: (order[i["status"]], -i["risk_score"], -(int((i["last_seen"] or "0").replace("-", "")))))
    counts = Counter(i["status"] for i in items)
    # crt.sh can answer 200 with an empty or partial list when its query times out.
    # The official domain always has live certificates, so its absence means the
    # result is incomplete, not that no look-alikes exist.
    if official:
        complete = official in sites
        completeness = ("complete" if complete else "incomplete")
        completeness_note = (f"Includes certificates for {official}, so the search ran to completion." if complete else
                             f"crt.sh returned no certificates for {official} itself, so this search did not "
                             "complete. Do not read it as \"no look-alikes\"; try again later.")
    else:
        completeness = "unknown" if not items else "partial_check"
        completeness_note = ("crt.sh returned nothing. It sometimes returns an empty list for searches it could not "
                             "finish, so this is not proof that no look-alikes exist. Enter your domain to check."
                             if not items else
                             "Enter your official domain to check that the search completed and to tell your own "
                             "domains apart from look-alikes.")
    return {
        "completeness": completeness, "completeness_note": completeness_note,
        "brand": label, "official_domain": official,
        "certificates_found": rows, "sites": len(items),
        "counts": {k: counts.get(k, 0) for k in ("investigate", "inactive", "owned", "official")},
        "items": items,
        "newest_certificate": newest,
        "source": "crt.sh Certificate Transparency search (Sectigo); DNS and RDAP for ownership",
        "checked_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "limitations": [
            "Finds names that contain the brand exactly. Typo and look-alike-character variants (paypa1) are not "
            "searched here; use Typosquat Watchdog for those.",
            "crt.sh's index can lag weeks behind the CT logs; the newest certificate date above shows how current "
            "this result is.",
            "\"Likely brand-owned\" rests on DNS and registrar evidence, not proof of ownership. "
            "\"Investigate\" means no ownership evidence was found, not that the site is malicious.",
        ],
    }


async def watch(target: str) -> dict:
    label, official = parse_target(target)
    problem = None
    try:
        rows = await asyncio.wait_for(crtsh_search(label), CRTSH_DEADLINE)
    except (SourceUnavailable, TimeoutError) as exc:
        rows, problem = [], exc if isinstance(exc, SourceUnavailable) else SourceUnavailable(
            "crt.sh did not answer in time. It is often overloaded; try again in a few minutes.")
    if not rows:
        sites, tried = await names_in_dns(label, official)
        if sites:
            await triage(sites, label, official)
            result = summarize(sites, label, official, 0)
            result.update(
                completeness="names_only", names_tried=tried,
                completeness_note=(f"The certificate search (crt.sh) is not answering, so Sentinel looked up {tried} likely "
                                   "look-alike names in DNS instead. Names outside that list are not covered. "
                                   "Run it again later for the full search."),
                source="DNS look-up of likely names; DNS and RDAP for ownership")
            return result
        if problem:
            raise problem
    sites = group(rows, label, official)
    await triage(sites, label, official)
    result = summarize(sites, label, official, len(rows))
    if result["completeness"] == "incomplete":
        _CACHE.pop(label, None)  # let "try again later" actually retry
    return result
