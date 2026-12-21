"""
Detection logic tests: verdict escalation, LLM output parsing, typosquatting.

Cases marked xfail(strict=True) are KNOWN BUGS in check_typosquatting:
only the first hostname label is checked, and brands are matched as plain
substrings. They are expected to fail today.
`strict=True` makes the suite go red the moment one starts passing, so the
marker must be removed together with the fix.
"""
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


# ── Typosquatting: behaviour that works today ─────────────────────────────
@pytest.mark.parametrize("url", [
    "http://paypa1.com",                # one-character substitution
    "https://paypal-login-secure.com",  # brand embedded in label
    "https://netflix-billing.com",
])
def test_typosquat_detected(url):
    assert check_typosquatting(extract_domain(url))["is_typosquatting"] is True


@pytest.mark.parametrize("url", ["https://paypal.com", "https://www.google.com", "https://example.org"])
def test_legitimate_domains_not_flagged(url):
    assert check_typosquatting(extract_domain(url))["is_typosquatting"] is False


# ── Typosquatting: known bugs ────────────────────────────────────────────
@pytest.mark.xfail(strict=True, reason="Known bug: only the first hostname label is checked")
@pytest.mark.parametrize("url", [
    "https://paypal.account-verify.xyz/login",
    "https://sbi.kyc-update.in",
    "https://secure.paypa1.com",
])
def test_brand_in_subdomain_is_detected(url):
    assert check_typosquatting(extract_domain(url))["is_typosquatting"] is True


@pytest.mark.xfail(strict=True, reason="Known bug: plain substring match flags real brands")
@pytest.mark.parametrize("url", [
    "https://motorola.com",
    "https://cocacola.com",
    "https://applebees.com",
    "https://taxisbooking.com",
])
def test_unrelated_brands_not_flagged(url):
    assert check_typosquatting(extract_domain(url))["is_typosquatting"] is False
