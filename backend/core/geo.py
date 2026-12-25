"""Where a public IP address is, and what kind of network it belongs to.

Both sources are free, answer over HTTPS and allow this use: ipwho.is first,
ipapi.is when that one is down or its daily limit is reached. Neither says
whether an address belongs to a VPN, so that is not claimed. The Tor Project
publishes its own exit addresses, and those are checked.
"""
from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict

import httpx

from core.netguard import is_public_ip

log = logging.getLogger("sentinel")

TIMEOUT = 6.0
TTL = 24 * 3600       # an address rarely moves within a day
CACHE_SIZE = 4096
REST = 15 * 60        # leave a source alone this long after it reports a limit
TOR_LIST = "https://check.torproject.org/torbulkexitlist"
TOR_TTL = 6 * 3600
TOR_RETRY = 10 * 60

_cache: OrderedDict[str, tuple[float, dict]] = OrderedDict()
_resting: dict[str, float] = {}
_codes: dict[str, str] = {}  # country name to code, learned from ipwho.is; ipapi.is sends only the name
_tor: dict = {"next": 0.0, "exits": None}
_tor_lock = asyncio.Lock()


def _ipwho(d: dict) -> dict | None:
    if not d.get("success"):
        return None
    net = d.get("connection") or {}
    if d.get("country") and d.get("country_code"):
        _codes[d["country"]] = d["country_code"]
    return {
        "country": d.get("country"), "country_code": d.get("country_code"), "region": d.get("region"),
        "city": d.get("city"), "lat": d.get("latitude"), "lon": d.get("longitude"),
        "isp": net.get("isp"), "org": net.get("org"), "as": f"AS{net['asn']} {net.get('org') or ''}".strip() if net.get("asn") else None,
        "is_hosting": net["type"] == "hosting" if net.get("type") else None,
    }


def _ipapi(d: dict) -> dict | None:
    if not d.get("country"):
        return None
    return {
        "country": d["country"], "country_code": _codes.get(d["country"]), "region": d.get("region"),
        "city": d.get("city"), "lat": d.get("lat"), "lon": d.get("lon"),
        "isp": d.get("company"), "org": d.get("company"), "as": d.get("asn"),
        "is_hosting": None,  # not part of the free answer
    }


SOURCES = (
    ("ipwho.is", "https://ipwho.is/{ip}", _ipwho),
    ("ipapi.is", "https://api.ipapi.is/?q={ip}", _ipapi),
)


async def _place(ip: str, client: httpx.AsyncClient) -> dict | None:
    for name, url, read in SOURCES:
        if time.monotonic() < _resting.get(name, 0.0):
            continue
        try:
            res = await client.get(url.format(ip=ip), timeout=TIMEOUT)
            if res.status_code in (402, 403, 429):
                _resting[name] = time.monotonic() + REST
            found = read(res.json()) if res.status_code == 200 else None
        except (httpx.HTTPError, ValueError, TypeError, AttributeError) as e:
            log.warning("location source %s failed: %s", name, type(e).__name__)
            continue
        if found:
            return {k: "Unknown" if v is None and k in ("country", "region", "city", "isp", "org") else v
                    for k, v in found.items()} | {"source": name}
    return None


async def _tor_exits(client: httpx.AsyncClient) -> frozenset[str] | None:
    """The current Tor exit addresses, or None when the list could not be read."""
    if time.monotonic() < _tor["next"]:
        return _tor["exits"]
    async with _tor_lock:
        if time.monotonic() < _tor["next"]:
            return _tor["exits"]
        try:
            res = await client.get(TOR_LIST, timeout=TIMEOUT)
            exits = frozenset(line.strip() for line in res.text.splitlines() if is_public_ip(line.strip()))
            if res.status_code != 200 or not exits:
                raise ValueError("no list")
            _tor.update(next=time.monotonic() + TOR_TTL, exits=exits)
        except (httpx.HTTPError, ValueError) as e:
            log.warning("Tor exit list failed: %s", type(e).__name__)
            _tor.update(next=time.monotonic() + TOR_RETRY)  # an older list stays in use
        return _tor["exits"]


async def locate(ip: str | None, client: httpx.AsyncClient | None = None) -> dict | None:
    """Place and network of a public address, or None when it is not public or no source answered.

    `is_hosting` and `is_tor` are None when that could not be checked.
    """
    if not ip or not is_public_ip(ip):
        return None
    hit = _cache.get(ip)
    if hit and time.monotonic() < hit[0]:
        return dict(hit[1])
    if client is None:
        async with httpx.AsyncClient() as own:
            return await locate(ip, own)
    place, exits = await asyncio.gather(_place(ip, client), _tor_exits(client))
    if place is None:
        return None
    is_tor = None if exits is None else ip in exits
    # is_proxy is what older copies of the site read.
    place |= {"ip": ip, "is_tor": is_tor, "is_proxy": bool(is_tor)}
    if exits is not None:
        _cache[ip] = (time.monotonic() + TTL, place)
        while len(_cache) > CACHE_SIZE:
            _cache.popitem(last=False)
    return dict(place)
