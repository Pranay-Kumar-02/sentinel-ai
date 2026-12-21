"""Dependency risk: parsing, CVSS scoring, fix versions, ranking and route."""
import asyncio
import json

import pytest

from core import cvss, deps
from tests.test_vulnintel import feeds  # noqa: F401  (fixture: offline KEV + EPSS)

LOG4J_ADVISORY = {
    "id": "GHSA-jfh8-c2jp-5v3q", "aliases": ["CVE-2021-44228"], "summary": "Remote code injection in Log4j",
    "severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H"}],
    "database_specific": {"severity": "CRITICAL"},
    "affected": [{"package": {"name": "org.apache.logging.log4j:log4j-core", "ecosystem": "Maven"}, "ranges": [
        {"type": "ECOSYSTEM", "events": [{"introduced": "2.13.0"}, {"fixed": "2.15.0"}]},
        {"type": "ECOSYSTEM", "events": [{"introduced": "2.0-beta9"}, {"fixed": "2.3.1"}]},
        {"type": "ECOSYSTEM", "events": [{"introduced": "2.4"}, {"fixed": "2.12.2"}]}]}],
}
MINOR_ADVISORY = {
    "id": "GHSA-minor-0000-0000", "aliases": [], "summary": "Minor issue without a CVE",
    "severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:L/AC:H/PR:H/UI:R/S:U/C:L/I:N/A:N"}],
    "affected": [{"package": {"name": "org.apache.logging.log4j:log4j-core", "ecosystem": "Maven"},
                  "ranges": [{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"fixed": "2.25.4"}]}]}],
}


@pytest.fixture
def fake_osv(monkeypatch):
    calls = {"batch": 0}

    async def batch(client, packages):
        calls["batch"] += 1
        return [["GHSA-jfh8-c2jp-5v3q", "GHSA-minor-0000-0000"] if "log4j" in p["name"] else [] for p in packages]

    async def details(client, ids):
        return {a["id"]: a for a in (LOG4J_ADVISORY, MINOR_ADVISORY) if a["id"] in ids}

    monkeypatch.setattr(deps, "osv_batch", batch)
    monkeypatch.setattr(deps, "osv_details", details)
    return calls


# ── CVSS ──
@pytest.mark.parametrize("vector, score", [
    ("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H", 10.0),
    ("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H", 9.8),
    ("CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:C/C:L/I:L/A:N", 6.1),
    ("CVSS:3.1/AV:L/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:H", 7.8),
    ("CVSS:3.0/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H", 7.5),
    ("CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:N", 0.0),
])
def test_cvss3_base_scores_match_the_specification(vector, score):
    assert cvss.parse_vector(vector)["score"] == score


def test_cvss4_is_not_guessed():
    r = cvss.parse_vector("CVSS:4.0/AV:N/AC:L/AT:N/PR:N/UI:N/VC:H/VI:H/VA:H/SC:N/SI:N/SA:N")
    assert r["score"] is None and r["attack_vector"] == "NETWORK"
    assert cvss.parse_vector("garbage") is None


# ── Parsing ──
def test_formats_are_detected_by_content():
    cdx = {"bomFormat": "CycloneDX", "components": [
        {"name": "log4j-core", "version": "2.14.1", "purl": "pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1",
         "components": [{"name": "lodash", "purl": "pkg:npm/lodash@4.17.15"}]}]}
    p = deps.parse(json.dumps(cdx))
    assert p["format"] == "CycloneDX SBOM"
    assert [(x["ecosystem"], x["name"], x["version"]) for x in p["packages"]] == [
        ("Maven", "org.apache.logging.log4j:log4j-core", "2.14.1"), ("npm", "lodash", "4.17.15")]

    spdx = {"spdxVersion": "SPDX-2.3", "packages": [{"name": "jinja2", "versionInfo": "2.10", "externalRefs": [
        {"referenceType": "purl", "referenceLocator": "pkg:pypi/jinja2@2.10"}]}, {"name": "no-version"}]}
    p = deps.parse(json.dumps(spdx))
    assert p["format"] == "SPDX SBOM" and len(p["packages"]) == 1 and "skipped" in p["notes"][0]

    lock = {"lockfileVersion": 3, "packages": {"": {"name": "app"}, "node_modules/@scope/pkg": {"version": "1.0.0"},
                                               "node_modules/a/node_modules/b": {"version": "2.0.0"}}}
    p = deps.parse(json.dumps(lock))
    assert {x["name"] for x in p["packages"]} == {"@scope/pkg", "b"}

    p = deps.parse("Django==3.2.0  # web\nrequests[socks]==2.19.0\nflask>=2\n-r other.txt\n")
    assert [(x["name"], x["version"]) for x in p["packages"]] == [("Django", "3.2.0"), ("requests", "2.19.0")]
    assert "1 line" in p["notes"][0]


def test_scanner_reports_keep_their_matches():
    trivy = {"SchemaVersion": 2, "Results": [{"Target": "app", "Type": "pip", "Vulnerabilities": [
        {"VulnerabilityID": "CVE-2021-44228", "PkgName": "x", "InstalledVersion": "1.0", "FixedVersion": "1.1, 2.1",
         "Severity": "CRITICAL", "CVSS": {"nvd": {"V3Vector": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:C/C:H/I:H/A:H"}}}]}]}
    p = deps.parse(json.dumps(trivy))
    assert p["format"] == "Trivy report" and p["findings"][0]["fixed"] == ["1.1", "2.1"]
    grype = {"descriptor": {"name": "grype"}, "matches": [{"vulnerability": {"id": "GHSA-x", "fix": {"versions": ["3.0"]}},
             "relatedVulnerabilities": [{"id": "CVE-2023-0286"}], "artifact": {"name": "openssl", "version": "1.1.1k", "type": "deb"}}]}
    p = deps.parse(json.dumps(grype))
    assert p["format"] == "Grype report" and p["findings"][0]["aliases"] == ["CVE-2023-0286"]


@pytest.mark.parametrize("content, msg", [
    ("", "empty"), ("{bad json", "could not be parsed"), ('{"hello": 1}', "Unrecognised"), ("flask>=2\n", "No pinned"),
])
def test_bad_input_gets_a_clear_error(content, msg):
    with pytest.raises(deps.DepsError, match=msg):
        deps.parse(content)


# ── Versions ──
@pytest.mark.parametrize("a, b", [("2.9", "2.10"), ("2.0-beta9", "2.0"), ("1.0rc1", "1.0"), ("1.26.4", "2.0.0"), ("3.2", "3.2.1")])
def test_version_order(a, b):
    assert deps.version_lt(a, b) and not deps.version_lt(b, a)


def test_fixed_version_follows_the_installed_branch():
    pkg = {"name": "org.apache.logging.log4j:log4j-core", "version": "2.14.1"}
    assert deps.fixed_version(LOG4J_ADVISORY, pkg) == ["2.15.0"]
    assert deps.fixed_version(LOG4J_ADVISORY, {**pkg, "version": "2.11.0"}) == ["2.12.2"]
    assert deps.fixed_version(LOG4J_ADVISORY, {**pkg, "version": "2.15.0"}) == []


# ── Ranking end to end (OSV faked) ──
def test_exploited_first_with_urgent_and_full_upgrades(feeds, fake_osv):  # noqa: F811
    cdx = {"bomFormat": "CycloneDX", "components": [
        {"name": "log4j-core", "purl": "pkg:maven/org.apache.logging.log4j/log4j-core@2.14.1"},
        {"name": "safe", "purl": "pkg:npm/safe@1.0.0"}]}
    r = asyncio.run(deps.analyze(json.dumps(cdx)))
    assert r["packages_checked"] == 2 and r["vulnerable_packages"] == 1
    first = r["items"][0]
    assert first["cve"] == "CVE-2021-44228" and first["priority"]["tier"] == "act"
    assert first["cvss"] == {"score": 10.0, "version": "3.1", "severity": "CRITICAL"}
    assert first["fixed_versions"] == ["2.15.0"]
    no_cve = r["items"][1]
    assert no_cve["cve"] is None and any("No CVE ID" in x["text"] for x in no_cve["priority"]["reasons"])
    action = r["actions"][0]
    assert action["upgrade_urgent"] == "2.15.0" and action["upgrade_to"] == "2.25.4" and action["urgent"] == 1


def test_duplicate_advisories_for_one_cve_are_merged(feeds):  # noqa: F811
    pkg = {"ecosystem": "PyPI", "name": "x", "version": "1.0"}
    f = {"package": pkg, "aliases": ["CVE-2023-0286"], "summary": "", "fixed": ["1.1"], "vector": None}
    r = deps.summarize([{**f, "id": "GHSA-a"}, {**f, "id": "PYSEC-b"}], 1, "test", [], "test")
    assert r["vulnerabilities"] == 1 and "PYSEC-b" in r["items"][0]["aliases"]


# ── Route ──
def test_route_errors_and_success(client, feeds, fake_osv):  # noqa: F811
    assert client.post("/deps/analyze", json={"content": "nothing pinned"}).status_code == 400
    assert client.post("/deps/analyze", json={"content": "x" * (5 * 1024 * 1024 + 1)}).status_code == 413
    res = client.post("/deps/analyze", json={"content": "log4j==2.14.1\n"})
    assert res.status_code == 200 and res.json()["format"] == "requirements.txt"
