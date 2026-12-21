"""Detection logic tests: verdict escalation, LLM output parsing, typosquatting."""
import pytest

from core.llm import parse_llm_response
from engines.osint import check_typosquatting, extract_domain
from main import escalate_verdict


# ── Verdict escalation ─────────────────────────────────────────────────────
@pytest.mark.parametrize("current, candidates, expected", [
    ("SAFE", ["SUSPICIOUS"], "SUSPICIOUS"),
    ("UNKNOWN", ["SUSPICIOUS"], "SUSPICIOUS"),
    ("DANGEROUS", ["SAFE", "SUSPICIOUS"], "DANGEROUS"),   # never downgrades
    ("SUSPICIOUS", ["CRITICAL", "SAFE"], "CRITICAL"),
    ("SAFE", [], "SAFE"),
])
def test_escalate_verdict(current, candidates, expected):
    assert escalate_verdict(current, candidates) == expected


# ── LLM response parsing ───────────────────────────────────────────────────
WELL_FORMED = """VERDICT: DANGEROUS
CONFIDENCE: 92%
ATTACK_TYPE: Phishing / Credential Harvesting
SEVERITY: HIGH

EXPLANATION:
The message impersonates a bank and pushes urgency.

TECHNICAL_ANALYSIS:
Lookalike domain.

MITRE_ATTACK:
T1566.002

INDICATORS_OF_COMPROMISE:
http://paypa1-verify.example

RECOMMENDED_ACTIONS:
Do not click.

EDUCATIONAL_NOTE:
Check the sender."""


def test_parse_well_formed_response():
    r = parse_llm_response(WELL_FORMED)
    assert r["verdict"] == "DANGEROUS"
    assert r["confidence"] == 92
    assert r["severity"] == "HIGH"
    assert "impersonates a bank" in r["explanation"]


def test_parse_recovers_verdict_from_unstructured_text():
    r = parse_llm_response("I think this is clearly SUSPICIOUS, confidence 60%")
    assert r["verdict"] == "SUSPICIOUS"
    assert r["confidence"] == 60


# ── Typosquatting ──────────────────────────────────────────────────────────
@pytest.mark.parametrize("url, brand", [
    ("http://paypa1.com", "paypal"),                       # digit for letter
    ("https://xn--pypal-4ve.com", "paypal"),               # Cyrillic а (punycode)
    ("https://g00gle.com", "google"),
    ("https://rnicrosoft.com", "microsoft"),               # rn looks like m
    ("https://goggle.com", "google"),                      # one edit
    ("https://paypal-login-secure.com", "paypal"),         # brand as hyphen token
    ("https://netflix-billing.com", "netflix"),
    ("https://paypalsecure.net", "paypal"),                # brand + word
    ("https://paypal.account-verify.xyz/login", "paypal"), # brand only in subdomain
    ("https://sbi.kyc-update.in", "sbi"),
    ("https://secure.paypa1.com", "paypal"),
    ("https://login.paypal-verify.com:8443/x", "paypal"),  # port is ignored
    # Rules added after measuring misses on Phishing.Database (docs/eval):
    ("https://appleid-support.xyz", "apple"),               # brand + lure word, no hyphen
    ("https://facebookpost-123.other.tv", "facebook"),     # brand + lure in a subdomain
    ("https://instagramhelpcenter.com", "instagram"),      # long brand anywhere in label
    ("https://netflixaccount.com", "netflix"),             # (mynetflixaccount.com is a known miss: 7-letter brand mid-label)
])
def test_typosquat_detected(url, brand):
    result = check_typosquatting(extract_domain(url))
    assert result["is_typosquatting"] is True
    assert result["matched_brand"] == brand


@pytest.mark.parametrize("url", [
    "https://paypal.com", "https://www.google.com", "https://google.co.in",
    "https://mail.google.com", "https://example.org",
    "https://motorola.com", "https://cocacola.com", "https://applebees.com",
    "https://taxisbooking.com",
    "https://tomato.com", "https://kodak.com", "https://email.com",  # one edit from short brands
    "https://s3.amazonaws.com", "https://youtu.be/x",
    "http://192.168.1.10", "http://localhost:8000",
    # Brand inside an unrelated word, generic-word brands, RDAP-verified owners
    "https://appleinsider.com", "https://pineapple.com", "https://axissecurity.com",
    "https://99taxis.mobi", "https://googlevideo.com", "https://amazon-adsystem.com",
])
def test_legitimate_domains_not_flagged(url):
    assert check_typosquatting(extract_domain(url))["is_typosquatting"] is False


def test_extract_domain_strips_port_path_and_leading_www_only():
    assert extract_domain("https://www.example.com:8443/a?b=c") == "example.com"
    assert extract_domain("awww.example.com") == "awww.example.com"
