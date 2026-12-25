"""Repo Check as a GitHub Action: what would a pull request start on your computer?

The rules are those of the website (backend/core/repocheck.py). Everything from the pull
request is read through GitHub's API as text. Nothing is checked out, installed or run,
and everything that is printed is treated as written by an attacker.

A pull request is judged by what it adds. What was there before is not held against it.
"""
from __future__ import annotations

import asyncio
import html
import json
import os
import posixpath
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path

if os.environ.get("SENTINEL_PACKAGES"):
    sys.path.insert(0, os.environ["SENTINEL_PACKAGES"])
sys.path.insert(1, str(Path(__file__).resolve().parent.parent / "backend"))

import httpx  # noqa: E402

from core import deps, repocheck  # noqa: E402

MAX_SETTINGS = 400
MAX_LINKS = 800
MAX_LOCK = 30 * 1024 * 1024
MAX_LOCKS_TOTAL = 60 * 1024 * 1024
BATCH = 40
RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}
FAIL_ON = {"high": 3, "medium": 2, "never": 99}
SCRIPT = re.compile(r"\.(?:mjs|cjs|js|ts|py|sh|ps1|bat|cmd|rb)$", re.IGNORECASE)
PAGE = "https://github.com/Pranay-Kumar-02/sentinel-ai/tree/main/repo-check"
HEADLINE = {
    "DO_NOT_OPEN": "Do not open or install this",
    "LOOK_FIRST": "Look at this before you open or merge it",
    "INCOMPLETE": "A part could not be checked",
    "NOTHING_SUSPICIOUS": "No known attack found",
    "NOTHING_TO_READ": "Nothing here starts by itself",
}


class Problem(Exception):
    """The check itself did not work."""


# ── Printing text that an attacker may have written ─────────────────────────

def plain(text: object, limit: int = 300) -> str:
    """One line in which invisible and control characters can be seen."""
    out = "".join(c if c == " " or unicodedata.category(c)[0] not in "CZ" else " " if c in "\n\r\t" else f"\\u{{{ord(c):x}}}" for c in str(text)[:limit + 1])
    return out if len(str(text)) <= limit else out[:limit] + "…"


def say(text: str) -> None:
    """A log line that GitHub cannot mistake for a command (:: at the start, ##[ anywhere)."""
    text = re.sub(r"#(?=#\[)", "# ", text)
    print("| " + text if text.lstrip().startswith("::") else text)


def annotate(level: str, title: str, message: str, file: str = "", line: int = 1) -> None:
    def data(x):
        return plain(x, 900).replace("%", "%25").replace("##[", "# #[")

    def prop(x):
        return data(x).replace(":", "%3A").replace(",", "%2C")
    place = f"file={prop(file)},line={int(line)}," if file else ""
    print(f"::{level} {place}title={prop(title)}::{data(message)}")


def md(text: object, limit: int = 300) -> str:
    """Text for the job summary. Every sign that could be Markdown or HTML becomes a character code."""
    return re.sub(r"[^\w\s]", lambda m: f"&#{ord(m.group())};" if m.group().isascii() else html.escape(m.group()), plain(text, limit)).replace("_", "&#95;")


def code(text: object, limit: int = 300) -> str:
    return f"<code>{md(text, limit)}</code>"


def count(n: int, one: str, many: str = "") -> str:
    return f"{n:,} {one if n == 1 else many or one + 's'}"


# ── Reading a commit through the API ────────────────────────────────────────

@dataclass
class Snapshot:
    files: dict[str, str] = field(default_factory=dict)  # settings and lock files that were read
    blobs: dict[str, tuple[str, int]] = field(default_factory=dict)  # every path: content ID and size
    unread: dict[str, str] = field(default_factory=dict)  # files that matter but were not read, and why
    submodules: dict[str, str] = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)

    @property
    def scripts(self) -> dict[str, int]:
        return {p: size for p, (_, size) in self.blobs.items() if SCRIPT.search(p)}


class GitHub:
    def __init__(self, client: httpx.AsyncClient, repo: str):
        if not re.fullmatch(r"[\w.-]+/[\w.-]+", repo):
            raise Problem("GITHUB_REPOSITORY is not set.")
        self.client, self.repo, self.texts = client, repo, {}
        self.api = os.environ.get("GITHUB_API_URL", "https://api.github.com")
        self.graphql = os.environ.get("GITHUB_GRAPHQL_URL", "https://api.github.com/graphql")

    async def send(self, method: str, url: str, **kw) -> httpx.Response:
        for wait in (1, 3, None):
            try:
                res = await self.client.request(method, url, **kw)
                if res.status_code < 500 or wait is None:
                    break
            except httpx.HTTPError as exc:
                if wait is None:
                    raise Problem(f"GitHub could not be reached ({type(exc).__name__}).") from None
            await asyncio.sleep(wait)
        if res.status_code == 429 or (res.status_code == 403 and res.headers.get("x-ratelimit-remaining") == "0"):
            raise Problem("GitHub’s hourly limit for this repository was reached. Run the check again later.")
        return res

    async def get(self, path: str) -> dict:
        res = await self.send("GET", f"{self.api}/repos/{self.repo}/{path}")
        if res.status_code != 200:
            raise Problem(f"GitHub answered with error {res.status_code} for {path.split('?')[0]}. The workflow needs the permission contents: read.")
        return res.json()

    async def read(self, ids: list[str]) -> None:
        """Fill self.texts. Small files come in batches, because the token has 1,000 requests an hour."""
        ids = [i for i in dict.fromkeys(ids) if i not in self.texts and re.fullmatch(r"[0-9a-f]{40,64}", i)]
        owner, name = self.repo.split("/")

        async def batch(part: list[str]):
            fields = " ".join(f'b{n}: object(oid: "{i}") {{ ... on Blob {{ text isTruncated isBinary }} }}' for n, i in enumerate(part))
            query = f"query($owner: String!, $name: String!) {{ repository(owner: $owner, name: $name) {{ {fields} }} }}"
            res = await self.send("POST", self.graphql, json={"query": query, "variables": {"owner": owner, "name": name}})
            try:
                found = ((res.json() or {}).get("data") or {}).get("repository") or {}
            except ValueError:
                found = {}
            for n, i in enumerate(part):
                blob = found.get(f"b{n}") or {}
                if isinstance(blob.get("text"), str) and not blob.get("isTruncated") and not blob.get("isBinary"):
                    self.texts[i] = blob["text"]
        await asyncio.gather(*(batch(ids[n:n + BATCH]) for n in range(0, len(ids), BATCH)))
        await asyncio.gather(*(self.read_one(i) for i in ids if i not in self.texts))

    async def read_one(self, i: str) -> None:
        res = await self.send("GET", f"{self.api}/repos/{self.repo}/git/blobs/{i}", headers={"Accept": "application/vnd.github.raw+json"})
        if res.status_code != 200:
            raise Problem(f"GitHub answered with error {res.status_code} for a file.")
        raw = res.content
        self.texts[i] = raw.decode("utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8", "replace")

    async def tree(self, commit: str) -> tuple[list[dict], bool]:
        whole = await self.get(f"git/trees/{commit}?recursive=1")
        if not whole.get("truncated"):
            return whole["tree"], True
        # More than GitHub lists at once: the top level and every settings folder there, completely.
        top = (await self.get(f"git/trees/{commit}"))["tree"]
        for folder in [t for t in top if t["type"] == "tree" and t["path"].startswith(".")]:
            inner = await self.get(f"git/trees/{folder['sha']}?recursive=1")
            top += [{**t, "path": f"{folder['path']}/{t['path']}"} for t in inner["tree"]]
        return top, False


def _matters(path: str) -> bool:
    """Whether a link or submodule at this path would put settings where a tool looks for them."""
    inside = ("settings.json", "tasks.json", "mcp.json", "hooks.json", "devcontainer.json", "config.toml", "hooks/a.json", "a.json", "a.mdc")
    return repocheck.wanted(path) or any(repocheck.wanted(f"{path}/{name}") for name in inside)


async def listing(hub: GitHub, commit: str) -> Snapshot:
    """Every file of a commit, with links followed the way an editor would follow them."""
    tree, complete = await hub.tree(commit)
    snap = Snapshot()
    if not complete:
        snap.notes.append("The repository is too large for GitHub’s file list. Only the top level and the settings folders there were read.")
    snap.blobs = {t["path"]: (t["sha"], t.get("size") or 0) for t in tree if t["type"] == "blob" and t["mode"] != "120000"}
    snap.submodules = {t["path"]: t["sha"] for t in tree if t["type"] == "commit"}
    snap.unread = {p: "It is a submodule, so its content lies in another repository." for p in snap.submodules if _matters(p)}

    links = {t["path"]: t["sha"] for t in tree if t["mode"] == "120000"}
    if len(links) > MAX_LINKS:
        links = {p: i for p, i in links.items() if _matters(p)}
    await hub.read(list(links.values()))
    target = {p: posixpath.normpath(posixpath.join(posixpath.dirname(p), hub.texts[i].strip())) for p, i in links.items()}

    def real(path: str, depth: int = 0) -> str | None:
        """Where a path leads in the end, or None if the links go round in circles."""
        parts = path.split("/")
        for n in range(1, len(parts) + 1):
            step = "/".join(parts[:n])
            if step in target:
                return real(posixpath.normpath("/".join([target[step], *parts[n:]])), depth + 1) if depth < 20 else None
        return path

    ends = {p: real(p) for p in target}
    for link in [p for p in target if _matters(p)]:
        end = ends[link]
        start = "" if end == "." else f"{end}/"
        found = {}
        if end in snap.blobs:
            found[link] = snap.blobs[end]
        elif end:
            found = {f"{link}/{p[len(start):]}": b for p, b in snap.blobs.items() if p.startswith(start)}
            found |= {f"{link}/{p[len(start):]}": snap.blobs[e] for p, e in ends.items() if p.startswith(start) and e in snap.blobs}
        if found:
            snap.blobs = {**{p: b for p, b in found.items() if repocheck.wanted(p) or SCRIPT.search(p)}, **snap.blobs}
        else:
            snap.unread[link] = f"It is a link to {plain(target[link], 100)}, which is not in this repository."
    return snap


async def fill(hub: GitHub, snap: Snapshot, other: Snapshot | None) -> None:
    """Read the settings files, those that differ from the other commit first. Lock files that are equal in both are left out."""
    def equal(p):
        return bool(other) and other.blobs.get(p) == snap.blobs[p]
    settings, locks, total = [], [], 0
    for p in sorted((p for p in snap.blobs if repocheck.wanted(p)), key=lambda p: (equal(p), p.count("/"), p)):
        size = snap.blobs[p][1]
        if repocheck.is_lockfile(p):
            if equal(p):
                continue
            total += size
            if size > MAX_LOCK or total > MAX_LOCKS_TOTAL:
                snap.unread[p] = f"The lock file is too large ({size:,} bytes)."
            else:
                locks.append(p)
        elif size > repocheck.MAX_FILE_BYTES:
            snap.unread[p] = f"It is too large for a settings file ({size:,} bytes)."
        elif len(settings) >= MAX_SETTINGS:
            snap.unread[p] = f"There are more than {MAX_SETTINGS} settings files."
        else:
            settings.append(p)
    await hub.read([snap.blobs[p][0] for p in settings + locks])
    snap.files = {p: hub.texts[snap.blobs[p][0]] for p in settings + locks}


# ── The check ───────────────────────────────────────────────────────────────

def _run_key(r: dict) -> tuple:
    return r["moment"], r["tool"], r["name"], r["command"], r["file"]


async def compare(hub: GitHub, head: str, base: str | None) -> dict:
    """Judge a commit, or only what it adds to `base`."""
    new, old = await listing(hub, head), await listing(hub, base) if base else Snapshot()
    await fill(hub, new, old if base else None)
    await fill(hub, old, new)
    changed = {p for p, b in new.blobs.items() if old.blobs.get(p) != b}

    before = repocheck.check(old.files, old.scripts)
    now = repocheck.check(new.files, new.scripts)
    known_hits = {repocheck.hit_key(h) for h in before["hits"]}
    locks = {p: t for p, t in new.files.items() if repocheck.is_lockfile(p)}
    known = deps.locked({p: t for p, t in old.files.items() if repocheck.is_lockfile(p)}) if locks else set()
    packages = await deps.malicious(locks, known) if locks else None
    report = repocheck.report(new.files, new.scripts, packages, known_hits)

    unread = {p: why for p, why in new.unread.items() if old.unread.get(p) != why or p in changed or old.submodules.get(p) != new.submodules.get(p)}
    unread |= {e["file"]: e["error"] for e in now["errors"] if e["file"] in changed}
    seen = {_run_key(r) for r in before["runs"]}
    starts = [r for r in now["runs"] if _run_key(r) not in seen]
    # An old setting that starts a script, and a change to that script.
    touched = {}
    lower = {p.lower(): p for p in changed}
    for r in now["runs"]:
        for script in r["scripts"]:
            path = lower.get((repocheck._home(r["file"]) + script).lower())
            if path and _run_key(r) in seen:
                touched.setdefault(path, r)

    notes = list(new.notes)
    if packages:
        notes += packages["notes"]
    moved = [p for p, sha in new.submodules.items() if old.submodules.get(p) != sha and p not in unread]
    if moved:
        notes.append(f"{count(len(moved), 'submodule')} not looked into: {', '.join(moved[:5])}.")
    if base and any(p.startswith(".github/workflows/") for p in changed | (set(old.blobs) - set(new.blobs))):
        notes.append("Workflow files were changed as well. They run on GitHub, and this check does not read them.")
    verdict = report["verdict"]
    if unread and verdict != "DO_NOT_OPEN":
        verdict = "INCOMPLETE"
    return {"verdict": verdict, "findings": report["findings"], "starts": starts, "touched": touched, "unread": unread, "notes": notes,
            "read": report["files_read"], "packages": packages, "old": sum(repocheck.hit_key(h) in known_hits for h in now["hits"]),
            "head": head, "base": base, "limitations": report["limitations"]}


def fails(result: dict, fail_on: str) -> bool:
    """What could not be read fails too. Otherwise a broken file would be the way past this check."""
    worst = max((RANK[f["severity"]] for f in result["findings"]), default=0)
    return worst >= FAIL_ON[fail_on] or (bool(result["unread"]) and fail_on != "never")


# ── The report ──────────────────────────────────────────────────────────────

def summary(res: dict) -> str:
    out = [f"## {HEADLINE[res['verdict']]}", ""]
    what = "what this change adds" if res["base"] else "the whole repository"
    line = f"Repo Check looked at {what}, at commit {code(res['head'][:7])}. {count(res['read'], 'settings or lock file')} read as text, nothing was run."
    if res["packages"] and res["packages"]["checked"]:
        line += f" {count(res['packages']['checked'], 'new package version' if res['base'] else 'package version')} compared with the malware records of OSV.dev."
    out += [line, ""]
    if res["verdict"] == "DO_NOT_OPEN":
        out += ["**Do not check out this branch on your computer, not even to look at it.** Read it on GitHub. If you already opened or installed it, "
                f"follow the steps in the [guide]({PAGE}#if-it-was-already-opened).", ""]
    for f in res["findings"][:20]:
        out += [f"### {md(f['title'])}", "", f"Severity {f['severity']}, confidence {f['confidence']}. {md(f['confidence_reason'], 500)}", ""]
        places = f["evidence"]["locations"]
        out += [f"- {code(p['file'])} line {int(p['line'])}: {code(p['code'])}" for p in places[:10]]
        out += [f"- and {count(f['evidence']['count'] - 10, 'more place')}"] if f["evidence"]["count"] > 10 else []
        out += ["", md(f["explanation"], 900), "", f"**What to do:** {md(f['recommendation'].replace('steps below', 'steps in the guide'), 500)}", ""]
        out += [f"**It can be harmless:** {md(f['false_positive_notes'], 500)}", ""] if f["false_positive_notes"] else []
        out += [f"[Source]({f['source_url']})", ""] if re.fullmatch(r"https://[\w./-]+", f["source_url"] or "") else []
    if res["unread"]:
        out += ["### Not checked", "", "These files can start programs, and they could not be read. Look at them on GitHub before you merge.", ""]
        out += [f"- {code(p)}: {md(why)}" for p, why in list(res["unread"].items())[:20]] + [""]
    if res["starts"]:
        out += [f"### {'New: this would start' if res['base'] else 'This starts'} by itself", "", "Many honest projects do this, so it is a list and not a warning.", ""]
        for moment, label in repocheck.MOMENTS.items():
            runs = [r for r in res["starts"] if r["moment"] == moment]
            if runs:
                out += [f"**{label}**", ""] + [f"- {code(r['command'])} ({md(r['tool'])}, {md(r['name'])}, {code(r['file'])} line {int(r['line'])})" for r in runs[:15]]
                out += ([f"- and {len(runs) - 15} more"] if len(runs) > 15 else []) + [""]
    if res["touched"]:
        out += ["### Changed: scripts that already start by themselves", "", "This check does not read the scripts, so read these changes yourself.", ""]
        out += [f"- {code(p)}, started by {code(r['file'])}" for p, r in list(res["touched"].items())[:20]] + [""]
    out += ["### Limits", ""] + [f"- {md(n, 500)}" for n in res["notes"][:15]]
    out += [f"- {count(res['old'], 'older finding')} in the target branch, not counted against this change."] if res["base"] and res["old"] > 0 else []
    return "\n".join(out + [f"- {md(res['limitations'], 600)}", ""])


def show(res: dict, fail_on: str) -> None:
    say(f"{HEADLINE[res['verdict']]} ({res['verdict']}), {count(res['read'], 'file')} read at commit {res['head'][:7]}")
    for f in res["findings"][:10]:
        place = f["evidence"]["locations"][0]
        annotate("error" if RANK[f["severity"]] >= FAIL_ON[fail_on] else "warning", f["title"], f"{f['confidence_reason']} {f['recommendation'].replace('steps below', 'steps in the report of this run')}", place["file"], place["line"])
    for path, why in list(res["unread"].items())[:5]:
        annotate("warning" if fail_on == "never" else "error", "Repo Check could not read this file", why, path)
    for r in res["starts"][:8]:
        say(f"Starts by itself: {plain(r['command'], 200)} [{plain(r['file'], 200)}]")
    for path in list(res["touched"])[:5]:
        annotate("notice", "This script starts by itself", "Repo Check does not read scripts, so read this change yourself.", path)
    for note in res["notes"][:15]:
        say("Note: " + plain(note, 500))


async def commits(hub: GitHub, event: dict) -> tuple[str, str | None]:
    """(commit to judge, commit to compare with). Without a pull request the whole repository is judged."""
    pull, group = event.get("pull_request"), event.get("merge_group")
    if pull:
        head, base = pull["head"]["sha"], pull["base"]["sha"]
    elif group:
        head, base = group["head_sha"], group["base_sha"]
    else:
        head, base = os.environ.get("GITHUB_SHA", ""), None
    if not all(re.fullmatch(r"[0-9a-f]{40,64}", x) for x in (head, base or head)):
        raise Problem("The commit to check is not known.")
    if base:
        # The point where the branch began, so that later work on the target branch is not mistaken for the change.
        try:
            base = (await hub.get(f"compare/{base}...{head}?per_page=1"))["merge_base_commit"]["sha"]
        except Problem:
            pass  # without a common start, the target branch itself is the comparison
    return head, base


async def run(client: httpx.AsyncClient) -> dict:
    path = os.environ.get("GITHUB_EVENT_PATH")
    event = json.loads(Path(path).read_text(encoding="utf-8")) if path and Path(path).is_file() else {}
    hub = GitHub(client, os.environ.get("GITHUB_REPOSITORY", ""))
    return await compare(hub, *await commits(hub, event))


async def main(transport: httpx.AsyncBaseTransport | None = None) -> int:
    fail_on = os.environ.get("FAIL_ON", "high").strip().lower()
    token = os.environ.get("GITHUB_TOKEN", "")
    headers = {"User-Agent": "sentinel-repo-check", "X-GitHub-Api-Version": "2022-11-28", **({"Authorization": f"Bearer {token}"} if token else {})}
    try:
        if fail_on not in FAIL_ON:
            raise Problem("fail-on must be high, medium or never.")
        async with httpx.AsyncClient(timeout=30, headers=headers, transport=transport, limits=httpx.Limits(max_connections=8)) as client:
            res = await run(client)
    except (Problem, KeyError, TypeError) as exc:
        text = str(exc) if isinstance(exc, Problem) else "GitHub sent an answer that this check does not understand."
        annotate("error", "Repo Check did not run", f"{text} This is not a result about the code.")
        return 0 if fail_on == "never" else 2
    show(res, fail_on)
    for name, text in (("GITHUB_STEP_SUMMARY", summary(res)), ("GITHUB_OUTPUT", f"verdict={res['verdict']}\n")):
        if os.environ.get(name):
            with open(os.environ[name], "a", encoding="utf-8") as f:
                f.write(text)
    return int(fails(res, fail_on))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    sys.exit(asyncio.run(main()))
