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


# Real answers of the live model on 2026-12-24.
ATM = ("ICICI Bank typically processes refunds for failed ATM withdrawals within 3 to 5 business days, depending on the reason. "
       "You should raise a dispute through the app.")
REFUND = ("1. Call 1930 at once.\n2. Banks can reverse payments if you report within a short window (often 24–48 hours).\n3. Change your UPI PIN.")


def test_invented_figures_are_removed():
    assert scamfacts.remove_unchecked(ATM, "") == f"You should raise a dispute through the app.\n\n{scamfacts.LEFT_OUT}"
    assert scamfacts.remove_unchecked(REFUND, "") == f"1. Call 1930 at once.\n2. Change your UPI PIN.\n\n{scamfacts.LEFT_OUT}"
    for wrong in ("Call SBI on 1800 999 1234.", "Dial 155260 to report it.", "You get 50% back.", "The bank pays Rs. 10,000.",
                  "Tell the bank within five working days.", "It takes forty-eight hours."):
        assert scamfacts.remove_unchecked(wrong, "I lost 20000 rupees") == scamfacts.LEFT_OUT, wrong


def test_checked_figures_and_the_persons_own_stay():
    for right in ("Tell the bank within 3 working days of its alert. At 4 to 7 working days the loss is capped.",
                  "You may get 85% of the net loss, at most Rs 25,000, if you report within five calendar days.",
                  "85% of Rs 20,000 is Rs 17,000.", "You lost 20,000 rupees two days ago.",
                  "Bank calls come from numbers starting with 1600. Call 1930 now, or report spam to 1909 within 7 days.",
                  "The rule applies from 1 January 2027.", "1930 answers 24 hours a day.", "No check is 100% certain.",
                  "The number +91 98765 43210 is not the bank.", "Use a password of 14 characters and turn on 2-step sign-in."):
        assert scamfacts.remove_unchecked(right, "I lost 20000 rupees 2 days ago. +919876543210 called me.") == right


def test_every_fact_passes_its_own_check():
    for topic, fact, _ in scamfacts.FACTS:
        assert scamfacts.remove_unchecked(fact, "") == fact, topic
