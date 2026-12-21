"""
Outbound request safety.

The server makes HTTP requests to hosts derived from user input (lookalike
domains in the typosquat live check) and builds third-party API URLs from
user input (emails, domains, IPs, breach names). This module keeps those
requests pointed at the public internet and keeps user input inside a
single URL path segment.
"""
from __future__ import annotations

import asyncio
import ipaddress
import socket
from urllib.parse import quote


def is_public_ip(value: str) -> bool:
    """True only for globally routable unicast addresses."""
    try:
        ip = ipaddress.ip_address(value)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


async def resolve_ips(host: str) -> list[str]:
    """Resolve a hostname without blocking the event loop. [] if it does not resolve."""
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError, OSError):
        return []
    seen: list[str] = []
    for info in infos:
        addr = info[4][0]
        if addr not in seen:
            seen.append(addr)
    return seen


async def resolve_public_ips(host: str) -> list[str] | None:
    """
    Resolve `host` and return its addresses only if every one is public.
    Returns None if any address is private/loopback/link-local/reserved
    (a host that resolves to both is treated as unsafe), [] if unresolvable.
    """
    ips = await resolve_ips(host)
    if any(not is_public_ip(ip) for ip in ips):
        return None
    return ips


def path_segment(value: str) -> str:
    """Encode user input so it stays one URL path segment ('/', '?', '#' escaped)."""
    return quote(value, safe="@")
