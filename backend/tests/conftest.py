import os
import sys
from pathlib import Path

import httpx
import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

# Tests must never spend real API quota: blank every third-party key before
# the app modules read them at import time.
for key in ("OPENROUTER_API_KEY", "GROQ_API_KEY", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_API_TOKEN", "LLM_PROVIDERS",
            "VIRUSTOTAL_API_KEY", "GOOGLE_SAFE_BROWSING_KEY", "URLHAUS_AUTH_KEY"):
    os.environ[key] = ""


class NetworkBlocked(RuntimeError):
    pass


_REAL_SEND = httpx.AsyncClient.send


@pytest.fixture(autouse=True)
def block_network(monkeypatch):
    """Fail loudly if any test reaches the network through httpx.

    Clients built on httpx.MockTransport (in-memory fake servers) still work.
    """

    async def _blocked(self, request, *args, **kwargs):
        if isinstance(self._transport, httpx.MockTransport):
            return await _REAL_SEND(self, request, *args, **kwargs)
        raise NetworkBlocked(f"Test tried to reach the network: {request.method} {request.url}")

    monkeypatch.setattr(httpx.AsyncClient, "send", _blocked)


@pytest.fixture(autouse=True)
def forget_ai_answers():
    """Saved answers and used-up limits of one test must not reach the next."""
    from core import aiproviders, llm
    aiproviders.wake_all()
    llm._cache.clear()


@pytest.fixture
def fake_llm():
    """A fixed LLM result, so endpoint tests do not depend on a model."""
    return {
        "summary": {"verdict": "SUSPICIOUS", "confidence": 70, "attack_type": "Phishing", "severity": "MEDIUM"},
        "auto_extracted": {"urls": []},
    }


@pytest.fixture
def client(monkeypatch, fake_llm):
    from fastapi.testclient import TestClient

    import main

    async def _full_analysis(text, urls=None, file_facts=None, ask_ai=True):
        return fake_llm

    async def _run_osint(url):
        return {"overall_verdict": "SAFE", "risk_score": 0, "risk_flags": []}

    from core.ratelimit import limiter
    limiter.configure(expensive="1000/60", default="1000/60", proxy_hops=0)

    monkeypatch.setattr(main, "full_analysis", _full_analysis)
    monkeypatch.setattr(main, "run_osint", _run_osint)
    return TestClient(main.app)
