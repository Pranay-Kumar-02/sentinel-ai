"""
Live attacks on decoy servers, from OffSeq's Mirage honeypot network.

Source: https://mirage.offseq.com/api, no key, CC BY 4.0, credit "OffSeq
Cybersecurity". Every event is something that really reached one of their
decoys. Nothing here is generated: if the source is silent, so is Sentinel.

What is passed on is chosen by name, never the whole record. The source also
publishes captured text and tried passwords (`iocs`, `request_preview`,
`path`, `user_agent`); those stay out. Everything is outside data, so each
value is checked for its shape before it is used.

One attack usually leaves several events (connect, greeting, login attempt).
They share a session, so one session becomes one item, described by its most
serious step.

Load on the source: one shared copy for all visitors, refreshed at most every
REFRESH_SECONDS and only while somebody has the page open.
"""
from __future__ import annotations

import asyncio
import math
import re
import time
from collections import OrderedDict

import httpx

BASE = "https://mirage.offseq.com/api/intel"
SOURCE = {"name": "OffSeq Mirage", "by": "OffSeq Cybersecurity", "url": "https://mirage.offseq.com",
          "license": "CC BY 4.0", "license_url": "https://creativecommons.org/licenses/by/4.0/"}
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; security-dashboard/1.0)", "Accept": "application/json"}
TIMEOUT_SECONDS = 12
PAGE = 200              # the most the source gives at once, about 14 seconds of events
PAGES_FIRST, PAGES_NEXT = 4, 3
REFRESH_SECONDS = 10
KEEP_SECONDS = 180      # how long an attack stays available
FIRST_SECONDS = 110     # how much of that a new visitor gets
SESSION_SECONDS = 900   # how long a session is remembered, so it is not told twice
MOST_SESSIONS = 20_000
TOTALS_SECONDS, TOTALS_RETRY_SECONDS = 300, 60
MOST_WAIT = 300

LEVELS = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
# Not an attack step by itself: the end of a visit, or a note that repeats were dropped.
SILENT = {"disconnect", "repeat_suppressed", "flood_suppressed", "smtp_quit"}
OPENING = {"connect"}

_COUNTRY = re.compile(r"[A-Z]{2}\Z")
_SLUG = re.compile(r"[a-z0-9_]{1,48}\Z")
_MASKED = re.compile(r"\d{1,3}\.\d{1,3}\.x\.x\Z")
_CVE = re.compile(r"CVE-\d{4}-\d{4,7}\Z")
_TECHNIQUE = re.compile(r"T\d{4}(\.\d{3})?\Z")


class SourceError(Exception):
    """The source did not give a usable answer."""


def _text(value, most: int = 60) -> str | None:
    if not isinstance(value, str):
        return None
    clean = " ".join("".join(c if c.isprintable() else " " for c in value).split())
    return clean[:most] or None


def _match(pattern: re.Pattern, value) -> str | None:
    return value if isinstance(value, str) and pattern.match(value) else None


def _number(value) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


def _place(lat, lon) -> list[float] | None:
    lat, lon = _number(lat), _number(lon)
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return None
    return [round(lon, 2), round(lat, 2)]


def _step(raw: dict) -> tuple | None:
    """One event as (session, rank, item, places), or None if it cannot be shown."""
    kind = _match(_SLUG, raw.get("event_type"))
    at = _number(raw.get("ts"))
    session = raw.get("session_id") or raw.get("event_id")
    if not kind or kind in SILENT or at is None or not isinstance(session, (str, int)):
        return None
    source, target = _match(_COUNTRY, raw.get("country")), _match(_COUNTRY, raw.get("target_country"))
    start, end = _place(raw.get("lat"), raw.get("lon")), _place(raw.get("target_lat"), raw.get("target_lon"))
    if not (source and target and start and end):
        return None
    level = raw.get("severity") if raw.get("severity") in LEVELS else "info"
    item = {
        "id": _text(str(raw.get("event_id") or session), 64), "t": round(at, 2), "from": source, "to": target, "kind": kind, "level": level,
        "service": _match(_SLUG, raw.get("service")), "product": _text(raw.get("product")),
        "technique": _match(_TECHNIQUE, raw.get("mitre_primary")), "technique_name": _text(raw.get("mitre_primary_name")),
        "network": _text(raw.get("as_name") or raw.get("as_org")), "address": _match(_MASKED, raw.get("src_ip_masked")),
        "cve": _match(_CVE, raw.get("cve_id")), "kev": raw.get("kev") is True, "steps": 1,
    }
    return str(session)[:80], (LEVELS[level], kind not in OPENING, at), item, {source: start, target: end}


def attacks_from(events: list) -> tuple[list[tuple[str, dict]], dict]:
    """[(session, attack)] oldest first, and where each country is."""
    best: dict[str, tuple] = {}
    begun: dict[str, float] = {}
    steps: dict[str, int] = {}
    places: dict[str, list[float]] = {}
    for raw in events:
        step = _step(raw) if isinstance(raw, dict) else None
        if not step:
            continue
        session, rank, item, where = step
        places.update(where)
        steps[session] = steps.get(session, 0) + 1
        begun[session] = min(begun.get(session, item["t"]), item["t"])
        if session not in best or rank > best[session][0]:
            best[session] = (rank, item)
    # A visit of which only the opening was seen is a probe; it is kept and called that.
    found = [(s, {**{k: v for k, v in item.items() if v is not None}, "t": begun[s], "steps": steps[s]}) for s, (_, item) in best.items()]
    return sorted(found, key=lambda x: x[1]["t"]), places


def _retry_after(response: httpx.Response) -> float:
    try:
        return min(MOST_WAIT, max(REFRESH_SECONDS, float(response.headers.get("retry-after", 60))))
    except ValueError:
        return 60.0


class LiveAttacks:
    def __init__(self) -> None:
        self.lock = asyncio.Lock()
        self.attacks: dict[str, dict] = {}
        self.arrived: dict[str, float] = {}     # when each one was learned of
        self.sessions: OrderedDict[str, float] = OrderedDict()
        self.places: dict[str, list[float]] = {}
        self.newest = 0.0       # time of the newest event seen
        self.asked = 0.0        # when the source was last asked
        self.wait = 0.0         # do not ask before
        self.answered = 0.0
        self.error: str | None = None
        self.totals_lock = asyncio.Lock()
        self.totals: dict | None = None
        self.totals_next = 0.0
        self.totals_error = "The attack feed did not answer."

    async def _get(self, client: httpx.AsyncClient, path: str, **params) -> dict:
        try:
            response = await client.get(f"{BASE}/{path}", params=params)
        except httpx.HTTPError as e:
            raise SourceError("The attack feed could not be reached.") from e
        if response.status_code == 429:
            self.wait = time.time() + _retry_after(response)
            raise SourceError("The attack feed asked Sentinel to slow down.")
        if response.status_code != 200:
            raise SourceError(f"The attack feed answered with an error ({response.status_code}).")
        try:
            data = response.json()
        except ValueError as e:
            raise SourceError("The attack feed sent something unreadable.") from e
        if not isinstance(data, dict):
            raise SourceError("The attack feed sent something unreadable.")
        return data

    async def _refresh(self) -> None:
        known, first = self.newest, not self.attacks
        events: list = []
        cursor = None
        async with httpx.AsyncClient(headers=HEADERS, timeout=TIMEOUT_SECONDS) as client:
            # Newest first. Older pages are asked for until they meet what is already known.
            for page in range(PAGES_FIRST if first else PAGES_NEXT):
                try:
                    data = await self._get(client, "recent", limit=PAGE, days=1, **({"before": cursor} if cursor else {}))
                except SourceError:
                    if page == 0:
                        raise
                    break       # The newest part is here; a missing older part is a gap, not a failure.
                rows = data.get("results")
                if not isinstance(rows, list):
                    raise SourceError("The attack feed sent something unreadable.")
                events += rows
                times = [t for t in (_number(r.get("ts")) for r in rows if isinstance(r, dict)) if t is not None]
                cursor = data.get("next_cursor")
                if not times or not isinstance(cursor, str) or (known and min(times) <= known):
                    break
        found, places = attacks_from(events)
        self.places.update(places)
        now = time.time()
        for session, attack in found:
            if session not in self.sessions:
                self.attacks[attack["id"]], self.arrived[attack["id"]] = attack, now
                self.newest = max(self.newest, attack["t"])
            self.sessions[session] = attack["t"]
            self.sessions.move_to_end(session)
        for key in [k for k, a in self.attacks.items() if a["t"] < now - KEEP_SECONDS]:
            del self.attacks[key], self.arrived[key]
        while self.sessions and (len(self.sessions) > MOST_SESSIONS or next(iter(self.sessions.values())) < now - SESSION_SECONDS):
            self.sessions.popitem(last=False)

    async def recent(self, since: float = 0.0) -> dict:
        """
        Attacks learned of after `since`, oldest first. `since` is the `now` of the last
        answer, so one that is reported late is not lost. Without it: the last minute or so.
        """
        async with self.lock:
            now = time.time()
            if now - self.asked >= REFRESH_SECONDS and now >= self.wait:
                self.asked = now
                try:
                    await self._refresh()
                    self.answered, self.error = time.time(), None
                except SourceError as e:
                    self.error = str(e)
            if self.error and not self.attacks:
                raise SourceError(self.error)
            items = sorted((a for k, a in self.attacks.items() if (self.arrived[k] > since if since else a["t"] > now - FIRST_SECONDS)), key=lambda a: a["t"])
            used = {c for a in items for c in (a["from"], a["to"])}
            return {"now": time.time(), "attacks": items, "places": {c: self.places[c] for c in sorted(used) if c in self.places},
                    "answered": round(self.answered, 2), "error": self.error, "refresh": REFRESH_SECONDS, "source": SOURCE}

    async def day(self) -> dict:
        """What the network counted in the last 24 hours. A part that did not answer is None."""
        async with self.totals_lock:
            if time.time() < max(self.totals_next, self.wait):
                if self.totals:
                    return self.totals
                raise SourceError(self.totals_error)
            parts = {"summary": {}, "timeline": {}, "top/countries": {"limit": 12}, "top/services": {"limit": 10},
                     "top/techniques": {"limit": 8}, "top/cves": {"limit": 8}, "top/products": {"limit": 10}}
            async with httpx.AsyncClient(headers=HEADERS, timeout=TIMEOUT_SECONDS) as client:
                answers = await asyncio.gather(*(self._get(client, p, days=1, **q) for p, q in parts.items()), return_exceptions=True)
            for a in answers:
                if isinstance(a, BaseException) and not isinstance(a, SourceError):
                    raise a
            got = {p: a for p, a in zip(parts, answers) if isinstance(a, dict)}
            self.totals_next = time.time() + (TOTALS_SECONDS if len(got) == len(parts) else TOTALS_RETRY_SECONDS)
            if not got:
                self.totals_error = str(answers[0])
                if self.totals:
                    return self.totals
                raise SourceError(self.totals_error)
            result = {"at": round(time.time(), 2), "source": SOURCE, "totals": _totals(got.get("summary")), "hours": _hours(got.get("timeline"))}
            for name, pattern in (("countries", _COUNTRY), ("services", _SLUG), ("techniques", _TECHNIQUE), ("cves", _CVE), ("products", None)):
                result[name] = _ranked(got.get(f"top/{name}"), pattern)
            self.totals = result
            return result


def _count(value) -> int | None:
    n = _number(value)
    return int(n) if n is not None and n >= 0 else None


def _totals(data: dict | None) -> dict | None:
    totals = data.get("totals") if data else None
    if not isinstance(totals, dict):
        return None
    levels = {r["severity"]: _count(r.get("hits")) for r in data.get("severity_breakdown") or [] if isinstance(r, dict) and r.get("severity") in LEVELS}
    return {"events": _count(totals.get("events")), "addresses": _count(totals.get("distinct_ips")), "countries": _count(totals.get("countries")),
            "exploits": _count(totals.get("kev_hits")), "levels": levels}


def _hours(data: dict | None) -> list | None:
    rows = data.get("results") if data else None
    if not isinstance(rows, list):
        return None
    pairs = [(_number(r.get("bucket")), _count(r.get("hits"))) for r in rows if isinstance(r, dict)]
    return [{"t": t, "n": n} for t, n in sorted(p for p in pairs if None not in p)]


def _ranked(data: dict | None, pattern: re.Pattern | None) -> list | None:
    rows = data.get("results") if data else None
    if not isinstance(rows, list):
        return None
    out = []
    for r in rows:
        key = (_match(pattern, r.get("key")) if pattern else _text(r.get("key"))) if isinstance(r, dict) else None
        n = _count(r.get("hits")) if key else None
        if n is not None:
            out.append({"key": key, "n": n, "addresses": _count(r.get("distinct_ips")), "name": _text(r.get("name")), "kev": r.get("kev") is True})
    return out


live = LiveAttacks()
