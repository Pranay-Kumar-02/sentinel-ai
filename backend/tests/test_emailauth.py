"""Email authentication from evidence (core/emailauth.py) and email scoring.

DKIM tests sign messages with a key generated at test time and answer the
selector's DNS lookup locally, so no network is used. DNS-policy lookups are
stubbed; live DNS is not exercised here.
"""
import asyncio
import base64
import re
import shutil
import subprocess
from email import message_from_string

import dkim
import pytest

from core import emailauth
from engines import email_forensics as ef

# Real-world shape of a Gmail Authentication-Results header.
GMAIL_AR = (
    "mx.google.com;\r\n       dkim=pass header.i=@github.com header.s=pf2023 header.b=AbCdEf12;\r\n"
    "       spf=pass (google.com: domain of noreply@github.com designates 192.30.252.201 as permitted sender) "
    "smtp.mailfrom=noreply@github.com;\r\n       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=github.com"
)


# ── Authentication-Results parsing ──────────────────────────────────────────
def test_parses_gmail_style_header():
    parsed = emailauth.parse_authentication_results(GMAIL_AR)
    assert parsed["authserv_id"] == "mx.google.com"
    r = parsed["results"]
    assert r["dkim"][0]["result"] == "pass" and r["dkim"][0]["props"]["header.i"] == "@github.com"
    assert r["spf"][0]["props"]["smtp.mailfrom"] == "noreply@github.com"
    assert r["dmarc"][0]["result"] == "pass" and r["dmarc"][0]["props"]["header.from"] == "github.com"


def test_parses_failures_reasons_and_multiple_signatures():
    value = ('mx.example.net; dkim=fail reason="signature verification failed" header.d=evil.example; '
             "dkim=pass header.d=mailer.example; spf=softfail smtp.mailfrom=bounce@x.example; dmarc=fail header.from=bank.example")
    r = emailauth.parse_authentication_results(value)["results"]
    assert [d["result"] for d in r["dkim"]] == ["fail", "pass"]
    assert r["dkim"][0]["reason"] == "signature verification failed"
    assert r["spf"][0]["result"] == "softfail"
    assert r["dmarc"][0]["result"] == "fail"


@pytest.mark.parametrize("value", ["", "mx.example.net; none", "garbage without structure", "mx; spf=banana"])
def test_malformed_or_empty_headers_give_no_results(value):
    assert emailauth.parse_authentication_results(value)["results"] == {}


def test_topmost_header_with_results_is_used():
    headers = ["mx.recipient.example; dmarc=fail header.from=bank.example",
               "attacker.example; dmarc=pass header.from=bank.example"]  # lower = writable by the sender
    assert emailauth.receiver_verdict(headers)["results"]["dmarc"][0]["result"] == "fail"


# ── DKIM verification ───────────────────────────────────────────────────────
@pytest.fixture(scope="module")
def keypair(tmp_path_factory):
    if not shutil.which("openssl"):
        pytest.skip("openssl not available to generate a test key")
    d = tmp_path_factory.mktemp("dkim")
    key = d / "k.pem"
    subprocess.run(["openssl", "genrsa", "-traditional", "-out", str(key), "2048"], check=True, capture_output=True)
    pub = subprocess.run(["openssl", "rsa", "-in", str(key), "-pubout", "-outform", "DER"],
                         check=True, capture_output=True).stdout
    return key.read_bytes().replace(b"\r\n", b"\n"), b"v=DKIM1; k=rsa; p=" + base64.b64encode(pub)


def _signed(keypair, domain="bank.example", from_addr="alerts@bank.example", body="Your statement is ready.\r\n"):
    priv, _ = keypair
    msg = (f"From: Bank <{from_addr}>\r\nTo: you@example.org\r\nSubject: Statement\r\n"
           f"Date: Mon, 21 Dec 2026 10:00:00 +0000\r\nMessage-ID: <1@{domain}>\r\n\r\n{body}").encode()
    sig = dkim.sign(msg, b"s1", domain.encode(), priv, include_headers=[b"from", b"to", b"subject", b"date"])
    return sig + msg


def _dns_for(keypair, domain="bank.example"):
    def lookup(name, timeout=5):
        return keypair[1] if name.decode().rstrip(".") == f"s1._domainkey.{domain}" else None
    return lookup


def test_valid_signature_passes(keypair):
    [sig] = emailauth.verify_dkim_signatures(_signed(keypair), dnsfunc=_dns_for(keypair))
    assert sig == {"status": "pass", "domain": "bank.example", "selector": "s1", "error": None}


def test_signature_survives_lf_line_endings_from_paste(keypair):
    raw = _signed(keypair).replace(b"\r\n", b"\n")
    assert emailauth.verify_dkim_signatures(raw, dnsfunc=_dns_for(keypair))[0]["status"] == "pass"


def test_tampered_body_fails(keypair):
    raw = _signed(keypair).replace(b"Your statement is ready.", b"Pay invoice to account 12345.")
    assert emailauth.verify_dkim_signatures(raw, dnsfunc=_dns_for(keypair))[0]["status"] == "fail"


def test_missing_key_is_an_error_not_a_pass(keypair):
    [sig] = emailauth.verify_dkim_signatures(_signed(keypair), dnsfunc=lambda name, timeout=5: None)
    assert sig["status"] in ("permerror", "fail")


def test_unsigned_message_has_no_signatures():
    assert emailauth.verify_dkim_signatures(b"From: a@b.example\r\n\r\nhi\r\n") == []


# ── Whole-message assessment ────────────────────────────────────────────────
@pytest.fixture
def no_dns(monkeypatch):
    """Stub the domain-policy lookup; DKIM key lookups are set per test."""
    async def policy(from_domain, envelope_domain):
        return {"spf": {"domain": from_domain, "status": "present", "record": "v=spf1 -all"},
                "dmarc": {"domain": from_domain, "status": "present", "record": "v=DMARC1; p=reject", "policy": "reject"}}
    monkeypatch.setattr(emailauth, "domain_policy", policy)
    monkeypatch.setattr(ef, "geolocate_ip", lambda ip: asyncio.sleep(0, result={}))


def run(raw):
    return asyncio.run(ef.analyze_email_headers(raw))


def test_legitimate_mail_with_receiver_pass_is_safe(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    raw = (f"Authentication-Results: {GMAIL_AR}\r\nFrom: GitHub <noreply@github.com>\r\nTo: me@example.org\r\n"
           "Subject: [GitHub] A new SSH key was added\r\n\r\nSee https://github.com/settings/keys and "
           "https://docs.github.com/en/authentication\r\n")
    result = run(raw)
    auth = result["authentication"]
    assert (auth["spf"]["status"], auth["dkim"]["status"], auth["dmarc"]["status"]) == ("pass", "pass", "pass")
    assert auth["receiver"] == "mx.google.com"
    assert result["findings"] == [] and result["overall_verdict"] == "SAFE"


def test_previous_false_positive_unknown_selector_no_longer_penalised(no_dns, keypair, monkeypatch):
    """Old code guessed selectors default/google/mail; a real selector scored 'No DKIM'."""
    real = emailauth.verify_dkim_signatures
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: real(raw, dnsfunc=_dns_for(keypair)))
    result = run(_signed(keypair).decode())
    assert result["authentication"]["dkim"]["status"] == "pass"
    assert result["authentication"]["dmarc"]["status"] == "pass"  # via aligned DKIM
    assert result["risk_score"] == 0


def test_receiver_dmarc_fail_is_high_severity_high_confidence(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    raw = ("Authentication-Results: mx.recipient.example; spf=fail smtp.mailfrom=x@bank.example; "
           "dmarc=fail header.from=bank.example\r\nFrom: Bank <alerts@bank.example>\r\nSubject: Urgent\r\n\r\nPay now\r\n")
    result = run(raw)
    [f] = [f for f in result["findings"] if "DMARC" in f["title"]]
    assert (f["severity"], f["confidence"]) == ("high", "high")
    assert "mx.recipient.example" in f["confidence_reason"]
    assert not any("SPF" in f["title"] for f in result["findings"])  # not double counted
    assert all(f["source"] and f["retrieved_at"] for f in result["findings"])


def test_no_receiver_evidence_is_not_checked_rather_than_failed(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    result = run("From: a@example.org\r\nSubject: hi\r\n\r\nhello\r\n")
    auth = result["authentication"]
    assert auth["spf"]["status"] == "not_checked" and auth["dmarc"]["status"] == "not_checked"
    assert result["overall_verdict"] == "SAFE"  # was SUSPICIOUS: guessed "missing" DKIM/DMARC added 30


@pytest.mark.parametrize("from_header, flagged", [
    ("PayPal Support <help@paypal.com.evil.ru>", True),   # old substring check accepted this
    ("PayPal Support <help@mail.paypal.com>", False),
    ("PayPal <service@paypal.com>", False),
])
def test_brand_display_name_uses_registrable_domain(no_dns, monkeypatch, from_header, flagged):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    result = run(f"From: {from_header}\r\nSubject: x\r\n\r\nhi\r\n")
    assert any(f["category"] == "impersonation" for f in result["findings"]) is flagged


def test_reply_to_mismatch_counted_once(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    result = run("From: Shop <news@shop.example>\r\nReply-To: <support@helpdesk.example>\r\nSubject: x\r\n\r\nhi\r\n")
    assert [f["category"] for f in result["findings"]].count("routing") == 1
    assert result["risk_score"] == 10 + 5  # reply-to + unsigned


def test_ordinary_links_are_not_flagged_but_lookalikes_and_ips_are(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    body = ("Read https://blog.example.org/post and https://news.ycombinator.com/item?id=1 "
            "then verify at http://paypa1-secure.com/login or http://203.0.113.7/x")
    titles = [f["title"] for f in run(f"From: a@example.org\r\nSubject: x\r\n\r\n{body}\r\n")["findings"]]
    assert any("look-alike of 'paypal'" in t for t in titles)
    assert any("bare IP" in t for t in titles)
    assert not any(re.search(r"suspicious URLs", t) for t in titles)


def test_message_parse_feeds_assess(no_dns, monkeypatch):
    monkeypatch.setattr(emailauth, "verify_dkim_signatures", lambda raw: [])
    msg = message_from_string("Received-SPF: Fail (example)\r\nFrom: a@b.example\r\n\r\nx")
    out = asyncio.run(emailauth.assess("x", msg, "b.example"))
    assert out["spf"]["status"] == "fail" and out["spf"]["source"] == "Received-SPF header"
