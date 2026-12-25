"""Locations of addresses: which source answers, what is claimed and what is not."""
import asyncio

import httpx
import pytest

from core import geo

WHO = {"success": True, "country": "Germany", "country_code": "DE", "region": "Hesse", "city": "Frankfurt",
       "latitude": 50.1, "longitude": 8.6, "connection": {"asn": 64500, "org": "Host GmbH", "isp": "Host", "type": "hosting"}}
API = {"ip": "8.8.4.4", "company": "Host", "asn": "AS64500 Host", "city": "Frankfurt", "region": "Hesse",
       "country": "Germany", "lat": 50.1, "lon": 8.6}


@pytest.fixture
def ask(monkeypatch):
    """locate() against made-up services. `state` holds each service's answer and the requests made."""
    state = {"ipwho.is": (200, WHO), "api.ipapi.is": (200, API), "check.torproject.org": (200, "9.9.9.9\n"), "asked": []}

    def handler(request):
        assert request.url.scheme == "https"
        state["asked"].append(request.url.host)
        status, body = state[request.url.host]
        if isinstance(body, Exception):
            raise body
        return httpx.Response(status, text=body) if isinstance(body, str) else httpx.Response(status, json=body)

    def reset():
        geo._cache.clear(), geo._resting.clear(), geo._codes.clear()
        geo._tor.update(next=0.0, exits=None)

    async def run(*ips):
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return [await geo.locate(ip, client) for ip in ips]
    reset()
    state["run"] = lambda *ips: asyncio.run(run(*ips))
    monkeypatch.setattr(geo, "_tor_lock", asyncio.Lock())
    yield state
    reset()


def test_the_first_source_answers_and_is_asked_once_per_address(ask):
    first, again = ask["run"]("8.8.8.8", "8.8.8.8")
    assert (first["country_code"], first["city"], first["is_hosting"], first["source"]) == ("DE", "Frankfurt", True, "ipwho.is")
    assert first == again and first["is_tor"] is False and first["is_proxy"] is False
    assert sorted(ask["asked"]) == ["check.torproject.org", "ipwho.is"]


def test_tor_exits_are_named_from_the_projects_own_list(ask):
    assert ask["run"]("9.9.9.9")[0]["is_tor"] is True


def test_the_second_source_takes_over_after_a_limit_and_claims_less(ask):
    ask["run"]("8.8.8.8")
    ask["ipwho.is"] = (429, {"success": False})
    ask["asked"].clear()
    one, two = ask["run"]("8.8.4.4", "1.1.1.1")
    assert one["source"] == two["source"] == "ipapi.is"
    assert one["is_hosting"] is None  # not part of its answer, so not guessed
    assert one["country_code"] == "DE"
    assert ask["asked"].count("ipwho.is") == 1  # left alone after it reported a limit


@pytest.mark.parametrize("bad", [(500, "down"), (200, "not json"), (200, {"success": False}), (0, httpx.ConnectError("x")), (200, [])])
def test_no_answer_is_said_and_not_kept(ask, bad):
    ask["ipwho.is"] = ask["api.ipapi.is"] = bad
    assert ask["run"]("8.8.8.8") == [None]
    ask["ipwho.is"] = (200, WHO)
    assert ask["run"]("8.8.8.8")[0]["city"] == "Frankfurt"


def test_a_missing_tor_list_is_unknown_not_clean(ask):
    ask["check.torproject.org"] = (503, "")
    assert ask["run"]("8.8.8.8")[0]["is_tor"] is None


@pytest.mark.parametrize("ip", ["10.0.0.1", "127.0.0.1", "", None, "8.8.8.8/../x", "169.254.169.254"])
def test_private_and_malformed_addresses_are_never_sent(ask, ip):
    assert ask["run"](ip) == [None] and ask["asked"] == []
