"""The threat feed endpoint, end to end, with URLhaus, DNS and the location source faked."""
import asyncio
import time

import httpx
import pytest

from core import geo
from engines import threat_feed

RECORDS = [
    {"id": 1, "host": "bad.example", "date_added": "2026-12-22 06:00:00 UTC", "url_status": "online",
     "threat": "malware_download", "tags": ["emotet"], "blacklists": {"surbl": "listed"}},
    {"id": 2, "host": "203.0.113.9", "date_added": "2026-12-22 05:00:00 UTC", "url_status": "offline",
     "threat": "malware_download", "tags": None, "blacklists": {}},
    {"id": 3, "host": "gone.example", "date_added": "2026-12-22 04:00:00 UTC", "url_status": "offline",
     "threat": "malware_download", "tags": None, "blacklists": {}},
]


@pytest.fixture
def feed(client, monkeypatch):
    looked_up = []

    async def send(self, request, *args, **kwargs):
        if request.url.host == "urlhaus-api.abuse.ch":
            return httpx.Response(200, json={"query_status": "ok", "urls": RECORDS}, request=request)
        if request.url.host == "check.torproject.org":
            return httpx.Response(200, text="185.220.101.1\n", request=request)
        assert request.url.scheme == "https" and request.url.host == "ipwho.is"
        looked_up.append(request.url.path.removeprefix("/"))
        return httpx.Response(200, request=request, json={
            "success": True, "country_code": "NL", "country": "Netherlands", "latitude": 52.4, "longitude": 4.9})

    async def extract_ip(host):
        return {"bad.example": "198.51.100.7"}.get(host)

    monkeypatch.setattr(httpx.AsyncClient, "send", send)
    monkeypatch.setattr(geo, "is_public_ip", lambda ip: True)  # the example addresses are reserved ones
    geo._cache.clear()
    geo._tor.update(next=0.0, exits=None)
    monkeypatch.setattr(threat_feed, "extract_ip", extract_ip)
    monkeypatch.setattr(threat_feed, "URLHAUS_AUTH_KEY", "test")
    monkeypatch.setattr(threat_feed, "_cache", {"items": [], "fetched_at": 0.0})
    client.looked_up = looked_up
    yield client
    geo._cache.clear()
    geo._tor.update(next=0.0, exits=None)


def test_domain_hosts_are_resolved_and_located(feed):
    res = feed.get("/threat-feed/live?limit=10")
    assert res.status_code == 200
    domain, ip, gone = res.json()["items"]
    assert (domain["domain"], domain["ip"], domain["country"], domain["lat"]) == (
        "bad.example", "198.51.100.7", "NL", 52.4)
    assert (ip["domain"], ip["ip"], ip["iocType"]) == (None, "203.0.113.9", "ip")
    # A host that no longer resolves is still listed, without a location.
    assert (gone["domain"], gone["ip"], gone["country"], gone["lat"]) == ("gone.example", None, "Unknown", None)
    assert sorted(feed.looked_up) == ["198.51.100.7", "203.0.113.9"]


def test_hanging_dns_does_not_hold_back_the_feed(feed, monkeypatch):
    async def hang(host):
        await asyncio.sleep(30)

    monkeypatch.setattr(threat_feed, "extract_ip", hang)
    monkeypatch.setattr(threat_feed, "DNS_TIMEOUT_SECONDS", 0.05)
    res = feed.get("/threat-feed/live?limit=10")
    assert res.status_code == 200
    assert res.json()["count"] == 3
    assert res.json()["items"][0]["ip"] is None


def test_cached_items_are_served_without_asking_urlhaus_again(feed):
    first = feed.get("/threat-feed/live?limit=2").json()
    assert first["count"] == 2
    assert time.time() - threat_feed._cache["fetched_at"] < 60
    looked_up = len(feed.looked_up)
    assert feed.get("/threat-feed/live?limit=2").json() == first
    assert len(feed.looked_up) == looked_up
