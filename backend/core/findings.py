"""
Evidence model: every conclusion Sentinel reports is a Finding.

A finding keeps two questions apart:
  severity   — how serious would the underlying issue be, if it is real?
  confidence — how strongly does the available evidence support it?
"One antivirus engine flagged this site" is potentially serious (severity
medium) but weakly supported (confidence low). Folding both into one number
is how a weak signal turned google.com DANGEROUS.

Confidence is a level with a stated reason, not a percentage: there is no
labelled data yet to calibrate numbers against, so a precise-looking value
would overstate what is known.

Findings are built by deterministic rules from source data. The LLM may
explain them; it never creates them.
"""
from __future__ import annotations

import hashlib
from dataclasses import asdict, dataclass, field
from urllib.parse import quote

SEVERITIES = ("info", "low", "medium", "high", "critical")
CONFIDENCES = ("low", "medium", "high")


@dataclass
class Finding:
    category: str
    title: str
    entity: str
    severity: str
    confidence: str
    confidence_reason: str
    source: str
    retrieved_at: str
    explanation: str
    recommendation: str
    evidence: dict = field(default_factory=dict)
    source_url: str | None = None
    limitations: str = ""
    false_positive_notes: str = ""
    id: str = ""

    def __post_init__(self) -> None:
        if self.severity not in SEVERITIES:
            raise ValueError(f"unknown severity {self.severity!r}")
        if self.confidence not in CONFIDENCES:
            raise ValueError(f"unknown confidence {self.confidence!r}")
        if not self.id:
            key = f"{self.category}|{self.source}|{self.entity}|{self.title}"
            self.id = "F-" + hashlib.sha256(key.encode()).hexdigest()[:12]

    def to_dict(self) -> dict:
        return asdict(self)


# Corporate registrars that register domains for large brands under contract,
# including defensive registrations of their own typos. Phishing kits rarely
# use them; a look-alike domain held here for over a year is far more likely
# to be owned by the brand than by an attacker.
BRAND_PROTECTION_REGISTRARS = ("markmonitor", "csc corporate domains", "corporation service company",
                               "com laude", "safenames",
                               "registrarsec",               # Meta's in-house registrar
                               "godaddy corporate domains")  # GoDaddy's brand-protection service


def likely_defensive_registration(registrar: str | None, age_days: int | None) -> bool:
    name = (registrar or "").lower()
    return (isinstance(age_days, int) and age_days >= 365
            and any(r in name for r in BRAND_PROTECTION_REGISTRARS))


def _vt_link(url: str) -> str:
    # VirusTotal's GUI identifies a URL by the SHA-256 of the URL string.
    return f"https://www.virustotal.com/gui/url/{hashlib.sha256(url.encode()).hexdigest()}"


def build_osint_findings(*, url: str, domain: str, retrieved_at: str, vt: dict, safe_browsing: dict,
                         whois: dict, domain_age: dict, geo: dict, typo: dict,
                         vt_strong_hits: int) -> list[dict]:
    """Turn raw OSINT source results into findings. Sources that are
    unavailable produce no finding; they are reported in `sources`."""
    out: list[Finding] = []

    # ── VirusTotal ─────────────────────────────────────────────────────────
    malicious = vt.get("malicious", 0) if "error" not in vt else 0
    total = vt.get("total_engines") or sum(vt.get(k, 0) for k in ("malicious", "suspicious", "harmless", "undetected"))
    if malicious:
        strong = malicious >= vt_strong_hits
        out.append(Finding(
            category="reputation",
            title=f"{malicious} antivirus engine(s) flag this URL as malicious",
            entity=url,
            severity="high" if strong else "medium",
            confidence="high" if strong else "low",
            confidence_reason=(
                f"{malicious} independent engines agree" if strong else
                f"only {malicious} of {total or 'the'} engines flag it; isolated detections are common on legitimate sites"
            ),
            source="VirusTotal",
            source_url=_vt_link(url),
            retrieved_at=retrieved_at,
            evidence={"malicious": malicious, "suspicious": vt.get("suspicious", 0), "engines": total},
            explanation=(
                "Several security vendors independently classify this URL as malicious."
                if strong else
                "A small number of engines flag this URL. On its own this is a weak signal."
            ),
            recommendation=(
                "Do not open the link or enter information on it." if strong else
                "Treat with caution and look for corroboration from the other checks before acting."
            ),
            limitations="Detections reflect each vendor's last scan; a new site may not be scanned yet.",
            false_positive_notes="Popular sites regularly collect one or two stale or heuristic detections.",
        ))

    # ── Google Safe Browsing ──────────────────────────────────────────────
    if "error" not in safe_browsing and safe_browsing.get("is_dangerous"):
        threats = [t for t in safe_browsing.get("threats", []) if t]
        out.append(Finding(
            category="reputation",
            title="Suspected unsafe by Google Safe Browsing: " + (", ".join(sorted(set(threats))) or "unsafe"),
            entity=url,
            severity="high",
            confidence="high",
            confidence_reason="curated blocklist used by major browsers",
            source="Google Safe Browsing",
            source_url="https://transparencyreport.google.com/safe-browsing/search?url=" + quote(url, safe=""),
            retrieved_at=retrieved_at,
            evidence={"threat_types": threats},
            explanation="Google lists this URL as unsafe; Chrome, Firefox and Safari warn users who open it.",
            recommendation="Do not open the link. If you already entered credentials, change them and enable 2FA.",
            limitations="Advisory provided by Google. Lists lag new campaigns by hours to days, and safe sites can be listed by mistake.",
        ))

    # ── Look-alike domain ──────────────────────────────────────────────────
    if typo.get("is_typosquatting"):
        technique = typo.get("technique", "")
        exact_lookalike = technique.startswith("Look-alike characters")
        registrar = whois.get("registrar") if isinstance(whois.get("registrar"), str) else None
        defensive = likely_defensive_registration(registrar, domain_age.get("age_days"))
        evidence = {"brand": typo.get("matched_brand"), "technique": technique}
        if defensive:
            evidence.update(registrar=registrar, age_days=domain_age.get("age_days"))
        out.append(Finding(
            category="impersonation",
            title=f"Domain imitates '{typo.get('matched_brand')}'",
            entity=domain,
            severity="high",
            confidence="low" if defensive else "high" if exact_lookalike else "medium",
            confidence_reason=(
                f"registered {domain_age.get('age_days')} days ago through {registrar}, a brand-protection "
                "registrar; likely a defensive registration owned by the brand"
                if defensive else
                "the domain reads as the brand name once look-alike characters are normalised"
                if exact_lookalike else
                "the brand name appears in, or is one edit away from, a domain the brand does not own"
            ),
            source="Sentinel look-alike analysis + RDAP" if defensive else "Sentinel look-alike analysis",
            retrieved_at=retrieved_at,
            evidence=evidence,
            explanation=(
                f"{technique}. However, the registration history suggests the brand itself holds this domain "
                "to stop others from using it. Check where it redirects before trusting or blocking it."
                if defensive else
                f"{technique}. Look-alike domains are a standard way to make phishing links look trustworthy."
            ),
            recommendation=f"Reach {typo.get('matched_brand')} only through its official site or app, not this link.",
            limitations="Brand list is limited to well-known brands; smaller or regional brands are not checked.",
            false_positive_notes="Brands own some unusual domains (e.g. CDNs); those listed as official are excluded.",
        ))

    # ── Domain age ────────────────────────────────────────────────────────
    age = domain_age.get("age_days", -1)
    if isinstance(age, int) and 0 <= age < 30:
        very_new = age < 7
        out.append(Finding(
            category="registration",
            title=f"Domain registered {age} day(s) ago",
            entity=domain,
            severity="medium" if very_new else "low",
            confidence="high",
            confidence_reason="registration date from the registry's RDAP record",
            source="RDAP",
            source_url=f"https://rdap.org/domain/{quote(domain, safe='')}",
            retrieved_at=retrieved_at,
            evidence={"registered": whois.get("created"), "age_days": age},
            explanation="Phishing campaigns often use domains registered days before the attack and abandoned soon after.",
            recommendation="Be sceptical of any request for logins, payments or personal data from a new domain.",
            false_positive_notes="New businesses and campaigns also use new domains; age alone is not proof of abuse.",
        ))

    # ── Hosting infrastructure ────────────────────────────────────────────
    if "error" not in geo and geo.get("is_tor"):
        out.append(Finding(
            category="infrastructure",
            title="Server IP is a known Tor exit",
            entity=domain,
            severity="low",
            confidence="high",
            confidence_reason="listed by the Tor Project itself",
            source="Tor Project exit list",
            retrieved_at=retrieved_at,
            evidence={"ip_org": geo.get("org"), "country": geo.get("country")},
            explanation="The address also relays traffic of the Tor network, which hides who is behind it.",
            recommendation="Weigh together with the other findings; not a reason to block on its own.",
            limitations="Only Tor is recognised. Commercial VPNs and proxies are not checked.",
            false_positive_notes="Volunteers run Tor exits on ordinary servers that can also host other sites.",
        ))

    return [f.to_dict() for f in out]


def source_status(name: str, result: dict, retrieved_at: str, *, required_key: bool = False) -> dict:
    """Coverage record for one source: did it run, and when."""
    if result.get("verdict") == "PENDING":
        status = "pending"
    elif "error" in result:
        status = "not_configured" if "not configured" in str(result.get("error")) else "unavailable"
    else:
        status = "ok"
    return {"source": name, "status": status, "retrieved_at": retrieved_at if status == "ok" else None}
