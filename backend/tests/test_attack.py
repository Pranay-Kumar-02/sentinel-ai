import asyncio
import re
from pathlib import Path

import pytest

from core import analyzer, attack

BACKEND = Path(__file__).resolve().parents[1]


def test_real_technique_has_name_tactic_and_link():
    [t], rejected = attack.validate("T1566.002 — Phishing: Spearphishing Link")
    assert (t["id"], t["name"], t["tactics"]) == ("T1566.002", "Spearphishing Link", ["Initial Access"])
    assert t["url"] == "https://attack.mitre.org/techniques/T1566/002/"
    assert rejected == []


@pytest.mark.parametrize("text", ["T9999", "T1566.099", "t0000 (adapted)"])
def test_invented_ids_are_left_out_and_reported(text):
    found, rejected = attack.validate(text)
    assert found == [] and len(rejected) == 1


def test_retired_id_follows_the_official_replacement():
    [t], _ = attack.validate("T1193")  # Spearphishing Attachment before sub-techniques
    assert (t["id"], t["replaces"]) == ("T1566.001", "T1193")


def test_every_retired_id_resolves_to_a_current_one_or_nothing():
    for tid, entry in attack.TECHNIQUES.items():
        t = attack.resolve(tid)
        if not entry.get("retired"):
            assert t["id"] == tid and t["tactics"]
        elif t:
            assert not attack.TECHNIQUES[t["id"]].get("retired")


@pytest.mark.parametrize("text", ["", None, "Not Applicable", "XT1566.002X"])
def test_no_id(text):
    assert attack.validate(text) == ([], [])


def test_duplicates_and_long_lists_are_capped():
    found, _ = attack.validate("T1566 t1566 " + " ".join(list(attack.TECHNIQUES)[:50]))
    assert len(found) == attack.MAX_TECHNIQUES
    assert [t["id"] for t in found].count("T1566") == 1


@pytest.mark.parametrize("path", ["core/llm.py", "engines/threat_feed.py"])
def test_ids_written_in_our_own_code_are_current(path):
    for tid in re.findall(r"\bT\d{4}(?:\.\d{3})?\b", (BACKEND / path).read_text(encoding="utf-8")):
        assert attack.resolve(tid) == {**attack.resolve(tid), "id": tid}


@pytest.mark.parametrize("status,verdict,expected", [
    ("ok", "DANGEROUS", (["T1566.002"], ["T9999"])),
    ("ok", "SAFE", ([], [])),
    ("unavailable", "UNKNOWN", ([], [])),
])
def test_report_lists_only_checked_techniques(monkeypatch, status, verdict, expected):
    async def fake(_):
        return {"verdict": verdict, "confidence": 80, "ai_status": status, "mitre_attack": "T1566.002, T9999"}
    monkeypatch.setattr(analyzer, "analyze_with_llm", fake)
    report = asyncio.run(analyzer.full_analysis("hello"))
    assert ([t["id"] for t in report["mitre_techniques"]], report["mitre_rejected"]) == expected
    assert report["attack_version"] == attack.VERSION
