"""Free AI providers: switching, limits, saved answers and the second opinion."""
import asyncio
import json
import time

import httpx
import pytest

from core import aiproviders, analyzer, llm

REAL_CLIENT = httpx.AsyncClient
MADE_UP = "made-up-key"


def answer(verdict="DANGEROUS", confidence=95):
    return f"VERDICT: {verdict}\nCONFIDENCE: {confidence}%\nATTACK_TYPE: Phishing\nSEVERITY: HIGH\n\nEXPLANATION:\nBecause of the text."


def ok(text=None, model="m"):
    return httpx.Response(200, json={"model": model, "choices": [{"message": {"content": text or answer()}}]})


def who(request) -> str:
    return next(n for n, host in (("groq", "groq"), ("cloudflare", "cloudflare"), ("openrouter", "openrouter")) if host in request.url.host)


@pytest.fixture
def ask(monkeypatch):
    """All three providers set up; `ask.replies[name]` is what each one answers."""
    for key in ("GROQ_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(key, MADE_UP)

    class Ask:
        replies: dict = {}
        seen: list = []

        def __call__(self, text="x"):
            return asyncio.run(llm.analyze_with_llm(text))

        def names(self):
            return [who(r) for r in self.seen]
    a = Ask()
    a.replies, a.seen = {}, []

    async def handler(request):
        a.seen.append(request)
        reply = a.replies.get(who(request), ok())
        return await reply(request) if callable(reply) else reply
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kw: REAL_CLIENT(transport=httpx.MockTransport(handler), headers=kw.get("headers")))
    return a


# ── Who is asked, and how ──
def test_the_fast_provider_is_asked_first_and_alone(ask):
    assert ask()["route"] == "groq:openai/gpt-oss-120b" and ask.names() == ["groq"]


def test_each_provider_gets_its_own_kind_of_request(ask):
    ask.replies = {"groq": httpx.Response(500), "cloudflare": httpx.Response(500)}
    ask()
    groq, cloudflare, router = (json.loads(r.content) for r in ask.seen[:3])
    assert groq["reasoning_effort"] == "low" and groq["include_reasoning"] is False
    assert cloudflare["chat_template_kwargs"] == {"enable_thinking": False} and cloudflare["model"].startswith("@cf/")
    assert f"/accounts/{MADE_UP}/ai/v1/" in str(ask.seen[1].url)
    assert router["reasoning"] == {"enabled": False} and len(router["models"]) <= 3
    assert all(b["messages"][0]["content"] == llm.SYSTEM_PROMPT and b["temperature"] == 0.1 for b in (groq, cloudflare, router))


@pytest.mark.parametrize("keys, routes", [
    ({}, []),
    ({"GROQ_API_KEY": "k"}, ["groq"]),
    ({"CLOUDFLARE_API_TOKEN": "k"}, []),  # useless without the account
    ({"CLOUDFLARE_API_TOKEN": "k", "CLOUDFLARE_ACCOUNT_ID": "a"}, ["cloudflare"]),
    ({"OPENROUTER_API_KEY": "k"}, ["openrouter", "openrouter"]),
    ({"GROQ_API_KEY": "k", "OPENROUTER_API_KEY": "k", "LLM_PROVIDERS": "openrouter, GROQ ,nonsense"}, ["openrouter", "openrouter", "groq"]),
    ({"GROQ_API_KEY": "k", "OPENROUTER_API_KEY": "k", "LLM_PROVIDERS": "groq"}, ["groq"]),
])
def test_any_one_key_is_enough(monkeypatch, keys, routes):
    monkeypatch.setattr(llm, "OPENROUTER_API_KEY", None)
    for name, value in keys.items():
        monkeypatch.setenv(name, value)
    assert [aiproviders.split(r)[0] for r in llm._routes()] == routes and llm.llm_configured() is bool(routes)


def test_a_model_that_must_think_is_asked_again_without_the_switch(ask):
    async def picky(request):
        return httpx.Response(400, json={"error": {"message": "reasoning_effort is not supported"}}) if b"reasoning_effort" in request.content else ok()
    ask.replies["groq"] = picky
    assert ask()["ai_status"] == "ok" and ask.names() == ["groq", "groq"]
    assert json.loads(ask.seen[1].content)["max_completion_tokens"] == 3300


# ── Limits ──
CF_USED = httpx.Response(429, json={"errors": [{"code": 3036, "message": "You have used up your daily free allocation of 10,000 neurons."}]})
CF_BUSY = httpx.Response(429, json={"errors": [{"code": 3040, "message": "Capacity temporarily exceeded, please try again."}]})
OR_DAY = httpx.Response(429, json={"error": {"code": 429, "message": "Rate limit exceeded: free-models-per-day. Add 10 credits"}})


def test_a_used_up_provider_is_skipped_at_once_the_next_time(ask):
    ask.replies["groq"] = httpx.Response(429, headers={"retry-after": "300"}, json={"error": {"message": "limit"}})
    assert ask("one")["route"].startswith("cloudflare:") and ask("two")["ai_status"] == "ok"
    assert ask.names() == ["groq", "cloudflare", "cloudflare"]


def rest_of(name):
    return aiproviders._resting[name][0] - time.time()


@pytest.mark.parametrize("name, reply, key, low, high", [
    ("cloudflare", CF_USED, "cloudflare", 0, 86400),
    ("cloudflare", CF_BUSY, "cloudflare:@cf/google/gemma-4-26b-a4b-it", 5, 16),
    ("groq", httpx.Response(429, headers={"retry-after": "7"}), "groq", 5, 8),
    ("groq", httpx.Response(429, headers={"retry-after": "soon"}), "groq", 15, 21),
    ("groq", httpx.Response(429, headers={"retry-after": "99999999"}), "groq", 86000, 86401),
    ("groq", httpx.Response(401), "groq", 500, 601),
    ("openrouter", OR_DAY, "openrouter", 0, 86400),
])
def test_a_refusal_is_remembered_as_long_as_it_lasts(ask, monkeypatch, name, reply, key, low, high):
    monkeypatch.setenv("LLM_PROVIDERS", name)
    ask.replies[name] = reply
    assert ask()["ai_status"] == "unavailable" and low < rest_of(key) <= high


def test_the_free_day_ends_at_midnight_utc():
    late = 1798243200 - 60  # one minute before 2026-12-26 00:00 UTC
    assert aiproviders._until_midnight(late) == 60


def test_everything_used_up_says_so_at_once(ask):
    ask.replies = {"groq": httpx.Response(429, headers={"retry-after": "900"}), "cloudflare": CF_USED, "openrouter": OR_DAY}
    ask("one")
    before, start = len(ask.seen), time.perf_counter()
    result = ask("two")
    assert result["ai_status"] == "unavailable" and "free AI limit is used up" in result["explanation"]
    assert len(ask.seen) == before and time.perf_counter() - start < 0.2


def test_the_second_model_of_a_used_up_provider_is_not_asked(ask, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDERS", "openrouter")
    ask.replies["openrouter"] = OR_DAY
    assert "used up" in ask()["explanation"] and ask.names() == ["openrouter"]


def test_a_slow_provider_is_overtaken(ask, monkeypatch):
    monkeypatch.setattr(llm, "FAST_AFTER", 0.05)

    async def slow(request):
        await asyncio.sleep(3)
        return ok()
    ask.replies["groq"] = slow
    start = time.perf_counter()
    assert ask()["route"].startswith("cloudflare:") and time.perf_counter() - start < 1


def test_no_secret_reaches_the_visitor_or_the_log(ask, capsys, caplog):
    bad = httpx.Response(403, json={"error": {"code": "x", "message": f"key {MADE_UP} of account secret-detail"}})
    ask.replies = {"groq": bad, "cloudflare": bad, "openrouter": bad}
    text = str(ask()) + capsys.readouterr().out + capsys.readouterr().err + caplog.text
    assert "refused" in text and MADE_UP not in text and "secret-detail" not in text


def test_health_names_the_providers_and_nothing_else(ask, client):
    ask.replies["groq"] = httpx.Response(429, headers={"retry-after": "60"})
    ask()
    body = client.get("/health").json()
    assert body["ai"] == [{"name": "groq", "ready": False}, {"name": "cloudflare", "ready": True}, {"name": "openrouter", "ready": True}]
    assert MADE_UP not in str(body)


# ── Saved answers ──
def test_the_same_message_is_answered_from_memory(ask):
    async def go():
        return [await analyzer.full_analysis(t) for t in ("Your parcel waits", "Your parcel waits", "Your parcel waits!")]
    one, two, three = asyncio.run(go())
    assert len(ask.seen) == 2 and "from_cache" not in one["ai_analysis"] and two["ai_analysis"]["from_cache"] is True
    assert one["summary"] == two["summary"] and "from_cache" not in three["ai_analysis"]


def test_a_saved_answer_cannot_be_changed_by_its_reader_and_ends(ask, monkeypatch):
    ask()["verdict"] = "SAFE"
    assert ask()["verdict"] == "DANGEROUS" and len(ask.seen) == 1
    now = time.monotonic()
    monkeypatch.setattr(llm.time, "monotonic", lambda: now + llm.CACHE_TTL + 1)
    ask()
    assert len(ask.seen) == 2


def test_failures_are_not_saved_and_memory_is_limited(ask, monkeypatch):
    monkeypatch.setattr(llm, "CACHE_SIZE", 3)
    ask.replies = {n: httpx.Response(500) for n in aiproviders.ORDER}
    ask()
    assert not llm._cache
    ask.replies = {}
    for i in range(6):
        ask(str(i))
    assert len(llm._cache) == 3


def test_copilot_saves_only_questions_without_personal_context(ask):
    ask.replies["groq"] = ok("Hang up.")

    async def go():
        for args in (("What is phishing?", []), (" what is PHISHING? ", []), ("What is phishing?", [{"role": "user", "content": "hi"}]), ("What is phishing?", [], "my check")):
            assert (await llm.chat(*args))["response"] == "Hang up."
    asyncio.run(go())
    assert len(ask.seen) == 3


# ── Second opinion ──
SCAM = "Dear customer your SBI account will be blocked today. Share your OTP now to verify: http://sbi-kyc.example-verify.top/login"


def scan(text):
    return asyncio.run(analyzer.full_analysis(text))


def test_safe_is_checked_by_another_model_when_the_rules_object(ask):
    ask.replies = {"groq": ok(answer("SAFE"), "a"), "cloudflare": ok(answer("DANGEROUS"), "b")}
    r = scan(SCAM)
    assert r["rule_assessment"]["verdict"] == "DANGEROUS" and r["summary"]["verdict"] == "DANGEROUS" and ask.names() == ["groq", "cloudflare"]
    assert r["ai_analysis"]["second_opinion"] == {"first_model": "a", "first_verdict": "SAFE", "second_model": "b", "second_verdict": "DANGEROUS"}


def test_two_models_that_agree_keep_their_answer(ask):
    ask.replies = {"groq": ok(answer("SAFE"), "a"), "cloudflare": ok(answer("SAFE"), "b")}
    r = scan(SCAM)
    assert r["summary"]["verdict"] == "SAFE" and r["ai_analysis"]["second_opinion"]["second_verdict"] == "SAFE"


@pytest.mark.parametrize("text, verdict", [("See you at lunch tomorrow", "SAFE"), (SCAM, "DANGEROUS")])
def test_no_second_question_without_a_contradiction(ask, text, verdict):
    ask.replies["groq"] = ok(answer(verdict))
    assert "second_opinion" not in scan(text)["ai_analysis"] and ask.names() == ["groq"]


def test_a_missing_second_opinion_changes_nothing(ask, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDERS", "groq")
    ask.replies["groq"] = ok(answer("SAFE"))
    r = scan(SCAM)
    assert r["summary"]["verdict"] == "SAFE" and "second_opinion" not in r["ai_analysis"] and len(ask.seen) == 1
