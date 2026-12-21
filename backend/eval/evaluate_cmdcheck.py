"""Evaluate the paste-command checker (core/cmdcheck.py) on real commands.

Malicious: commands that ClickGrab (MHaggis/ClickGrab, Apache-2.0) extracted
from live ClickFix / fake-CAPTCHA pages found via URLhaus, nightly reports at a
pinned commit. The raw reports are read into memory and never written to disk:
they contain live malware commands and antivirus quarantines them on sight.

Benign: example commands from tldr-pages (CC BY 4.0) at a pinned commit, plus
official one-line installers from project documentation (hand-collected; they
genuinely download and run code, so they are the hard case).

Commands are grouped into families (URLs, hosts, numbers and quoted strings
masked) and a family's hash decides dev or held-out, so near-identical commands
from one campaign never sit on both sides.

    python -m eval.evaluate_cmdcheck --split dev
    python -m eval.evaluate_cmdcheck --split heldout --name cmdcheck-heldout
"""
from __future__ import annotations

import argparse
import base64
import concurrent.futures as cf
import datetime as dt
import hashlib
import io
import json
import pathlib
import re
import sys
import tarfile
import urllib.request

from core import cmdcheck
from eval.evaluate_lookalike import wilson

ROOT = pathlib.Path(__file__).resolve().parent
DOCS = ROOT.parent.parent / "docs" / "eval"
CLICKGRAB_COMMIT = "e1ecb5004f4a9d96e0673f2ee5f4badf79a398df"
CLICKGRAB_EVERY = 20  # every 20th full nightly report (each is 3-40 MB)
TLDR_COMMIT = "1f0a6b75b5e8d2518160a4a4f04decd9f8673600"
TLDR_PLATFORMS = ("common", "linux", "osx", "windows")

# Official one-line installers, as published in each project's install docs
# (retrieved 2026-12). They download and run a script, like an attack does;
# the checker should warn but never call them DANGEROUS.
INSTALLERS = [
    '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"',
    "curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh",
    "curl -LsSf https://astral.sh/uv/install.sh | sh",
    'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"',
    "curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash",
    "curl -fsSL https://get.docker.com -o get-docker.sh && sudo sh get-docker.sh",
    "Set-ExecutionPolicy Bypass -Scope Process -Force; [System.Net.ServicePointManager]::SecurityProtocol = "
    "[System.Net.ServicePointManager]::SecurityProtocol -bor 3072; iex ((New-Object System.Net.WebClient)"
    ".DownloadString('https://community.chocolatey.org/install.ps1'))",
    "Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser; "
    "Invoke-RestMethod -Uri https://get.scoop.sh | Invoke-Expression",
    "curl -fsSL https://bun.sh/install | bash",
    'powershell -c "irm bun.sh/install.ps1|iex"',
    "curl -fsSL https://deno.land/install.sh | sh",
    "irm https://deno.land/install.ps1 | iex",
    'sh -c "$(curl -fsSL https://raw.githubusercontent.com/ohmyzsh/ohmyzsh/master/tools/install.sh)"',
    "curl -fsSL https://claude.ai/install.sh | bash",
    "irm https://claude.ai/install.ps1 | iex",
    "iwr https://get.pnpm.io/install.ps1 -useb | iex",
    "curl -fsSL https://get.pnpm.io/install.sh | sh -",
    "curl -fsSL https://ollama.com/install.sh | sh",
    "curl -fsSL https://tailscale.com/install.sh | sh",
    "curl -sfL https://get.k3s.io | sh -",
    "curl -sSL https://install.python-poetry.org | python3 -",
    "(Invoke-WebRequest -Uri https://install.python-poetry.org -UseBasicParsing).Content | py -",
    "curl -sS https://starship.rs/install.sh | sh",
    "curl https://get.volta.sh | bash",
    "curl -fsSL https://fnm.vercel.app/install | bash",
    "Set-ExecutionPolicy Bypass -Scope Process -Force; Invoke-Expression ((New-Object System.Net.WebClient)"
    ".DownloadString('https://ohmyposh.dev/install.ps1'))",
    "curl --proto '=https' --tlsv1.2 -LsSf https://setup.atuin.sh | sh",
    "curl -sSfL https://raw.githubusercontent.com/ajeetdsouza/zoxide/main/install.sh | sh",
    "curl -fsSL https://pyenv.run | bash",
    'curl -s "https://get.sdkman.io" | bash',
    "curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash",
    "&([scriptblock]::Create((Invoke-WebRequest -UseBasicParsing 'https://dot.net/v1/dotnet-install.ps1')))",
]

_CMD_START = re.compile(
    r"^\s*(?:\"|')?(powershell|pwsh|cmd|mshta|curl|wget|bash|sh|zsh|osascript|msiexec|conhost|finger|nslookup|"
    r"rundll32|regsvr32|wscript|cscript|start|echo|iex|iwr|irm|invoke-|certutil|bitsadmin|forfiles|explorer|"
    r"python|node|ssh|net\s+use|pushd)\b", re.IGNORECASE)


def _get(url: str, timeout: int = 90) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "sentinel-eval"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


_TREE = f"https://api.github.com/repos/MHaggis/ClickGrab/git/trees/{CLICKGRAB_COMMIT}?recursive=1"
UNIT42_REPO = "PaloAltoNetworks/Unit42-timely-threat-intel"
UNIT42_COMMIT = "main"  # resolved to a SHA at download time and recorded
UNIT42_FILES = re.compile(r"(?i)clickfix|fake.?captcha|kongtuke|clearfake|smartapesg")
CACHE = ROOT / ".cache" / "cmdcheck-malicious.b64.json"


def _clickgrab_paths(offset: int = 0) -> tuple[list[str], list[str]]:
    tree = json.loads(_get(_TREE))["tree"]
    exports = sorted(t["path"] for t in tree if re.search(r"threat_intel/(clipboard_commands|download_cradles)_", t["path"]))
    reports = sorted(t["path"] for t in tree if re.fullmatch(r"nightly_reports/clickgrab_report_.*\.json", t["path"])
                     and t.get("size", 0) > 1000)  # smaller files are Git LFS pointers; skipped
    return exports, reports[offset::CLICKGRAB_EVERY]


_WINPATH = re.compile(r"^\"?[a-z]:\\[^\"]*\\(?=(?:powershell|pwsh|cmd|mshta|msiexec|conhost|rundll32|regsvr32|"
                      r"wscript|cscript|curl)(?:\.exe)?\"?\s)", re.IGNORECASE)


def _clean(c: str) -> str | None:
    c = (c or "").strip().lstrip(".").strip().rstrip("`;'\" ").strip()
    c = _WINPATH.sub("", c)
    c = re.sub(r"^((?:powershell|pwsh|cmd|mshta|msiexec|conhost|curl)(?:\.exe)?)\"", r"\1", c, flags=re.IGNORECASE)
    if len(c) >= 30 and _CMD_START.match(c) and "<" not in c[:200] and _SYNTAX.search(c) and not _PROSE.search(c):
        return c[:4000]
    return None


# A real command has shell syntax; write-ups also contain sentences that start with a program name.
_SYNTAX = re.compile(r"\s-{1,2}\w|\s/\w|\||;|&&|\$|%\w+%|://|\w@\w|['\"(]")
_PROSE = re.compile(r"\b(spawn\w*|connected|entries|referencing|executing|rewrote|observed|victims?|campaign|"
                    r"using\s+wmi|stdin|redirection|is\s+then|are\s+named|issuing|invoked|loading|runs\s+curl)\b"
                    r"|^\w+\s*=|^[A-Z0-9 &:/-]+$|\.\s*$", re.IGNORECASE)


def _commands_from_site(site: dict) -> list[str]:
    out = []
    for x in site.get("HighRiskCommands") or []:
        if isinstance(x, dict) and x.get("Command"):
            out.append(x["Command"])
    for x in site.get("PowerShellDownloads") or []:
        if isinstance(x, dict):
            out.append(x.get("FullMatch") or x.get("Context") or "")
    for x in (site.get("ClipboardCommands") or []) + (site.get("SuspiciousKeywords") or []):
        if isinstance(x, str):
            out.append(x)
    return [c for c in map(_clean, out) if c]


def _refang(t: str) -> str:
    return (t.replace("hxxp", "http").replace("hXXp", "http").replace("[.]", ".").replace("[:]", ":")
            .replace("[://]", "://"))


def _unit42() -> tuple[list[str], dict]:
    sha = json.loads(_get(f"https://api.github.com/repos/{UNIT42_REPO}/commits/{UNIT42_COMMIT}"))["sha"]
    tree = json.loads(_get(f"https://api.github.com/repos/{UNIT42_REPO}/git/trees/{sha}?recursive=1"))["tree"]
    files = sorted(t["path"] for t in tree if t["path"].endswith(".txt") and UNIT42_FILES.search(t["path"]))
    cmds = []
    for f in files:
        text = _get(f"https://raw.githubusercontent.com/{UNIT42_REPO}/{sha}/{urllib.request.quote(f)}").decode(
            "utf-8", "replace")
        for line in text.splitlines():
            line = _refang(re.sub(r"^[\s\-*>\u2013]+", "", line))
            # A command may follow a label such as "Simple with no echo prompt: ".
            candidates = [line] + [line.split(": ", 1)[1]] if ": " in line[:60] else [line]
            c = next((x for x in map(_clean, candidates) if x), None)
            if c:
                cmds.append(c)
    return cmds, {"repo": UNIT42_REPO, "license": "GPL-3.0 (used for measurement only, not redistributed)",
                  "commit": sha, "files": len(files)}


def load_malicious(refresh: bool = False) -> tuple[list[str], dict]:
    if CACHE.exists() and not refresh:
        d = json.loads(CACHE.read_text(encoding="utf-8"))
        return [base64.b64decode(c).decode("utf-8") for c in d["commands_b64"]], d["meta"]
    exports, reports = _clickgrab_paths()

    def fetch(path: str):
        try:
            return path, json.loads(_get(f"https://raw.githubusercontent.com/MHaggis/ClickGrab/{CLICKGRAB_COMMIT}/{path}",
                                         timeout=180))
        except Exception as e:  # noqa: BLE001 - reported, not fatal
            return path, e

    cg, failed = [], []
    with cf.ThreadPoolExecutor(6) as pool:
        for path, data in pool.map(fetch, exports + reports):
            if isinstance(data, Exception):
                failed.append(path)
            elif isinstance(data, list):
                for it in data:
                    v = it.get("value") if isinstance(it, dict) else None
                    if isinstance(v, str) and (c := _clean(v)):
                        cg.append(c)
            else:
                for site in data.get("sites", []):
                    cg.extend(_commands_from_site(site))
    u42, u42_meta = _unit42()
    meta = {"clickgrab": {"repo": "MHaggis/ClickGrab", "license": "Apache-2.0", "commit": CLICKGRAB_COMMIT,
                          "exports": len(exports), "nightly_reports": len(reports),
                          "every_nth_report": CLICKGRAB_EVERY, "failed": failed, "commands": len(cg)},
            "unit42": {**u42_meta, "commands": len(u42)}}
    cmds = cg + u42
    CACHE.parent.mkdir(exist_ok=True)
    # Stored base64-encoded so live malware commands stay inert on disk; decoded only in memory.
    CACHE.write_text(json.dumps({"meta": meta, "commands_b64": [base64.b64encode(c.encode()).decode() for c in cmds]}),
                     encoding="utf-8")
    return cmds, meta


def load_benign() -> tuple[list[str], dict]:
    cached = ROOT / ".cache" / f"tldr-{TLDR_COMMIT[:12]}.tar.gz"
    if cached.exists():
        raw = cached.read_bytes()
    else:
        raw = _get(f"https://codeload.github.com/tldr-pages/tldr/tar.gz/{TLDR_COMMIT}", timeout=180)
        cached.parent.mkdir(exist_ok=True)
        cached.write_bytes(raw)
    cmds = []
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:gz") as tar:
        for m in tar.getmembers():
            parts = m.name.split("/")
            if len(parts) == 4 and parts[1] == "pages" and parts[2] in TLDR_PLATFORMS and m.name.endswith(".md"):
                text = tar.extractfile(m).read().decode("utf-8", "replace")
                for line in text.splitlines():
                    if line.startswith("`") and line.endswith("`") and len(line) > 2:
                        cmds.append(re.sub(r"\{\{(.*?)\}\}", r"\1", line[1:-1]))
    return cmds, {"tldr_sha256": hashlib.sha256(raw).hexdigest()}


def family(cmd: str) -> str:
    t = cmd.lower()
    t = re.sub(r"[a-z][a-z0-9+.-]*://\S+", "URL", t)
    t = re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b", "IP", t)
    t = re.sub(r"(['\"]).*?\1", "STR", t)
    t = re.sub(r"\b[\w-]+(?:\.[\w-]+)+\b", "HOST", t)
    t = re.sub(r"\d+", "N", t)
    return re.sub(r"\s+", " ", t).strip()


def split_of(cmd: str) -> str:
    return "dev" if hashlib.sha256(family(cmd).encode()).digest()[0] % 2 == 0 else "heldout"


def dedupe(cmds: list[str]) -> list[str]:
    seen, out = set(), []
    for c in cmds:
        k = re.sub(r"\s+", " ", c.strip().lower())
        if k not in seen:
            seen.add(k)
            out.append(c)
    return out


def _rate(k: int, n: int) -> dict:
    lo, hi = wilson(k, n)
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "ci95": [round(lo, 4), round(hi, 4)]}


def score(groups: dict[str, list[str]]) -> dict:
    out = {}
    for label, cmds in groups.items():
        verdicts = [cmdcheck.check(c)["verdict"] for c in cmds]
        told = [cmdcheck.check(c, "told_by_page")["verdict"] for c in cmds]
        out[label] = {
            "n": len(cmds),
            "dangerous": _rate(sum(v == "DANGEROUS" for v in verdicts), len(cmds)),
            "flagged": _rate(sum(v in ("DANGEROUS", "SUSPICIOUS") for v in verdicts), len(cmds)),
            "dangerous_if_told_by_page": _rate(sum(v == "DANGEROUS" for v in told), len(cmds)),
        }
    return out


def load_fresh(known: set[str]) -> tuple[list[str], dict]:
    """ClickFix commands from nightly reports not used before, in families never seen before."""
    _, reports = _clickgrab_paths(offset=CLICKGRAB_EVERY // 2)
    cmds = []
    with cf.ThreadPoolExecutor(6) as pool:
        for data in pool.map(lambda p: json.loads(_get(
                f"https://raw.githubusercontent.com/MHaggis/ClickGrab/{CLICKGRAB_COMMIT}/{p}", timeout=180)), reports):
            for site in data.get("sites", []):
                cmds.extend(_commands_from_site(site))
    cmds = [c for c in dedupe(cmds) if family(c) not in known]
    return cmds, {"nightly_reports": len(reports), "offset": CLICKGRAB_EVERY // 2, "new_families": len(cmds)}


def run(split: str, refresh: bool = False) -> tuple[dict, dict]:
    mal, mal_meta = load_malicious(refresh)
    ben, ben_meta = load_benign()
    mal, ben = dedupe(mal), dedupe(ben)
    if split == "fresh":
        mal, fresh_meta = load_fresh({family(c) for c in mal})
        mal_meta = {**mal_meta, "fresh": fresh_meta}
        split_b = "heldout"  # everyday commands: the held-out half
    else:
        split_b = split
    inst = dedupe(INSTALLERS)
    pick = (lambda xs: xs) if split_b == "both" else (lambda xs: [x for x in xs if split_of(x) == split_b])
    groups = {"clickfix": mal if split == "fresh" else pick(mal), "tldr": pick(ben), "installers": inst}
    errors = {
        "missed_clickfix": [c for c in groups["clickfix"] if cmdcheck.check(c)["verdict"] != "DANGEROUS"],
        "flagged_tldr": [c for c in groups["tldr"] if cmdcheck.check(c)["verdict"] != "UNKNOWN"],
        "dangerous_installers": [c for c in inst if cmdcheck.check(c)["verdict"] == "DANGEROUS"],
    }
    result = {
        "split": split,
        "run_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "sources": {
            **mal_meta,
            "tldr": {"repo": "tldr-pages/tldr", "license": "CC BY 4.0", "commit": TLDR_COMMIT,
                     "platforms": list(TLDR_PLATFORMS), **ben_meta},
            "installers": "official install docs, hand-collected 2026-12 (all splits)",
        },
        "families": {"clickfix": len({family(c) for c in groups["clickfix"]})},
        "results": score(groups),
    }
    return result, errors


def _pct(r: dict) -> str:
    if not r["n"]:
        return "n/a"
    return f"{r['rate'] * 100:.1f}% ({r['k']}/{r['n']}; 95% CI {r['ci95'][0] * 100:.1f}%–{r['ci95'][1] * 100:.1f}%)"


def render_markdown(r: dict, title: str) -> str:
    res = r["results"]
    cg = r["sources"]["clickgrab"]
    u42 = r["sources"]["unit42"]
    lines = [
        f"# {title}", "",
        f"Paste-command checker (`core/cmdcheck.py`). Split: **{r['split']}**. Run {r['run_at']} with "
        "`python -m eval.evaluate_cmdcheck`.", "",
        "| Commands | Rated DANGEROUS | Flagged (DANGEROUS or SUSPICIOUS) | DANGEROUS when the user says a web page told them to run it |",
        "|---|---|---|---|",
        f"| ClickFix commands (ClickGrab live pages and Unit 42 write-ups), n={res['clickfix']['n']}, "
        f"{r['families']['clickfix']} families | {_pct(res['clickfix']['dangerous'])} | "
        f"{_pct(res['clickfix']['flagged'])} | {_pct(res['clickfix']['dangerous_if_told_by_page'])} |",
        f"| Everyday commands (tldr-pages), n={res['tldr']['n']} | {_pct(res['tldr']['dangerous'])} | "
        f"{_pct(res['tldr']['flagged'])} | {_pct(res['tldr']['dangerous_if_told_by_page'])} |",
        f"| Official one-line installers, n={res['installers']['n']} (same list in every split) | "
        f"{_pct(res['installers']['dangerous'])} | {_pct(res['installers']['flagged'])} | {_pct(res['installers']['dangerous_if_told_by_page'])} |",
        "",
        *([f"Fresh set: ClickFix commands from {r['sources']['fresh']['nightly_reports']} ClickGrab nightly reports not "
           "used before (offset sample), keeping only command families not seen in development; everyday commands "
           "are the held-out half.", ""] if r["split"] == "fresh" else []),
        "For ClickFix commands the target is DANGEROUS; for everyday commands, no flag; installers really "
        "download and run code, so a SUSPICIOUS warning is expected and DANGEROUS is an error.", "",
        "## Data", "",
        f"- ClickFix, live pages: [MHaggis/ClickGrab](https://github.com/MHaggis/ClickGrab) (Apache-2.0) at "
        f"`{cg['commit'][:12]}`: all {cg['exports']} daily command exports and every {cg['every_nth_report']}th of the "
        f"full nightly reports ({cg['nightly_reports']}); {cg['commands']} commands before de-duplication.",
        f"- ClickFix, campaign write-ups: [Unit 42 timely threat intel](https://github.com/{u42['repo']}) at "
        f"`{u42['commit'][:12]}`, {u42['files']} ClickFix files, {u42['commands']} command lines (refanged). "
        "GPL-3.0; used to measure, not redistributed.",
        "- Malicious commands are never committed; locally they are cached base64-encoded so they stay inert on disk.",
        f"- Everyday: [tldr-pages](https://github.com/tldr-pages/tldr) (CC BY 4.0) at `{r['sources']['tldr']['commit'][:12]}`, "
        "pages for common, Linux, macOS and Windows; `{{placeholders}}` replaced by their text.",
        "- Split by command family (URLs, hosts, numbers and strings masked), so one campaign's variants stay on one side.",
        "", "## Limits", "",
        "- ClickGrab finds commands with its own patterns, so commands it cannot extract are missing here too.",
        "- tldr examples are short and tidy; real admin scripts are longer and may trip more rules.",
        "- Commands are judged as text. The checker never runs them and cannot see what a downloaded file does.",
    ]
    return "\n".join(lines) + "\n"


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["dev", "heldout", "both", "fresh"], default="dev")
    ap.add_argument("--name")
    ap.add_argument("--title", default="Paste-command checker evaluation")
    ap.add_argument("--refresh", action="store_true", help="re-download the malicious commands")
    a = ap.parse_args(argv)
    result, errors = run(a.split, a.refresh)
    md = render_markdown(result, a.title)
    print(md)
    (ROOT / ".cache").mkdir(exist_ok=True)
    if a.split == "dev":  # error samples for tuning; never for held-out, never committed
        # Malware commands are stored defanged so they are inert as text.
        def defang(c):
            return c.replace("http", "hxxp").replace("iex", "i_e_x").replace("IEX", "I_E_X")
        (ROOT / ".cache" / "cmdcheck-errors-dev.json").write_text(
            json.dumps({k: [defang(c) for c in v] for k, v in errors.items()}, indent=1), encoding="utf-8")
    if a.name:
        DOCS.mkdir(parents=True, exist_ok=True)
        (DOCS / f"{a.name}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        (DOCS / f"{a.name}.md").write_text(md, encoding="utf-8")


if __name__ == "__main__":
    main()
