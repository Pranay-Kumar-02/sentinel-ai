"""Live attacks: what is passed on, what is kept out, and how the source is spared. The source is faked."""
import time

import httpx
import pytest

from engines import live_attacks

SECRET = "hunter2-tried-password"


def event(n, ago=20.0, **over):
    return {"event_id": f"e{n}", "session_id": f"s{n}", "ts": time.time() - ago, "event_type": "vnc_auth_attempt", "severity": "medium",
            "service": "vnc", "product": "RealVNC", "country": "FR", "lat": 46.2, "lon": 2.2, "target_country": "SG", "target_lat": 1.35, "target_lon": 103.82,
            "mitre_primary": "T1110", "mitre_primary_name": "Brute Force", "as_name": "Example Net", "src_ip_masked": "203.0.x.x", "kev": False,
            "iocs": [SECRET], "path": f"/{SECRET}", "user_agent": SECRET, "request_preview": SECRET, **over}


@pytest.fixture
def source(client, monkeypatch):
    """Answers with `pages` of events; `asked` lists what was requested."""
    state = type("Source", (), {"pages": [[]], "asked": [], "status": 200, "headers": {}, "broken": set()})()

    async def send(self, request, *args, **kwargs):
        assert request.url.host == "mirage.offseq.com"
        path = request.url.path.removeprefix("/api/intel/")
        state.asked.append(path)
        if state.status != 200 or path in state.broken:
            return httpx.Response(state.status if state.status != 200 else 500, headers=state.headers, request=request)
        if path == "recent":
            at = int(request.url.params.get("before", 0))
            return httpx.Response(200, request=request, json={"results": state.pages[at], "next_cursor": str(at + 1) if at + 1 < len(state.pages) else None})
        body = {"summary": {"totals": {"events": 1000, "distinct_ips": 50, "countries": 9, "kev_hits": 3}, "severity_breakdown": [{"severity": "high", "hits": 7}, {"severity": "<b>", "hits": 1}]},
                "timeline": {"results": [{"bucket": 7200.0, "hits": 5}, {"bucket": 3600.0, "hits": 4}, {"bucket": None, "hits": 1}]},
                "top/countries": {"results": [{"key": "US", "hits": 9, "distinct_ips": 2}, {"key": "<script>", "hits": 8}]}}
        return httpx.Response(200, request=request, json=body.get(path, {"results": []}))

    monkeypatch.setattr(httpx.AsyncClient, "send", send)
    monkeypatch.setattr(live_attacks, "live", live_attacks.LiveAttacks())
    return state


def test_passes_on_chosen_facts_and_never_captured_text(client, source):
    source.pages = [[event(1)]]
    r = client.get("/attacks/live")
    body = r.json()
    assert r.status_code == 200 and SECRET not in r.text
    a = body["attacks"][0]
    assert (a["from"], a["to"], a["kind"], a["level"], a["technique"], a["address"]) == ("FR", "SG", "vnc_auth_attempt", "medium", "T1110", "203.0.x.x")
    assert body["places"] == {"FR": [2.2, 46.2], "SG": [103.82, 1.35]}
    assert body["source"]["license"] == "CC BY 4.0"


def test_one_session_is_one_attack_told_by_its_worst_step(client, source):
    source.pages = [[event(3, 10, session_id="a", event_type="disconnect", severity="info"),
                     event(2, 11, session_id="a", event_type="smtp_auth", severity="high"),
                     event(1, 12, session_id="a", event_type="connect", severity="info"),
                     event(4, 13, session_id="b", event_type="repeat_suppressed")]]
    attacks = client.get("/attacks/live").json()["attacks"]
    assert len(attacks) == 1
    assert attacks[0]["kind"] == "smtp_auth" and attacks[0]["steps"] == 2
    assert attacks[0]["t"] == pytest.approx(time.time() - 12, abs=2)


@pytest.mark.parametrize("bad", [
    {"country": None}, {"country": "France"}, {"target_country": "<b"}, {"lat": None}, {"lon": 999}, {"lat": True}, {"ts": "now"}, {"event_type": "<script>"},
])
def test_events_that_cannot_be_placed_are_left_out(client, source, bad):
    source.pages = [[event(1, **bad), "text", None]]
    assert client.get("/attacks/live").json()["attacks"] == []


def test_odd_values_are_dropped_not_repeated(client, source):
    source.pages = [[event(1, src_ip_masked="203.0.113.9", cve_id="CVE-x", severity="huge", product="a\x00b\n" + "c" * 200, mitre_primary="T1", kev="yes")]]
    a = client.get("/attacks/live").json()["attacks"][0]
    assert not {"address", "cve", "technique"} & a.keys() and a["level"] == "info" and a["kev"] is False
    assert a["product"].startswith("a b c") and len(a["product"]) == 60


def test_only_new_attacks_are_sent_and_late_ones_are_not_lost(client, source, monkeypatch):
    source.pages = [[event(1, 20)]]
    first = client.get("/attacks/live").json()
    # Within the pause the source is left alone.
    assert client.get("/attacks/live", params={"since": first["now"]}).json()["attacks"] == []
    assert source.asked == ["recent"]
    monkeypatch.setattr(live_attacks, "REFRESH_SECONDS", 0)
    time.sleep(0.03)
    source.pages = [[event(1, 20), event(2, 40)]]
    second = client.get("/attacks/live", params={"since": first["now"]}).json()
    assert [a["id"] for a in second["attacks"]] == ["e2"]
    assert client.get("/attacks/live", params={"since": second["now"]}).json()["attacks"] == []


def test_reads_older_pages_until_known_ground(client, source, monkeypatch):
    source.pages = [[event(3, 5)], [event(2, 15)], [event(1, 25)], [event(9, 35)], [event(8, 45)]]
    assert len(client.get("/attacks/live").json()["attacks"]) == 4      # no more than four pages
    monkeypatch.setattr(live_attacks, "REFRESH_SECONDS", 0)
    source.asked.clear()
    source.pages = [[event(4, 1), event(3, 6)], [event(2, 15)]]
    client.get("/attacks/live")
    assert source.asked == ["recent"]


def test_a_silent_source_is_said_and_nothing_is_made_up(client, source):
    source.status = 503
    r = client.get("/attacks/live")
    assert r.status_code == 502 and "503" in r.json()["detail"]
    assert client.get("/attacks/day").status_code == 502
    n = len(source.asked)
    client.get("/attacks/day")
    client.get("/attacks/live")
    assert len(source.asked) == n                                        # not asked again at once


def test_slows_down_when_told(client, source, monkeypatch):
    monkeypatch.setattr(live_attacks, "REFRESH_SECONDS", 0)
    source.pages = [[event(1)]]
    client.get("/attacks/live")
    source.status, source.headers = 429, {"retry-after": "120"}
    body = client.get("/attacks/live").json()
    assert "slow down" in body["error"] and len(body["attacks"]) == 1    # what is known stays, with the reason
    n = len(source.asked)
    client.get("/attacks/live")
    assert len(source.asked) == n


def test_the_day_in_numbers(client, source):
    source.broken = {"top/cves"}
    body = client.get("/attacks/day").json()
    assert body["totals"] == {"events": 1000, "addresses": 50, "countries": 9, "exploits": 3, "levels": {"high": 7}}
    assert body["hours"] == [{"t": 3600.0, "n": 4}, {"t": 7200.0, "n": 5}]
    assert [c["key"] for c in body["countries"]] == ["US"]
    assert body["cves"] is None and body["services"] == []


@pytest.mark.parametrize("since", ["-1", "inf", "nan", "x"])
def test_refuses_a_strange_since(client, source, since):
    assert client.get("/attacks/live", params={"since": since}).status_code == 422
