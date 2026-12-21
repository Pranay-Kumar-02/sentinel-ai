"""Outbound request safety: private-address blocking, IP pinning, path encoding."""
import asyncio

import httpx
import pytest

import routers.typosquat as typosquat
from core import netguard
from core.netguard import is_public_ip, path_segment, resolve_public_ips


@pytest.mark.parametrize("ip", ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])
def test_public_ips_allowed(ip):
    assert is_public_ip(ip) is True


@pytest.mark.parametrize("ip", [
    "127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1",
    "169.254.169.254",          # cloud metadata endpoint
    "100.64.0.1",               # carrier-grade NAT
    "0.0.0.0", "224.0.0.1", "::1", "fe80::1", "fc00::1",
    "::ffff:127.0.0.1",         # IPv4-mapped loopback
    "not-an-ip", "", "8.8.8.8/../x",
])
def test_non_public_or_invalid_ips_refused(ip):
    assert is_public_ip(ip) is False


def test_mixed_resolution_is_treated_as_unsafe(monkeypatch):
    async def fake_resolve(host):
        return ["93.184.216.34", "10.0.0.7"]
    monkeypatch.setattr(netguard, "resolve_ips", fake_resolve)
    assert asyncio.run(resolve_public_ips("evil.example")) is None


def test_path_segment_keeps_input_in_one_segment():
    encoded = path_segment("victim@example.com/../../admin?x=1#y")
    assert "/" not in encoded and "?" not in encoded and "#" not in encoded
    assert encoded.startswith("victim@example.com")


# ── Typosquat live check ───────────────────────────────────────────────────
def _client(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_live_check_skips_domains_resolving_to_private_addresses(monkeypatch):
    async def private(host):
        return None
    monkeypatch.setattr(typosquat, "resolve_public_ips", private)

    calls = []
    async def run():
        async with _client(lambda r: calls.append(r) or httpx.Response(200)) as c:
            return await typosquat.check_domain_live(c, "paypa1.com")

    result = asyncio.run(run())
    assert result["live"] is False and "blocked" in result
    assert calls == []


def test_live_check_pins_ip_and_does_not_follow_redirects(monkeypatch):
    async def public(host):
        return ["93.184.216.34"]
    monkeypatch.setattr(typosquat, "resolve_public_ips", public)

    seen = []
    def handler(request):
        seen.append(request)
        return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/meta-data/"})

    async def run():
        async with _client(handler) as c:
            return await typosquat.check_domain_live(c, "paypa1.com")

    result = asyncio.run(run())
    assert len(seen) == 1                                # redirect not followed
    assert seen[0].url.host == "93.184.216.34"           # connected to the checked IP
    assert seen[0].headers["host"] == "paypa1.com"
    assert seen[0].extensions.get("sni_hostname") == "paypa1.com"
    assert result["live"] is True and result["status_code"] == 302
    assert result["redirect_location"].startswith("http://169.254.169.254")


# ── IP geolocation never sends non-public IPs ──────────────────────────────
def test_osint_geo_refuses_private_ip():
    from engines.osint import check_ip_geo
    assert "error" in asyncio.run(check_ip_geo("10.1.2.3"))


def test_email_geo_refuses_private_or_malformed_ip():
    from engines.email_forensics import geolocate_ip
    assert asyncio.run(geolocate_ip("192.168.0.10")) == {}
    assert asyncio.run(geolocate_ip("1.2.3.4/../../x")) == {}


def test_cve_detail_rejects_malformed_id(client):
    assert client.get("/cve/detail/CVE-2024-1x").status_code == 400
    assert client.get("/cve/detail/CVE-ABCD-12345").status_code == 400
