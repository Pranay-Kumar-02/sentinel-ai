"""CT look-alike watch: input parsing, grouping, triage, completeness, route."""
import asyncio

import httpx
import pytest

from core import ctwatch


def cert(cid, names, issuer="C=US, O=Let's Encrypt, CN=R11", nb="2026-12-01T00:00:00"):
    return {"id": cid, "name_value": "\n".join(names), "issuer_name": issuer, "not_before": nb}


ROWS = [
    cert(1, ["paypal.com", "www.paypal.com"], issuer="C=US, O=DigiCert Inc, CN=DigiCert G2", nb="2026-10-01T00:00:00"),
    cert(2, ["paypal-europe.com"], issuer="C=US, O=DigiCert Inc, CN=DigiCert G2", nb="2026-09-01T00:00:00"),
    cert(3, ["paypal-login-verify.com", "www.paypal-login-verify.com"]),
    cert(4, ["paypal.secure-account-check.xyz"]),
    cert(5, ["paypal-help.vercel.app"]),
    cert(6, ["paypal-gone.com"]),
]
NS = {
    "paypal.com": {"ns1-pchnet.paypal.com", "pdns100.ultradns.com"},
    "paypal-europe.com": {"ns1-pchnet.paypal.com", "pdns100.ultradns.com"},
    "paypal-login-verify.com": {"ns1.cheaphost.example", "ns2.cheaphost.example"},
    "secure-account-check.xyz": {"a.ns.cloudflare.com"},
    "paypal-gone.com": "nxdomain",
}


@pytest.fixture
def offline(monkeypatch):
    async def fake_ns(resolver, domain):
        return NS.get(domain, "none")

    async def fake_rdap(client, domain):
        return {"paypal.secure-account-check.xyz": None}.get(domain)
    monkeypatch.setattr(ctwatch, "_ns", fake_ns)
    monkeypatch.setattr(ctwatch, "_rdap_registrar", fake_rdap)
    ctwatch._CACHE.clear()


@pytest.mark.parametrize("text, expected", [
    ("paypal.com", ("paypal", "paypal.com")), ("https://www.PayPal.com/login", ("paypal", "paypal.com")),
    ("paypal", ("paypal", None)), ("icicibank.co.in", ("icicibank", "icicibank.co.in")),
])
def test_parse_target(text, expected):
    assert ctwatch.parse_target(text) == expected


@pytest.mark.parametrize("bad", ["", "sbi", "sbi.co.in", "pay pal", "-paypal-"])
def test_parse_target_rejects_short_or_invalid(bad):
    with pytest.raises(ctwatch.WatchError):
        ctwatch.parse_target(bad)


def test_grouping_and_hosting_platform_sites():
    sites = ctwatch.group(ROWS, "paypal", "paypal.com")
    assert set(sites) == {"paypal.com", "paypal-europe.com", "paypal-login-verify.com",
                          "secure-account-check.xyz", "paypal-help.vercel.app", "paypal-gone.com"}
    assert sites["secure-account-check.xyz"]["subdomain_only"] is True
    assert sites["paypal-login-verify.com"]["names"] == {"paypal-login-verify.com", "www.paypal-login-verify.com"}


def test_short_brand_needs_a_word_boundary():
    rows = [cert(1, ["sbiz.example.com"]), cert(2, ["onlinesbi-kyc.com"]), cert(3, ["sbix.com"])]
    sites = ctwatch.group(rows, "sbix", None)
    assert set(sites) == {"sbix.com"}
    rows = [cert(1, ["applebees.com"]), cert(2, ["apple-id-verify.com"]), cert(3, ["myappleid.com"])]
    assert set(ctwatch.group(rows, "apple", None)) == {"apple-id-verify.com", "myappleid.com"}


def test_triage_and_ranking(offline):
    sites = ctwatch.group(ROWS, "paypal", "paypal.com")
    asyncio.run(ctwatch.triage(sites, "paypal", "paypal.com"))
    r = ctwatch.summarize(sites, "paypal", "paypal.com", len(ROWS))
    by = {i["site"]: i for i in r["items"]}
    assert by["paypal.com"]["status"] == "official"
    assert by["paypal-europe.com"]["status"] == "owned" and "Same DNS name servers" in by["paypal-europe.com"]["evidence"][0]
    assert by["paypal-gone.com"]["status"] == "inactive"
    assert by["paypal-help.vercel.app"]["hosted_on"] == "vercel.app"
    # Brand as a subdomain of an unrelated domain, with lure words: the classic phishing shape ranks first.
    assert r["items"][0]["site"] == "secure-account-check.xyz"
    assert {i["site"] for i in r["items"][1:3]} == {"paypal-login-verify.com", "paypal-help.vercel.app"}
    top = r["items"][0]
    assert any("only as a subdomain" in s for s in top["signals"]) and any("Lure words" in s for s in top["signals"])
    assert any("automated CA" in s for s in by["paypal-login-verify.com"]["signals"])
    assert r["completeness"] == "complete" and r["newest_certificate"] == "2026-12-01"


def test_brand_protection_registrar_marks_owned(offline, monkeypatch):
    async def rdap(client, domain):
        return "MarkMonitor Inc."
    monkeypatch.setattr(ctwatch, "_rdap_registrar", rdap)
    sites = ctwatch.group([cert(1, ["paypal-promo.com"])], "paypal", None)
    asyncio.run(ctwatch.triage(sites, "paypal", None))
    assert sites["paypal-promo.com"]["status"] == "owned"


def test_missing_official_domain_means_incomplete_not_clean(offline):
    sites = ctwatch.group([], "icicibank", "icicibank.com")
    r = ctwatch.summarize(sites, "icicibank", "icicibank.com", 0)
    assert r["completeness"] == "incomplete" and "did not complete" in r["completeness_note"]
    r = ctwatch.summarize({}, "icicibank", None, 0)
    assert r["completeness"] == "unknown" and "not proof" in r["completeness_note"]


def test_crtsh_errors_are_reported_and_successes_cached(monkeypatch):
    ctwatch._CACHE.clear()
    real_sleep = asyncio.sleep
    monkeypatch.setattr(ctwatch.asyncio, "sleep", lambda s: real_sleep(0))
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        return httpx.Response(502, text="Bad Gateway") if calls["n"] < 3 else httpx.Response(200, json=ROWS)

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            rows = await ctwatch.crtsh_search("paypal", c)
            again = await ctwatch.crtsh_search("paypal", c)
        return rows, again
    rows, again = asyncio.run(go())
    assert len(rows) == len(ROWS) and again is rows and calls["n"] == 3

    async def down():
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(502))) as c:
            await ctwatch.crtsh_search("netflix", c)
    with pytest.raises(ctwatch.SourceUnavailable, match="HTTP 502"):
        asyncio.run(down())


def test_route(client, offline, monkeypatch):
    async def search(label, client=None):
        if label == "downbrand":
            raise ctwatch.SourceUnavailable("crt.sh did not answer (HTTP 502).")
        return ROWS
    monkeypatch.setattr(ctwatch, "crtsh_search", search)

    async def nothing(label, official):
        return {}, 378
    monkeypatch.setattr(ctwatch, "names_in_dns", nothing)
    assert client.get("/ct/watch", params={"target": "a b c d"}).status_code == 400
    assert client.get("/ct/watch", params={"target": "downbrand.com"}).status_code == 503
    res = client.get("/ct/watch", params={"target": "paypal.com"})
    assert res.status_code == 200 and res.json()["counts"]["investigate"] == 3


def test_empty_or_incomplete_answers_are_not_cached(offline, monkeypatch):
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        return httpx.Response(200, json=[])

    async def go():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
            await ctwatch.crtsh_search("icicibank", c)
            await ctwatch.crtsh_search("icicibank", c)
    asyncio.run(go())
    assert calls["n"] == 2 and "icicibank" not in ctwatch._CACHE

    partial = [cert(9, ["icicibank-kyc.com"])]  # non-empty but missing the official domain
    ctwatch._CACHE["icicibank"] = (ctwatch.time.monotonic(), partial)
    r = asyncio.run(ctwatch.watch("icicibank.com"))
    assert r["completeness"] == "incomplete" and "icicibank" not in ctwatch._CACHE
