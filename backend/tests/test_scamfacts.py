import asyncio
from datetime import datetime, timezone
from urllib.parse import urlsplit

from core import llm, scamfacts

OFFICIAL = (".gov.in", ".bank.in", "rbi.org.in")


def test_every_fact_names_an_official_source():
    for topic, fact, sources in scamfacts.FACTS:
        assert fact and sources, topic
        for url in sources:
            parts = urlsplit(url)
            assert parts.scheme == "https" and f".{parts.hostname}".endswith(OFFICIAL), url


def test_the_date_is_the_date_in_india():
    late = datetime(2026, 12, 31, 20, 0, tzinfo=timezone.utc)
    assert "Today is 1 January 2027" in scamfacts.facts_prompt(late)


def test_the_copilot_gets_the_facts_on_the_server_side(monkeypatch):
    seen = {}

    async def answer(messages, model, max_tokens):
        seen["messages"] = messages
        return "Hang up.", model

    monkeypatch.setenv("OPENROUTER_API_KEY", "test")
    monkeypatch.setattr(llm, "_complete", answer)
    asyncio.run(llm.chat("Is this SMS from my bank?", []))
    system = seen["messages"][0]
    assert system["role"] == "system"
    for needle in ("1600", ".bank.in", "1930", "within 3 working days", "within 5 calendar days", "never say to hover"):
        assert needle in system["content"]
    assert [m["role"] for m in seen["messages"]] == ["system", "user"]
