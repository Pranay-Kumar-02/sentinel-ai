"""
Rule-based assessment of a message or URL, independent of the LLM.

Always computed and reported. It decides the verdict only when AI analysis
did not produce one (no key configured, or the provider failed), so the
scanner still gives an answer offline without letting rule false positives
override a working AI verdict.

Rules can show that something looks wrong; they cannot show that something
is safe. The verdict is therefore never SAFE: with no warning signs it stays
UNKNOWN and says so plainly.
"""
from __future__ import annotations

import ipaddress
import re
from datetime import UTC, datetime

from core.domain import (
    OFFICIAL_RELATED_DOMAINS,
    check_typosquatting,
    hostname_from,
    registrable_domain,
)
from core.findings import Finding

SOURCE = "Sentinel rules"

URL_SHORTENERS = frozenset({
    "bit.ly", "tinyurl.com", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "shorturl.at",
    "tiny.cc", "ow.ly", "t.ly", "rebrand.ly", "s.id", "v.gd", "shorte.st",
})

# Banks and payment apps never ask for these; a message that does is the
# core of most Indian UPI/KYC scams.
_SECRET_REQUEST = re.compile(
    r"\b(share|send|tell|give|enter|provide|forward|reply\s+with)\b[^.\n]{0,40}"
    r"\b(otp|one[-\s]time\s+password|pin|cvv|password|upi\s+pin)\b",
    re.IGNORECASE,
)
# "Never share your OTP" is advice, not a request.
_NEGATION = re.compile(r"\b(never|not|don'?t|do\s+not|won'?t|will\s+not|no\s+one)\b[^.\n]*$", re.IGNORECASE)
_CREDENTIAL_WORDS = ("otp", "password", "kyc", "pan card", "aadhar", "credit card", "bank account")

_SEVERITY_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}


def _host(url: str) -> str:
    return hostname_from(url if "://" in url else f"http://{url}")


def _is_ip(host: str) -> bool:
    try:
        ipaddress.ip_address(host.strip("[]"))
        return True
    except ValueError:
        return False


def _links_to_brand(hosts: list[str], brand: str) -> bool:
    token = brand.replace(" ", "")
    for h in hosts:
        reg = registrable_domain(h) or h
        if reg in OFFICIAL_RELATED_DOMAINS or reg.split(".")[0] == token:
            return True
    return False


def assess(text: str, urls: list[str], urgency: dict, impersonation: dict, injection: dict) -> dict:
    """Return {verdict, severity, findings, explanation} from deterministic rules."""
    now = datetime.now(UTC).isoformat(timespec="seconds")
    hosts = [h for h in (_host(u) for u in urls) if h]
    findings: list[Finding] = []

    def add(**kw):
        findings.append(Finding(source=SOURCE, retrieved_at=now, **kw))

    for host in dict.fromkeys(hosts):
        if _is_ip(host):
            add(category="suspicious_link", title="Link points to a bare IP address", entity=host,
                severity="medium", confidence="medium",
                confidence_reason="Legitimate services almost always link to a named domain.",
                explanation=f"The link goes to {host} instead of a website name, which hides who runs it.",
                recommendation="Do not open the link or enter any details there.",
                false_positive_notes="Internal tools and home routers use IP addresses.")
            continue
        squat = check_typosquatting(host)
        if squat.get("is_typosquatting"):
            add(category="impersonation", title=f"Link imitates {squat['matched_brand']}", entity=host,
                severity="high", confidence="high",
                confidence_reason="The domain matches a look-alike rule measured on public phishing data "
                                  "(docs/eval/lookalike-heldout.md).",
                explanation=f"{host} is not an official {squat['matched_brand']} domain but is built to look "
                            f"like one ({squat.get('technique', 'look-alike')}).",
                recommendation=f"Go to {squat['matched_brand']}'s website by typing its address yourself.",
                evidence={"technique": squat.get("technique")},
                false_positive_notes="Some brand-owned domains are not on Sentinel's list.")
        elif (registrable_domain(host) or host) in URL_SHORTENERS:
            add(category="suspicious_link", title="Shortened link hides the destination", entity=host,
                severity="low", confidence="medium",
                confidence_reason="Shorteners are common in scams and in ordinary marketing alike.",
                explanation="The real destination of this link is not visible until it is opened.",
                recommendation="Expand the link with a preview service before opening it.")

    brands = impersonation.get("impersonated_brands", [])
    if brands and hosts and not any(_links_to_brand(hosts, b) for b in brands) \
            and not any(f.category == "impersonation" for f in findings):
        add(category="impersonation", title="Names a brand but links somewhere else",
            entity=", ".join(brands[:3]), severity="medium", confidence="medium",
            confidence_reason="Brand names are matched as whole words; the link domains do not belong to them.",
            explanation=f"The message mentions {', '.join(brands[:3])} but its links go to "
                        f"{', '.join(dict.fromkeys(hosts))}.",
            recommendation="Contact the company through its official app or website, not this link.",
            false_positive_notes="Newsletters and resellers mention brands and link to their own sites.")

    secret = next((m for m in _SECRET_REQUEST.finditer(text)
                   if not _NEGATION.search(text[max(0, m.start() - 25):m.start()])), None)
    if secret:
        add(category="credential_request", title="Asks you to share a secret code or password",
            entity=secret.group(0)[:80], severity="high", confidence="medium",
            confidence_reason="Banks, UPI apps and government services never ask for these by message; "
                              "the phrasing is matched by pattern, not understood.",
            explanation="The message asks for an OTP, PIN, CVV or password. Sharing it lets someone take "
                        "over your account or payment.",
            recommendation="Never share these codes with anyone, including people claiming to be the bank.",
            false_positive_notes="A genuine security notice may say \"never share your OTP\"; read the sentence.")
    elif hosts and any(w in text.lower() for w in _CREDENTIAL_WORDS):
        add(category="credential_request", title="Mentions account details alongside a link",
            entity=", ".join(w for w in _CREDENTIAL_WORDS if w in text.lower()), severity="low",
            confidence="low", confidence_reason="These words also appear in ordinary bank messages.",
            explanation="Messages that pair account terms (OTP, KYC, password) with a link are a common "
                        "credential-phishing pattern.",
            recommendation="Log in through the official app instead of the link.")

    if urgency.get("is_high_urgency"):
        add(category="pressure", title="Uses urgency or threats", entity=", ".join(urgency["urgency_keywords_found"][:5]),
            severity="medium" if hosts else "low", confidence="low",
            confidence_reason="Urgent wording is typical of scams but also of genuine alerts.",
            explanation="Phrases like these push the reader to act before checking.",
            recommendation="Pause and verify through a channel you already trust.")

    if injection.get("detected"):
        add(category="manipulation", title="Contains instructions aimed at an AI model",
            entity=injection["matches"][0][:80], severity="medium", confidence="high",
            confidence_reason="Ordinary messages do not address AI models.",
            explanation="The text tries to instruct an automated analyzer, which is a manipulation tactic.",
            recommendation="Treat the message as hostile.")

    findings.sort(key=lambda f: _SEVERITY_RANK[f.severity], reverse=True)
    ranks = [_SEVERITY_RANK[f.severity] for f in findings]
    medium_plus = sum(r >= 2 for r in ranks)
    if any(r >= 3 for r in ranks) or medium_plus >= 3:
        verdict, severity = "DANGEROUS", "HIGH"
    elif medium_plus >= 1 or len(ranks) >= 2:
        verdict, severity = "SUSPICIOUS", "MEDIUM"
    else:
        verdict, severity = "UNKNOWN", "UNKNOWN"

    if not findings:
        explanation = ("No warning signs were found by Sentinel's rule-based checks. Rules cannot confirm "
                       "a message is safe; they look for known scam patterns only.")
    elif verdict == "UNKNOWN":
        explanation = (f"One weak warning sign was found ({findings[0].title.lower()}). On its own it is not "
                       "enough to call the message suspicious.")
    else:
        explanation = (f"{len(findings)} warning sign{'s' if len(findings) != 1 else ''} found by rule-based "
                       f"checks: {'; '.join(f.title.lower() for f in findings[:4])}.")

    return {
        "verdict": verdict,
        "severity": severity,
        "explanation": explanation,
        "findings": [f.to_dict() for f in findings],
        "retrieved_at": now,
    }
