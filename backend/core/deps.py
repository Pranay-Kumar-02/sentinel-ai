"""
Dependency risk: which of a project's known vulnerabilities to fix first.

Input is one file, detected by content:
  * SBOMs: CycloneDX JSON, SPDX JSON
  * Lockfiles: package-lock.json, yarn.lock, pnpm-lock.yaml, poetry.lock,
    uv.lock, Cargo.lock, requirements.txt (pinned ==)
  * Scanner reports: Trivy JSON, Grype JSON

SBOMs and lockfiles list packages; their known vulnerabilities come from
OSV.dev (free, no key). Scanner reports already list matched
vulnerabilities, which are used as reported. Every vulnerability is then
ranked with core.vulnintel (CISA KEV, FIRST EPSS, CVSS), and the result
says which upgrade removes it. A version that is itself malware (OSV MAL-
records) always comes first: it has no CVSS, and the attack is the package.

Untrusted input: files are parsed as data only, sizes are capped, and
nothing in them is executed or fetched.
"""
from __future__ import annotations

import asyncio
import json
import re
import sys
import time
import tomllib
from datetime import UTC, datetime
from urllib.parse import unquote

import httpx
import yaml

from core import cvss as cvsslib
from core import vulnintel

OSV_BATCH = "https://api.osv.dev/v1/querybatch"
OSV_VULN = "https://api.osv.dev/v1/vulns/{id}"
MAX_PACKAGES = 2000
MAX_LOOKUP = 12_000  # malware lookup only: IDs come back in batches, without one request for each advisory
MAX_VULN_DETAILS = 600
BATCH_SIZE = 500
_DETAIL_TTL = 24 * 3600
_DETAILS: dict[str, tuple[float, dict]] = {}

PURL_ECOSYSTEM = {
    "pypi": "PyPI", "npm": "npm", "maven": "Maven", "golang": "Go", "cargo": "crates.io",
    "gem": "RubyGems", "nuget": "NuGet", "composer": "Packagist", "pub": "Pub", "hex": "Hex",
}


class DepsError(ValueError):
    """Input that cannot be parsed; the message is safe to show."""


# ── Parsing ──────────────────────────────────────────────────────────────────

def _purl_parts(purl: str) -> dict | None:
    """pkg:type/namespace/name@version → {ecosystem, name, version, purl}."""
    if not purl or not purl.startswith("pkg:"):
        return None
    core = purl[4:].split("?", 1)[0].split("#", 1)[0]
    if "/" not in core:
        return None
    ptype, rest = core.split("/", 1)
    version = None
    if "@" in rest:
        rest, version = rest.rsplit("@", 1)
        version = unquote(version)
    segs = [unquote(s) for s in rest.split("/")]
    ptype = ptype.lower()
    if ptype == "maven" and len(segs) >= 2:
        name = f"{segs[-2]}:{segs[-1]}"
    elif ptype in ("npm", "golang", "composer"):
        name = "/".join(segs)
    else:
        name = segs[-1]
    return {"ecosystem": PURL_ECOSYSTEM.get(ptype), "name": name, "version": version,
            "purl": f"pkg:{ptype}/{rest}" + (f"@{version}" if version else "")}


def _pkg(name, version, ecosystem=None, purl=None) -> dict | None:
    if purl:
        p = _purl_parts(purl)
        if p:
            p["version"] = p["version"] or version
            return p
    if name and version and ecosystem:
        return {"ecosystem": ecosystem, "name": name, "version": str(version), "purl": None}
    return None


def _cyclonedx(doc: dict) -> list[dict]:
    out = []

    def walk(components):
        for c in components or []:
            out.append(_pkg(c.get("name"), c.get("version"), purl=c.get("purl")))
            walk(c.get("components"))
    walk(doc.get("components"))
    return out


def _spdx(doc: dict) -> list[dict]:
    out = []
    for p in doc.get("packages", []):
        purl = next((r.get("referenceLocator") for r in p.get("externalRefs", [])
                     if r.get("referenceType") == "purl"), None)
        out.append(_pkg(p.get("name"), p.get("versionInfo"), purl=purl))
    return out


def _npm_lock(doc: dict) -> list[dict]:
    out = []
    for path, info in (doc.get("packages") or {}).items():
        if not path or "node_modules/" not in path or info.get("link"):
            continue
        name = info.get("name") or path.rsplit("node_modules/", 1)[1]
        out.append(_pkg(name, info.get("version"), ecosystem="npm"))
    if not out:  # lockfileVersion 1
        def walk(deps):
            for name, info in (deps or {}).items():
                out.append(_pkg(name, info.get("version"), ecosystem="npm"))
                walk(info.get("dependencies"))
        walk(doc.get("dependencies"))
    return out


_REQ_LINE = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*===?\s*([A-Za-z0-9._+!-]+)")


def _requirements(text: str) -> tuple[list[dict], int]:
    pkgs, unpinned = [], 0
    for line in text.splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith(("-", "git+", "http")):
            continue
        m = _REQ_LINE.match(line)
        if m:
            pkgs.append(_pkg(m.group(1), m.group(2), ecosystem="PyPI"))
        else:
            unpinned += 1
    return pkgs, unpinned


# yarn 1: `name@range, name@range:` then `version "1.2.3"`. yarn 2+: `"name@npm:range":` then `version: 1.2.3`.
_YARN_HEAD = re.compile(r'^"?((?:@[^@/"]+/)?[^@"\s]+)@(?:(npm):)?([^",]*)')
_YARN_VERSION = re.compile(r'^\s+version:?\s+"?([^"\s]+)"?\s*$')


def _yarn_lock(text: str) -> list[dict]:
    out, name = [], None
    for line in text.splitlines():
        if line and not line[0].isspace() and not line.startswith("#"):
            m = _YARN_HEAD.match(line)
            name = None
            if m and not re.match(r"(?:workspace|link|portal|file|patch):", m.group(3)):
                alias = m.group(2) and re.match(r"((?:@[^@/]+/)?[A-Za-z][^@]*)@", m.group(3))  # "alias@npm:real@range"
                name = alias.group(1) if alias else m.group(1)
        elif name and (m := _YARN_VERSION.match(line)):
            out.append(_pkg(name, m.group(1), ecosystem="npm"))
            name = None
    return out


# pnpm keys: /name@1.2.3(peer) or name@1.2.3(peer); /name/1.2.3 before version 6.
_PNPM_KEY = re.compile(r"^/?((?:@[^/@]+/)?[^/@]+)[@/](\d[^(_/]*)")


def _pnpm_lock(doc: dict) -> list[dict]:
    keys = [str(k) for k in (doc.get("packages") or {})]
    return [_pkg(m.group(1), m.group(2), ecosystem="npm") for k in keys if (m := _PNPM_KEY.match(k))]


def _toml_lock(doc: dict, ecosystem: str) -> list[dict]:
    """poetry.lock, uv.lock and Cargo.lock all list [[package]] name and version. The project itself has no registry source."""
    out = []
    for p in doc.get("package") or []:
        source = p.get("source")
        local = isinstance(source, dict) and any(k in source for k in ("virtual", "editable", "directory"))
        if not local and not (ecosystem == "crates.io" and not source):
            out.append(_pkg(p.get("name"), p.get("version"), ecosystem=ecosystem))
    return out


def _trivy(doc: dict) -> list[dict]:
    findings = []
    for res in doc.get("Results") or []:
        for v in res.get("Vulnerabilities") or []:
            pkg = _pkg(v.get("PkgName"), v.get("InstalledVersion"), ecosystem=res.get("Type") or res.get("Target"),
                       purl=(v.get("PkgIdentifier") or {}).get("PURL"))
            if not pkg:
                pkg = {"ecosystem": res.get("Type"), "name": v.get("PkgName"), "version": v.get("InstalledVersion"), "purl": None}
            vector = next((s.get("V3Vector") for s in (v.get("CVSS") or {}).values() if s.get("V3Vector")), None)
            findings.append({"package": pkg, "id": v.get("VulnerabilityID"), "aliases": [],
                             "summary": v.get("Title") or "", "fixed": [f.strip() for f in (v.get("FixedVersion") or "").split(",") if f.strip()],
                             "vector": vector, "severity_label": v.get("Severity"), "url": v.get("PrimaryURL")})
    return findings


def _grype(doc: dict) -> list[dict]:
    findings = []
    for m in doc.get("matches") or []:
        v, a = m.get("vulnerability") or {}, m.get("artifact") or {}
        pkg = _pkg(a.get("name"), a.get("version"), ecosystem=a.get("type"), purl=a.get("purl")) or \
            {"ecosystem": a.get("type"), "name": a.get("name"), "version": a.get("version"), "purl": None}
        related = [r.get("id") for r in m.get("relatedVulnerabilities") or [] if r.get("id")]
        vector = next((c.get("vector") for c in v.get("cvss") or [] if str(c.get("version", "")).startswith("3")), None)
        findings.append({"package": pkg, "id": v.get("id"), "aliases": related, "summary": v.get("description") or "",
                         "fixed": (v.get("fix") or {}).get("versions") or [], "vector": vector,
                         "severity_label": v.get("severity"), "url": v.get("dataSource")})
    return findings


def parse(content: str, filename: str = "", limit: int = MAX_PACKAGES) -> dict:
    """Detect the format and return {format, packages | findings, notes}."""
    text = content.strip()
    if not text:
        raise DepsError("The file is empty.")
    doc = None
    if text[:1] in "{[" and not text.startswith("[["):  # [[ starts a TOML table, as in poetry.lock
        try:
            doc = json.loads(text)
        except json.JSONDecodeError as exc:
            raise DepsError(f"The file looks like JSON but could not be parsed (line {exc.lineno}).") from None
    notes = []
    if isinstance(doc, dict):
        if str(doc.get("bomFormat", "")).lower() == "cyclonedx":
            fmt, pkgs = "CycloneDX SBOM", _cyclonedx(doc)
        elif "spdxVersion" in doc:
            fmt, pkgs = "SPDX SBOM", _spdx(doc)
        elif "lockfileVersion" in doc:
            fmt, pkgs = "npm package-lock.json", _npm_lock(doc)
        elif "Results" in doc and ("SchemaVersion" in doc or "ArtifactName" in doc):
            return {"format": "Trivy report", "findings": _trivy(doc), "notes": notes}
        elif "matches" in doc and "descriptor" in doc:
            return {"format": "Grype report", "findings": _grype(doc), "notes": notes}
        else:
            raise DepsError("Unrecognised JSON. Supported: CycloneDX or SPDX SBOM, package-lock.json, Trivy or Grype JSON report.")
    elif doc is not None:
        raise DepsError("Unrecognised JSON. Supported: CycloneDX or SPDX SBOM, package-lock.json, Trivy or Grype JSON report.")
    elif "\n[[package]]" in f"\n{text}":
        try:
            doc = tomllib.loads(text)
        except tomllib.TOMLDecodeError:
            raise DepsError("The file looks like a lock file but could not be parsed.") from None
        if any("checksum" in p or str(p.get("source", "")).startswith("registry+") for p in doc["package"]) or filename.lower().endswith("cargo.lock"):
            fmt, pkgs = "Cargo.lock", _toml_lock(doc, "crates.io")
        else:
            fmt, pkgs = "uv.lock" if "requires-python" in doc else "poetry.lock", _toml_lock(doc, "PyPI")
    elif re.match(r"(?:---\s*)?lockfileVersion:", text):
        try:
            # The CSafeLoader never builds Python objects, and pnpm writes one document per file or two.
            docs = [d for d in yaml.load_all(text, Loader=getattr(yaml, "CSafeLoader", yaml.SafeLoader)) if isinstance(d, dict)]
        except (yaml.YAMLError, RecursionError):
            raise DepsError("The file looks like pnpm-lock.yaml but could not be parsed.") from None
        fmt, pkgs = "pnpm-lock.yaml", [p for d in docs for p in _pnpm_lock(d)]
    elif "yarn lockfile v1" in text[:400] or "\n__metadata:" in f"\n{text[:2000]}":
        fmt, pkgs = "yarn.lock", _yarn_lock(text)
    else:
        fmt = "requirements.txt"
        pkgs, unpinned = _requirements(text)
        if unpinned:
            notes.append(f"{unpinned} line{'s' if unpinned != 1 else ''} without an exact version (==) were skipped: "
                         "a version is needed to know which vulnerabilities apply.")
        if not pkgs:
            raise DepsError("No pinned packages found. Supported: requirements.txt with name==version lines, and the lock files of npm, yarn, pnpm, poetry, uv and Cargo.")
    total = len(pkgs)
    pkgs = [p for p in pkgs if p and p.get("version") and (p.get("purl") or p.get("ecosystem"))]
    if total - len(pkgs):
        notes.append(f"{total - len(pkgs)} entries had no version or package type and were skipped.")
    seen, unique = set(), []
    for p in pkgs:
        key = (p.get("ecosystem"), p["name"], p["version"])
        if key not in seen:
            seen.add(key)
            unique.append(p)
    if len(unique) > limit:
        notes.append(f"Only the first {limit:,} of {len(unique):,} packages were checked.")
        unique = unique[:limit]
    return {"format": fmt, "packages": unique, "notes": notes}


# ── Versions ────────────────────────────────────────────────────────────────

_PRE = {"dev": -4, "a": -3, "alpha": -3, "b": -2, "beta": -2, "pre": -2, "c": -1, "rc": -1, "preview": -2}


def _vkey(v: str) -> list:
    """Order-preserving key for most ecosystems' version strings (approximate)."""
    out = []
    for tok in re.findall(r"\d+|[A-Za-z]+", v.split("+", 1)[0]):
        if tok.isdigit():
            out.append((1, int(tok)))
        else:
            out.append((0, _PRE.get(tok.lower(), -5)))
    return out + [(0.5, 0)]  # a release sorts after its pre-releases


def version_lt(a: str, b: str) -> bool:
    return _vkey(a) < _vkey(b)


def fixed_version(record: dict, pkg: dict) -> list[str]:
    """Versions that fix this advisory for the installed version, best first."""
    installed = pkg["version"]
    name = pkg["name"].lower().replace("_", "-")
    candidates, all_fixed = [], []
    for aff in record.get("affected", []):
        ap = aff.get("package", {})
        if ap.get("name", "").lower().replace("_", "-") != name:
            continue
        for rng in aff.get("ranges", []):
            if rng.get("type") == "GIT":
                continue
            introduced = None
            for ev in rng.get("events", []):
                if "introduced" in ev:
                    introduced = ev["introduced"]
                elif "fixed" in ev:
                    all_fixed.append(ev["fixed"])
                    if introduced is not None and (introduced == "0" or not version_lt(installed, introduced)) \
                            and version_lt(installed, ev["fixed"]):
                        candidates.append(ev["fixed"])
    if candidates:
        return sorted(set(candidates), key=_vkey)
    later = sorted({f for f in all_fixed if version_lt(installed, f)}, key=_vkey)
    return later[:1]


# ── OSV ─────────────────────────────────────────────────────────────────────

def _query(p: dict) -> dict:
    if p.get("purl") and "@" in p["purl"]:
        return {"package": {"purl": p["purl"]}}
    return {"package": {"name": p["name"], "ecosystem": p["ecosystem"]}, "version": p["version"]}


async def osv_batch(client: httpx.AsyncClient, packages: list[dict]) -> list[list[str]]:
    """Vulnerability IDs per package (input order). Follows OSV pagination."""
    ids: list[list[str]] = [[] for _ in packages]
    sem = asyncio.Semaphore(4)

    async def chunk(start: int):
        queries = {i: _query(packages[i]) for i in range(start, min(start + BATCH_SIZE, len(packages)))}
        while queries:
            order = list(queries)
            async with sem:
                res = await client.post(OSV_BATCH, json={"queries": [queries[i] for i in order]})
            res.raise_for_status()
            nxt = {}
            for i, r in zip(order, res.json().get("results", [])):
                ids[i].extend(v["id"] for v in r.get("vulns", []) or [])
                if r.get("next_page_token"):
                    nxt[i] = {**queries[i], "page_token": r["next_page_token"]}
            queries = nxt

    await asyncio.gather(*(chunk(s) for s in range(0, len(packages), BATCH_SIZE)))
    return ids


async def osv_details(client: httpx.AsyncClient, vuln_ids: list[str]) -> dict[str, dict]:
    sem = asyncio.Semaphore(16)
    out: dict[str, dict] = {}

    async def one(vid: str):
        hit = _DETAILS.get(vid)
        if hit and time.monotonic() - hit[0] < _DETAIL_TTL:
            out[vid] = hit[1]
            return
        async with sem:
            try:
                r = await client.get(OSV_VULN.format(id=vid))
            except httpx.HTTPError:
                return
        if r.status_code == 200:
            rec = r.json()
            if len(_DETAILS) > 20_000:
                _DETAILS.clear()
            _DETAILS[vid] = (time.monotonic(), rec)
            out[vid] = rec
    await asyncio.gather(*(one(v) for v in vuln_ids))
    return out


def _from_osv(pkg: dict, rec: dict) -> dict:
    vector = next((s.get("score") for s in rec.get("severity", []) if str(s.get("type", "")).startswith("CVSS_V3")), None) \
        or next((s.get("score") for s in rec.get("severity", []) if str(s.get("type", "")).startswith("CVSS_V4")), None)
    return {"package": pkg, "id": rec["id"], "aliases": rec.get("aliases", []), "summary": rec.get("summary") or "",
            "fixed": fixed_version(rec, pkg), "vector": vector,
            "severity_label": (rec.get("database_specific") or {}).get("severity"),
            "url": f"https://osv.dev/vulnerability/{rec['id']}"}


# ── Malware ─────────────────────────────────────────────────────────────────

_MALWARE = re.compile(r"^(?:embedded )?malicious (?:code|dropper|versions?|package) (?:in|of|published)\b|\bcontains? (?:embedded )?malicious code\b", re.IGNORECASE)


def is_malware(rec_id: str, aliases: list[str], summary: str) -> bool:
    """Whether an advisory says that the package itself is malware. MAL- is OSV's own prefix for that."""
    return any(str(i).upper().startswith("MAL-") for i in [rec_id, *aliases]) or bool(_MALWARE.search(summary or ""))


def _where(text: str, name: str, version: str) -> int:
    """Position of the entry for this version: the place where the name stands closest before it."""
    best, at = 400, 0
    for m in re.finditer(rf"(?<![\w.-]){re.escape(name)}(?![\w-])", text):
        gap = text.find(version, m.end(), m.end() + best)
        if gap >= 0:
            best, at = gap - m.end(), m.start()
        if best <= 1:
            break
    return at


def locked(files: dict[str, str]) -> set[tuple]:
    """(ecosystem, name, version) of everything in the lock files. A file that cannot be read counts as empty."""
    out = set()
    for name, text in files.items():
        try:
            out |= {(p["ecosystem"], p["name"], p["version"]) for p in parse(text, name, sys.maxsize).get("packages", [])}
        except DepsError:
            pass
    return out


async def malicious(files: dict[str, str], known: set[tuple] = frozenset()) -> dict:
    """Known malware among the locked versions of several lock files. Only names and versions are sent to OSV.
    known: packages (see `locked`) that were there before a change, which are left out."""
    wanted: dict[tuple, dict] = {}
    notes, read = [], []
    for name, text in files.items():
        try:
            # A large lock file takes most of a second. With `known` the limit applies to what is new.
            parsed = await asyncio.to_thread(parse, text, name, sys.maxsize if known else MAX_LOOKUP)
        except DepsError as exc:
            notes.append(f"{name}: {exc}")
            continue
        read.append(name)
        notes += [f"{name}: {n}" for n in parsed["notes"]]
        for p in parsed.get("packages", []):
            key = (p["ecosystem"], p["name"], p["version"])
            if key not in known:
                wanted.setdefault(key, {**p, "file": name})
    packages = list(wanted.values())
    if len(packages) > MAX_LOOKUP:
        notes.append(f"Only the first {MAX_LOOKUP:,} of {len(packages):,} packages were checked.")
        packages = packages[:MAX_LOOKUP]
    hits, checked = [], bool(packages)
    if packages:
        try:
            async with httpx.AsyncClient(timeout=30.0, headers={"User-Agent": "Sentinel-AI"}) as client:
                ids = await osv_batch(client, packages)
                bad = [(p, next(i for i in lst if i.startswith("MAL-"))) for p, lst in zip(packages, ids) if any(i.startswith("MAL-") for i in lst)]
                details = await osv_details(client, list(dict.fromkeys(i for _, i in bad[:100])))
        except (httpx.HTTPError, ValueError, KeyError):
            bad, details, checked = [], {}, False
            notes.append("OSV.dev could not be reached, so the packages were not compared with known malware.")
        for p, i in bad:
            rec = details.get(i, {})
            text = files[p["file"]]
            at = _where(text, p["name"], p["version"])
            hits.append({"file": p["file"], "line": text.count("\n", 0, at) + 1, "name": p["name"], "version": p["version"], "ecosystem": p["ecosystem"],
                         "id": i, "published": (rec.get("published") or "")[:10] or None, "url": f"https://osv.dev/vulnerability/{i}",
                         "summary": (rec.get("summary") or f"Malicious code in {p['name']}")[:300].rstrip(".") + "."})
    return {"malicious": hits, "checked": len(packages) if checked else 0, "files": read, "notes": notes, "source": "OSV.dev"}


# ── Ranking ─────────────────────────────────────────────────────────────────

def _rank(f: dict) -> dict:
    ids = [f["id"], *f.get("aliases", [])]
    cve = next((i for i in ids if i and i.upper().startswith("CVE-")), None)
    parsed = cvsslib.parse_vector(f["vector"]) if f.get("vector") else None
    severity = (parsed or {}).get("severity") or (str(f.get("severity_label") or "").upper() or None)
    if severity == "MODERATE":
        severity = "MEDIUM"
    priority = vulnintel.prioritize(cve or f["id"], cvss=parsed)
    malware = is_malware(f["id"], f.get("aliases", []), f.get("summary", ""))
    if malware:
        priority.update(tier="act", label=vulnintel.TIER_LABEL["act"], reasons=[
            {"source": "OSV.dev", "date": None, "text": "This version is malware itself. Remove it, and treat every computer that installed it as compromised"},
            *(r for r in priority["reasons"] if r["source"])])
    elif not cve:
        priority["reasons"].append({"source": "Sentinel", "date": None,
                                    "text": "No CVE ID, so CISA KEV and EPSS cannot be checked; ranked on severity only"})
    return {
        "id": f["id"], "cve": cve, "malware": malware, "aliases": [a for a in f.get("aliases", []) if a != cve][:5],
        "summary": f.get("summary", "")[:300], "url": f.get("url"),
        "cvss": {"score": (parsed or {}).get("score"), "version": (parsed or {}).get("version"), "severity": severity},
        "fixed_versions": f.get("fixed", [])[:3],
        "priority": priority,
    }


def _merge(findings: list[dict]) -> list[dict]:
    """One row per (package, vulnerability); GHSA/PYSEC duplicates of a CVE merged."""
    by_key: dict[tuple, dict] = {}
    for f in findings:
        p = f["package"]
        ids = [f["id"], *f.get("aliases", [])]
        cve = next((i for i in ids if i and i.upper().startswith("CVE-")), None)
        key = (p.get("ecosystem"), p["name"], p["version"], cve or f["id"])
        if key in by_key:
            old = by_key[key]
            old["aliases"] = list(dict.fromkeys(old.get("aliases", []) + [f["id"]] + f.get("aliases", [])))
            old["fixed"] = old["fixed"] or f["fixed"]
            old["vector"] = old["vector"] or f["vector"]
            old["severity_label"] = old.get("severity_label") or f.get("severity_label")
        else:
            by_key[key] = {**f, "aliases": list(f.get("aliases", []))}
    return list(by_key.values())


def summarize(findings: list[dict], packages_checked: int, fmt: str, notes: list[str], source: str) -> dict:
    rows = [{**_rank(f), "package": f["package"]} for f in _merge(findings)]
    rows.sort(key=lambda r: (not r["malware"], vulnintel.TIERS.index(r["priority"]["tier"]),
                             -((r["priority"].get("epss") or {}).get("score") or 0),
                             -(r["cvss"]["score"] or 0)))
    # Per-package upgrade plan: highest tier first; the upgrade that fixes the most.
    plan: dict[tuple, dict] = {}
    for r in rows:
        p = r["package"]
        key = (p.get("ecosystem"), p["name"], p["version"])
        item = plan.setdefault(key, {"package": p, "tier": r["priority"]["tier"], "vulns": [], "urgent": 0,
                                     "upgrade_urgent": None, "upgrade_to": None, "unfixed": 0, "malware": False})
        item["vulns"].append(r["cve"] or r["id"])
        item["malware"] |= r["malware"]
        urgent = r["priority"]["tier"] in ("act", "attend")
        item["urgent"] += urgent
        if r["fixed_versions"]:
            lowest = r["fixed_versions"][0]  # smallest version that fixes this one
            if item["upgrade_to"] is None or version_lt(item["upgrade_to"], lowest):
                item["upgrade_to"] = lowest
            if urgent and (item["upgrade_urgent"] is None or version_lt(item["upgrade_urgent"], lowest)):
                item["upgrade_urgent"] = lowest
        else:
            item["unfixed"] += 1
    actions = sorted(plan.values(), key=lambda a: (not a["malware"], vulnintel.TIERS.index(a["tier"]), -len(a["vulns"])))
    tiers = {t: sum(1 for r in rows if r["priority"]["tier"] == t) for t in vulnintel.TIERS}
    return {
        "format": fmt,
        "source": source,
        "packages_checked": packages_checked,
        "vulnerable_packages": len(plan),
        "vulnerabilities": len(rows),
        "tiers": tiers,
        "malware": sum(1 for a in actions if a["malware"]),
        "actions": actions,
        "items": rows,
        "notes": notes,
        "feeds": vulnintel.FEEDS.status(),
        "evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "limitations": "Only known, published vulnerabilities are listed. Fixed versions come from the advisories; "
                       "version matching is approximate for some ecosystems, so confirm before upgrading.",
    }


async def analyze(content: str, filename: str = "") -> dict:
    parsed = parse(content, filename)
    await vulnintel.FEEDS.ensure()
    if "findings" in parsed:
        pkgs = {(f["package"].get("ecosystem"), f["package"]["name"], f["package"]["version"]) for f in parsed["findings"]}
        return summarize(parsed["findings"], len(pkgs), parsed["format"], parsed["notes"],
                         source=f"Vulnerabilities as matched by the {parsed['format'].split()[0]} scanner")
    packages = parsed["packages"]
    notes = list(parsed["notes"])
    async with httpx.AsyncClient(timeout=30.0, headers={"User-Agent": "Sentinel-AI"}) as client:
        ids = await osv_batch(client, packages)
        unique = list(dict.fromkeys(v for lst in ids for v in lst))
        if len(unique) > MAX_VULN_DETAILS:
            notes.append(f"{len(unique)} advisories matched; details were fetched for the first {MAX_VULN_DETAILS}.")
            unique = unique[:MAX_VULN_DETAILS]
        details = await osv_details(client, unique)
    missing = sum(1 for v in unique if v not in details)
    if missing:
        notes.append(f"{missing} advisories could not be fetched from OSV and are not shown.")
    findings = [_from_osv(p, details[v]) for p, lst in zip(packages, ids) for v in lst if v in details]
    return summarize(findings, len(packages), parsed["format"], notes, source="OSV.dev (open source vulnerability database)")
