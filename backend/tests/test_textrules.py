"""Rule-based verdict used when AI analysis is not available."""
import asyncio

import pytest

from core import analyzer, llm, textrules
from core.analyzer import (
    detect_impersonation,
    detect_prompt_injection,
    detect_urgency_language,
    extract_urls,
)


def run_rules(text):
    return textrules.assess(text, extract_urls(text), detect_urgency_language(text),
                            detect_impersonation(text), detect_prompt_injection(text))


@pytest.mark.parametrize("text, verdict", [
    ("Your PayPal account is limited. Verify now: https://paypa1-secure.com/login", "DANGEROUS"),
    ("SBI: your KYC expires today. Share the OTP sent to your phone to avoid blocking.", "DANGEROUS"),
    ("Netflix: payment failed, update your card at https://billing-update.top/nf urgent", "SUSPICIOUS"),
    ("Parcel held, pay fee at http://203.0.113.7/pay", "SUSPICIOUS"),
])
def test_scam_patterns_get_a_verdict(text, verdict):
    assert run_rules(text)["verdict"] == verdict


@pytest.mark.parametrize("text", [
    "Hi, are we still meeting for lunch at 1?",
    "Your HDFC OTP is 482913. Never share your OTP with anyone, including bank staff.",
    "Read the PayPal developer docs at https://developer.paypal.com/docs",
    "Your Amazon order has shipped: https://www.amazon.in/gp/your-orders",
])
def test_ordinary_messages_are_not_flagged(text):
    result = run_rules(text)
    assert result["verdict"] == "UNKNOWN"
    assert all(f["severity"] in ("info", "low") for f in result["findings"])


def test_rules_never_claim_safe():
    result = run_rules("Hello")
    assert result["verdict"] == "UNKNOWN"
    assert result["findings"] == []
    assert "cannot confirm" in result["explanation"]


def test_findings_carry_evidence_fields():
    f = run_rules("Verify now at https://paypa1-secure.com")["findings"][0]
    assert f["severity"] == "high" and f["confidence"] == "high"
    assert f["source"] == "Sentinel rules" and f["confidence_reason"] and f["retrieved_at"]


def test_no_key_means_no_network_and_rules_decide(monkeypatch):
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setattr(llm, "OPENROUTER_API_KEY", None)

    async def boom(*a, **k):
        raise AssertionError("LLM must not be called without a key")
    monkeypatch.setattr(llm, "_call_llm", boom)

    report = asyncio.run(analyzer.full_analysis("Urgent! Verify now: https://paypa1-secure.com/login"))
    s = report["summary"]
    assert s["ai_status"] == "not_configured"
    assert s["analysis_mode"] == "rules_only"
    assert s["verdict"] == "DANGEROUS"
    assert s["confidence"] is None
    assert "not configured" in report["ai_analysis"]["explanation"]
    assert report["findings"]


def test_ai_verdict_wins_when_ai_answers(monkeypatch):
    async def fake_llm(_):
        return {"verdict": "SAFE", "confidence": 90, "attack_type": "None Detected",
                "severity": "LOW", "explanation": "Fine.", "ai_status": "ok"}
    monkeypatch.setattr(analyzer, "analyze_with_llm", fake_llm)
    report = asyncio.run(analyzer.full_analysis("Share the OTP sent to your phone"))
    assert report["summary"]["verdict"] == "SAFE"
    assert report["summary"]["analysis_mode"] == "ai"
    assert report["rule_assessment"]["verdict"] == "DANGEROUS"  # still reported


def test_provider_failure_falls_back_to_rules(monkeypatch):
    async def down(_):
        return {"verdict": "UNKNOWN", "confidence": 0, "explanation": "x", "ai_status": "unavailable"}
    monkeypatch.setattr(analyzer, "analyze_with_llm", down)
    report = asyncio.run(analyzer.full_analysis("Parcel held, pay fee at http://203.0.113.7/pay"))
    assert report["summary"]["analysis_mode"] == "rules_only"
    assert report["summary"]["verdict"] == "SUSPICIOUS"
