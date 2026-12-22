"""The live smoke test (scripts/smoke_live.py), run against a fake site."""
import importlib.util
import json
from pathlib import Path

import pytest

PATH = Path(__file__).resolve().parents[2] / "scripts" / "smoke_live.py"
spec = importlib.util.spec_from_file_location("smoke_live", PATH)
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)

WEB, API = "https://web.test", "https://api.test"
HTML = '<meta name="commit" content="abc1234"><div id="root"></div><script src="/assets/index-1.js"></script>'
DOMAIN = {"ioc": "bad.example", "iocType": "domain", "timestamp": "2026-12-22 10:00:00 UTC"}


def healthy():
    return {
        WEB + "/": (200, {}, HTML),
        WEB + "/scanner": (200, {}, HTML),
        WEB + "/assets/index-1.js": (200, {"content-type": "application/javascript"}, f'x="{API}"'),
        API + "/health": (200, {"access-control-allow-origin": WEB}, {"status": "healthy", "commit": "abc1234"}),
        API + "/threat-feed/live": (200, {}, {"items": [DOMAIN]}),
        API + "/cve/feeds": (200, {}, {"kev": {"entries": 1800, "error": None}, "epss": {"entries": 400_000, "error": None}}),
        API + "/cmd/check": (200, {}, {"verdict": "DANGEROUS"}),
        API + "/workflow/audit": (200, {}, {"findings": [{"evidence": {"rule": "script-injection"}}]}),
    }


def make_site(changes=None):
    pages, calls = {**healthy(), **(changes or {})}, []

    def fetch(method, url, body=None, headers=None):
        calls.append((method, url))
        status, head, content = pages[url]
        return status, head, content if isinstance(content, str) else json.dumps(content)

    site = smoke.Site(WEB, API, fetch)
    site.calls = calls
    return site


def failures(site):
    return {name: detail for name, passed, detail in smoke.run_checks(site, retry_after=0) if not passed}


def test_healthy_site_passes_without_touching_paid_endpoints():
    site = make_site()
    assert failures(site) == {}
    asked = {(m, u.removeprefix(API)) for m, u in site.calls if u.startswith(API)}
    assert asked == smoke.ALLOWED_REQUESTS


@pytest.mark.parametrize("path", ["/analyze", "/osint", "/fullscan", "/forensics/upload", "/analyze/email", "/breach/check"])
def test_paid_endpoints_are_refused(path):
    site = make_site()
    with pytest.raises(ValueError):
        site.api("POST", path)
    assert site.calls == []


@pytest.mark.parametrize("url, answer, check", [
    (API + "/threat-feed/live", (500, {}, "Internal Server Error"), "Threat feed"),
    (API + "/threat-feed/live", (200, {}, {"items": []}), "Threat feed"),
    (API + "/threat-feed/live", (200, {}, {"items": [{"ioc": ""}]}), "Threat feed"),
    (WEB + "/scanner", (404, {}, "Not Found"), "Direct links"),
    (API + "/health", (200, {}, {"status": "healthy"}), "Backend"),                       # no CORS header
    (WEB + "/assets/index-1.js", (200, {"content-type": "text/html"}, HTML), "Frontend"),
    (WEB + "/assets/index-1.js", (200, {"content-type": "text/javascript"}, "x"), "Frontend"),  # wrong API URL
    (API + "/cve/feeds", (200, {}, {"kev": {"entries": 0}, "epss": {"entries": 400_000}}), "CVE feeds"),
    (API + "/cve/feeds", (200, {}, []), "CVE feeds"),                                     # unexpected shape
    (API + "/cmd/check", (200, {}, {"verdict": "NO_KNOWN_RISK"}), "Command Check"),
    (API + "/workflow/audit", (200, {}, {"findings": []}), "Workflow Audit"),
])
def test_each_problem_fails_only_its_own_check(url, answer, check):
    assert set(failures(make_site({url: answer}))) == {check}


def wait(site, live_after):
    """Run the wait with a fake clock; the new code is live after N polls."""
    now, polls = [0], [0]

    def sleep(seconds):
        now[0] += seconds
        polls[0] += 1

    late = smoke.wait_for_deploy(site, 60, sleep=sleep, clock=lambda: now[0],
                                 includes=lambda live, wanted: live == "abc1234" and polls[0] >= live_after,
                                 last_change=lambda folder: "abc1234")
    return late, polls[0]


def test_wait_ends_when_the_deploy_is_live():
    assert wait(make_site(), live_after=2) == ([], 2)


def test_wait_gives_up_and_names_what_is_late():
    old_page = {WEB + "/": (200, {}, '<div id="root"></div>')}      # no commit reported
    assert wait(make_site(old_page), live_after=0)[0] == ["frontend"]


def test_wait_survives_a_restarting_backend():
    assert wait(make_site({API + "/health": (502, {}, "Bad Gateway")}), live_after=0)[0] == ["backend"]


def test_health_reports_the_deployed_commit(client, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "a" * 40)
    assert client.get("/health").json()["commit"] == "a" * 40
    monkeypatch.delenv("RENDER_GIT_COMMIT")
    assert client.get("/health").json()["commit"] is None
