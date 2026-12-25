"""
The free AI providers and what is left of them today.

Every provider here has a permanent free plan that stops when it is used up and
never charges (read on their own pages on 2026-12-25, see R47 in the research
register). A route is one string: "groq:<model>", "cloudflare:<model>", or a
plain OpenRouter model list. A provider without a key is left out, so the server
works with any one of them.

Limits are remembered in memory: a provider that said "used up until midnight"
is not asked again before then, so nobody waits for an answer that cannot come.
"""
from __future__ import annotations

import json
import os
import time
from datetime import datetime, timedelta, timezone

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
CLOUDFLARE_URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions"
OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"

# Fast ones first. Neither of the first two trains on what visitors paste.
ORDER = ("groq", "cloudflare", "openrouter")
DEFAULT_MODELS = {"groq": "openai/gpt-oss-120b", "cloudflare": "@cf/google/gemma-4-26b-a4b-it"}

LIMIT_USED = "the free AI limit is used up for now"
BUSY = "the AI service is busy"
REFUSED = "the AI account refused the request"

_resting: dict[str, tuple[float, str]] = {}  # provider or route -> (until, why)


def _env(name: str) -> str:
    return (os.getenv(name) or "").strip()


def configured(provider: str) -> bool:
    if provider == "groq":
        return bool(_env("GROQ_API_KEY"))
    if provider == "cloudflare":
        return bool(_env("CLOUDFLARE_ACCOUNT_ID") and _env("CLOUDFLARE_API_TOKEN"))
    return bool(_env("OPENROUTER_API_KEY"))


def order() -> list[str]:
    """LLM_PROVIDERS picks and orders them; unknown names are ignored."""
    wanted = [p.strip().lower() for p in _env("LLM_PROVIDERS").split(",") if p.strip()]
    return [p for p in wanted if p in ORDER] or list(ORDER)


def route(provider: str) -> str:
    return f"{provider}:{_env(f'{provider.upper()}_MODEL') or DEFAULT_MODELS[provider]}"


def split(name: str) -> tuple[str, str]:
    """"groq:x/y" -> ("groq", "x/y"). OpenRouter names hold ":free", so only known providers count."""
    provider, _, model = name.partition(":")
    return (provider, model) if provider in DEFAULT_MODELS else ("openrouter", name)


def request_for(name: str, messages: list[dict], max_tokens: int, openrouter_key: str = "") -> tuple[str, dict, dict]:
    """(address, headers, body) of one question. Thinking is off or low: it takes most of the time and quota."""
    provider, model = split(name)
    body = {"messages": messages, "temperature": 0.1}
    if provider == "groq":
        # This model always thinks a little, so its thinking gets room of its own.
        body |= {"model": model, "max_completion_tokens": max_tokens + 500, "include_reasoning": False, "reasoning_effort": "low"}
        return GROQ_URL, _headers(_env("GROQ_API_KEY")), body
    if provider == "cloudflare":
        body |= {"model": model, "max_completion_tokens": max_tokens, "chat_template_kwargs": {"enable_thinking": False}}
        return CLOUDFLARE_URL.format(account=_env("CLOUDFLARE_ACCOUNT_ID")), _headers(_env("CLOUDFLARE_API_TOKEN")), body
    models = [m.strip() for m in model.split(",") if m.strip()][:3]
    body |= {"models": models, "max_tokens": max_tokens, "reasoning": {"enabled": False}}
    return OPENROUTER_URL, _headers(_env("OPENROUTER_API_KEY") or openrouter_key) | {
        "HTTP-Referer": "https://sentinel-ai.app", "X-Title": "Sentinel AI"}, body


def without_thinking_switch(body: dict, max_tokens: int) -> dict:
    """Some models refuse to have thinking switched off: ask again without the switch, with room for it."""
    body = {k: v for k, v in body.items() if k not in ("reasoning", "chat_template_kwargs", "include_reasoning", "reasoning_effort")}
    body["max_tokens" if "max_tokens" in body else "max_completion_tokens"] = max_tokens * 3
    return body


def _headers(key: str) -> dict:
    return {"Authorization": f"Bearer {key}", "Content-Type": "application/json"}


# ── What is left ─────────────────────────────────────────────────────────────
def _until_midnight(now: float) -> float:
    """Cloudflare and OpenRouter start a new free day at 00:00 UTC."""
    day = datetime.fromtimestamp(now, timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return (day + timedelta(days=1)).timestamp() - now


def _seconds(value) -> float | None:
    try:
        return max(0.0, float(value))
    except (TypeError, ValueError):
        return None


def note_limit(name: str, status: int, headers, text: str) -> str:
    """Remember a refusal for as long as it lasts. Returns the reason, safe to show."""
    now, (provider, _) = time.time(), split(name)
    low = text.lower()
    if status in (401, 402, 403):
        # A wrong key or a model that is no longer free does not heal in a minute.
        _rest(provider if status == 401 else name, now + 600, REFUSED)
        return REFUSED
    if provider == "cloudflare":
        if '"code":3036' in low.replace(" ", "") or "daily free allocation" in low:
            _rest(provider, now + _until_midnight(now), LIMIT_USED)
            return LIMIT_USED
        _rest(name, now + 15, BUSY)
        return BUSY
    if provider == "openrouter":
        if "per-day" in low or "per day" in low:
            _rest(provider, now + _until_midnight(now), LIMIT_USED)
        elif "free-models-per-min" in low:
            _rest(provider, now + 20, LIMIT_USED)
        else:  # one model is busy; the other group may still answer
            _rest(name, now + 15, LIMIT_USED)
        return LIMIT_USED
    wait = _seconds(headers.get("retry-after"))
    _rest(provider, now + min(wait if wait is not None else 20, 86400), LIMIT_USED)
    return LIMIT_USED


def _rest(key: str, until: float, why: str) -> None:
    _resting[key] = (until, why)


def why_resting(name: str) -> str | None:
    now = time.time()
    for key in (split(name)[0], name):
        until, why = _resting.get(key, (0, ""))
        if until > now:
            return why
    return None


def wake_all() -> None:
    _resting.clear()


def status() -> list[dict]:
    """For /health: which providers are set up and ready. Holds no key and no account."""
    now = time.time()
    return [{"name": p, "ready": _resting.get(p, (0, ""))[0] <= now} for p in order() if configured(p)]


def error_code(text: str) -> str:
    """The provider's own code for the server log, without the rest of the body."""
    try:
        data = json.loads(text)
        first = (data.get("errors") or [data.get("error")])[0] or {}
        return str(first.get("code", ""))[:40] if isinstance(first, dict) else ""
    except (ValueError, AttributeError, TypeError, IndexError):
        return ""
