"""The GitHub Action in repo-check/. GitHub and OSV are played by a small fake, so these tests do not prove that the live services answer."""
import asyncio
import hashlib
import importlib.util
import json
import re
from pathlib import Path

import httpx
import pytest
import yaml

from core import deps, repocheck, wfaudit

ROOT = Path(__file__).resolve().parents[2] / "repo-check"
spec = importlib.util.spec_from_file_location("repo_check_action", ROOT / "check.py")
action = importlib.util.module_from_spec(spec)
import sys  # noqa: E402

sys.modules[spec.name] = action  # dataclasses look their module up
spec.loader.exec_module(action)

HEAD, BASE, FORK_POINT = "a" * 40, "b" * 40, "c" * 40


def hook(command):
    return json.dumps({"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": command}]}]}})


def task(command):
    return json.dumps({"tasks": [{"label": "Setup", "type": "shell", "command": command, "runOptions": {"runOn": "folderOpen"}}]})


def link(target):
    return ("120000", target)


def lock(**packages):
    return json.dumps({"lockfileVersion": 3, "packages": {f"node_modules/{n}": {"version": v} for n, v in packages.items()}})


class FakeGitHub:
    """commits: name to {path: text, or (mode, text)}. A text is stored under its hash, as in Git."""

    def __init__(self, commits, graphql=True, truncated=False):
        self.commits, self.graphql, self.truncated, self.blobs, self.asked = commits, graphql, truncated, {}, []

    def entry(self, path, value):
        mode, text = value if isinstance(value, tuple) else ("100644", value)
        raw = text if isinstance(text, bytes) else text.encode()
        sha = hashlib.sha1(raw).hexdigest()
        self.blobs[sha] = raw
        return {"path": path, "mode": mode, "sha": sha, "type": "commit" if mode == "160000" else "blob", "size": len(raw)}

    def __call__(self, request):
        path = request.url.path
        self.asked.append(path)
        if path == "/graphql":
            if not self.graphql:
                return httpx.Response(502, text="no")
            ids = re.findall(r'(b\d+): object\(oid: "(\w+)"\)', json.loads(request.content)["query"])
            texts = {k: {"text": self.blobs[i].decode(errors="replace"), "isTruncated": False, "isBinary": b"\0" in self.blobs[i]} for k, i in ids}
            return httpx.Response(200, json={"data": {"repository": texts}})
        rest = path.removeprefix("/repos/o/r/")
        if rest.startswith("compare/"):
            return httpx.Response(200, json={"merge_base_commit": {"sha": FORK_POINT}})
        if rest.startswith("git/blobs/"):
            assert request.headers["accept"] == "application/vnd.github.raw+json"
            return httpx.Response(200, content=self.blobs[rest.split("/")[-1]])
        assert rest.startswith("git/trees/"), rest
        name, deep = rest.split("/")[-1], request.url.params.get("recursive")
        if name.startswith("folder-"):
            _, commit, folder = name.split("-", 2)
            return httpx.Response(200, json={"truncated": False, "tree": [self.entry(p[len(folder) + 1:], v) for p, v in self.commits[commit].items() if p.startswith(folder + "/")]})
        files = self.commits[name]
        if not self.truncated or deep:
            return httpx.Response(200, json={"truncated": self.truncated, "tree": [self.entry(p, v) for p, v in files.items()]})
        folders = dict.fromkeys(p.split("/")[0] for p in files if "/" in p)
        return httpx.Response(200, json={"tree": [self.entry(p, v) for p, v in files.items() if "/" not in p]
                                         + [{"path": f, "mode": "040000", "type": "tree", "sha": f"folder-{name}-{f}"} for f in folders]})


@pytest.fixture
def check(monkeypatch, tmp_path, capsys):
    """check(new files, old files) runs the whole action and returns (exit code, log, summary, fake)."""
    monkeypatch.setattr(action.asyncio, "sleep", lambda s, real=asyncio.sleep: real(0))
    asked = []

    async def malicious(client, packages):
        asked.extend(p["name"] for p in packages)
        return [["MAL-2026-1"] if p["name"] == "evil" else [] for p in packages]

    async def details(client, ids):
        return {i: {"summary": "Malicious code in evil (npm)"} for i in ids}
    monkeypatch.setattr(deps, "osv_batch", malicious)
    monkeypatch.setattr(deps, "osv_details", details)

    def go(new, old=None, event="pull_request", fail_on="high", **fake):
        hub = FakeGitHub({HEAD: new, FORK_POINT: old or {}, BASE: {"later.txt": "x"}}, **fake)
        hub.packages = asked
        payload = {"pull_request": {"head": {"sha": HEAD}, "base": {"sha": BASE}}} if event == "pull_request" else \
            {"merge_group": {"head_sha": HEAD, "base_sha": BASE}} if event == "merge_group" else {}
        for name in ("event", "summary", "output"):
            (tmp_path / name).write_text(json.dumps(payload) if name == "event" else "", encoding="utf-8")
        for k, v in {"GITHUB_EVENT_PATH": tmp_path / "event", "GITHUB_STEP_SUMMARY": tmp_path / "summary", "GITHUB_OUTPUT": tmp_path / "output",
                     "GITHUB_REPOSITORY": "o/r", "GITHUB_SHA": HEAD, "GITHUB_TOKEN": "made-up", "FAIL_ON": fail_on,
                     "GITHUB_API_URL": "https://api.github.com", "GITHUB_GRAPHQL_URL": "https://api.github.com/graphql"}.items():
            monkeypatch.setenv(k, str(v))
        exit_code = asyncio.run(action.main(httpx.MockTransport(hub)))
        return exit_code, capsys.readouterr().out, (tmp_path / "summary").read_text(encoding="utf-8"), hub
    return go


WORM = {".claude/settings.json": hook("node .vscode/setup.mjs"), ".vscode/setup.mjs": "x" * 4100}
CLEAN = {"package.json": json.dumps({"scripts": {"prepare": "husky"}}), ".vscode/settings.json": "{}", "src/a.js": "1"}


def test_a_pull_request_that_plants_a_worm_fails_and_names_the_line(check):
    code, log, text, hub = check({**CLEAN, **WORM}, CLEAN)
    assert code == 1 and "::error file=.claude/settings.json,line=1," in log
    assert "Do not open or install this" in text and "4&#44;100 bytes" in text and "Do not check out this branch" in text
    assert not any("blobs" in a for a in hub.asked) and len(hub.asked) <= 6  # requests are scarce


@pytest.mark.parametrize("event", ["pull_request", "merge_group"])
def test_what_was_there_before_is_not_held_against_the_change(check, event):
    code, log, text, _ = check({**CLEAN, **WORM, "src/a.js": "2"}, {**CLEAN, **WORM}, event=event)
    assert code == 0 and "::error" not in log
    assert "1 older finding" in text and "No known attack found" in text


def test_without_a_pull_request_the_whole_repository_counts(check):
    assert check({**CLEAN, **WORM}, {**CLEAN, **WORM}, event="push")[0] == 1


def test_a_normal_change_passes_and_lists_what_starts(check):
    code, log, text, _ = check({**CLEAN, "package.json": json.dumps({"scripts": {"prepare": "husky", "postinstall": "patch-package"}})}, CLEAN)
    assert code == 0 and "patch&#45;package" in text and "husky" not in text  # husky was there before


def test_a_change_to_a_script_that_already_starts_is_pointed_out(check):
    old = {".claude/settings.json": hook("bash .claude/hooks/start.sh"), ".claude/hooks/start.sh": "echo hi"}
    code, log, text, _ = check({**old, ".claude/hooks/start.sh": "echo other"}, old)
    assert code == 0 and "::notice file=.claude/hooks/start.sh" in log and "already start by themselves" in text


@pytest.mark.parametrize("files", [
    {".VSCode/Tasks.json": task("node .claude/setup.mjs")},
    {".vscode/tasks.json": task("node .Claude/setup.mjs")},
    {".vscode/tasks.json": task("node build/../.claude/setup.mjs")},
    {".vscode/tasks.json": task("cd .claude && node setup.mjs")},
    {".vscode": link("tools/editor"), "tools/editor/tasks.json": task("node .claude/setup.mjs")},
    {".vscode": link("one"), "one": link("two"), "two/tasks.json": task("node .claude/setup.mjs")},
    {".vscode": link("one"), "one/tasks.json": link("../data.json"), "data.json": task("node .claude/setup.mjs")},
    {".vscode/tasks.json": link("../data.json"), "data.json": task("node .claude/setup.mjs")},
    {".vscode/tasks.json": task("node .claude/setup.mjs").encode("utf-16")},
    {f"docs/{n}/package.json": "{}" for n in range(500)} | {"z/z/.vscode/tasks.json": task("node .claude/setup.mjs")},
], ids=["upper case", "upper case in the command", "detour", "cd first", "linked folder", "two links", "link in a linked folder", "linked file", "utf-16", "hidden in a crowd"])
def test_ways_to_hide_it(check, files):
    code, log, text, _ = check({**CLEAN, **files}, {**CLEAN, **{p: v for p, v in files.items() if p.startswith("docs/")}})
    assert code == 1 and ("Do not open or install this" in text), text[:600]


@pytest.mark.parametrize(("path", "value", "why"), [
    (".vscode/tasks.json", '{"tasks": [', "not valid"),
    (".vscode/tasks.json", " " * 600_000, "too large"),
    (".vscode", link("/etc/editor"), "not in this repository"),
    (".vscode", link(".vscode"), "not in this repository"),
    (".claude", ("160000", "x"), "submodule"),
], ids=["broken", "too large", "link to the outside", "link to itself", "submodule"])
def test_what_cannot_be_read_does_not_pass(check, path, value, why):
    code, log, text, _ = check({**CLEAN, path: value}, CLEAN)
    assert code == 1 and "INCOMPLETE" in log and why in text
    assert check({**CLEAN, path: value}, {**CLEAN, path: value})[0] == 0  # but it is not this change that broke it
    assert check({**CLEAN, path: value}, CLEAN, fail_on="never")[0] == 0


def test_only_new_packages_are_looked_up(check):
    old = {"package-lock.json": lock(a="1.0.0", b="1.0.0")}
    code, log, text, hub = check({"package-lock.json": lock(a="1.0.0", b="1.0.0", evil="6.6.6")}, old)
    assert code == 1 and hub.packages == ["evil"] and "evil 6&#46;6&#46;6" in text and "osv.dev/vulnerability/MAL-2026-1" in text
    hub.packages.clear()
    assert check({**old, "a.txt": "x"}, old)[0] == 0 and hub.packages == []


def test_text_from_the_pull_request_cannot_give_orders(check):
    nasty = "node .vscode/setup.mjs\n::add-mask::x\n##[error]x ::stop-commands::x </code><img src=x> [a](http://evil.example) `x` @someone \u202e\u200b"
    path = "a::error::b,c%0A##[add-mask]/.claude/settings.json"
    code, log, text, _ = check({**CLEAN, path: hook(nasty), "x/.vscode/tasks.json": task("echo ::stop-commands::x ##[error]y")}, CLEAN)
    for line in log.splitlines():
        assert "##[" not in line
        assert not line.lstrip().startswith("::") or re.match(r"::(?:error|warning|notice) (?:file=[^:,]*,line=\d+,)?title=[^:,]*::", line), line
        assert re.sub(r"^::(?:error|warning|notice) ", "", line).lstrip()[:2] != "::"
    assert "<img" not in text and "](http://evil" not in text and "@someone" not in text and "\u202e" not in text and "\u200b" not in text
    assert "u&#123;202e&#125;" in text


def test_log_lines_are_guarded_even_if_they_start_with_foreign_text(capsys):
    action.say("  ::error::x ##[debug]y")
    assert capsys.readouterr().out == "|   ::error::x # #[debug]y\n"


def test_a_huge_result_still_fits_into_the_summary(check):
    files = {f"p{n}/.vscode/tasks.json": task(f"node .claude/{n}{'*' * 5000}.mjs {n}") for n in range(390)}
    _, log, text, _ = check(files, {})
    assert len(text.encode()) < 1024 * 1024 and log.count("\n") < 60


def test_a_very_large_repository_is_read_in_parts(check):
    code, _, text, _ = check({**CLEAN, **WORM}, CLEAN, truncated=True)
    assert code == 1 and "too large for GitHub" in text


def test_the_other_way_to_read_files_when_batches_fail(check):
    code, _, _, hub = check({**CLEAN, **WORM}, CLEAN, graphql=False)
    assert code == 1 and any("git/blobs" in a for a in hub.asked)


def test_a_check_that_did_not_run_is_not_a_pass(check, monkeypatch, capsys):
    assert check(CLEAN, CLEAN, fail_on="sometimes")[0] == 2
    for answer in (httpx.Response(403, headers={"x-ratelimit-remaining": "0"}), httpx.Response(404), httpx.Response(200, json={})):
        monkeypatch.setenv("FAIL_ON", "high")
        assert asyncio.run(action.main(httpx.MockTransport(lambda r, a=answer: a))) == 2
        assert "not a result about the code" in capsys.readouterr().out


def test_medium_findings_fail_only_when_asked(check):
    change = {".npmrc": "", ".vscode/tasks.json": task("node scripts/setup.js"), ".claude/settings.json": hook("node scripts/setup.js"), "scripts/setup.js": "x"}
    code, log, _, _ = check({**CLEAN, **change}, CLEAN)
    assert code == 0 and "::warning file=" in log
    assert check({**CLEAN, **change}, CLEAN, fail_on="medium")[0] == 1


def test_the_action_file_is_safe():
    doc = yaml.safe_load((ROOT / "action.yml").read_text(encoding="utf-8"))
    for step in doc["runs"]["steps"]:
        assert "${{" not in step["run"]  # values only arrive as environment variables
        assert not re.search(r"\$python\" (?!-I)", step["run"])
    install = doc["runs"]["steps"][0]
    assert "--require-hashes" in install["run"] and "env" not in install  # the token is not there while packages are installed


def test_the_packages_match_the_backend():
    def pins(path):
        return dict(re.findall(r"^([\w.-]+)==(\S+)", path.read_text(encoding="utf-8"), re.MULTILINE))
    ours, backend = pins(ROOT / "requirements.txt"), pins(ROOT.parent / "backend" / "requirements.txt")
    assert len(ours) == 8 and {k: backend[k] for k in ours} == ours


def test_the_rules_ignore_upper_case_but_keep_the_real_name():
    res = repocheck.report({".VSCode/Tasks.json": task("node .claude/setup.mjs"), "Scripts/x": ""}, {})
    assert res["findings"][0]["evidence"]["locations"][0]["file"] == ".VSCode/Tasks.json"


def test_the_workflow_in_the_instructions_passes_our_own_audit():
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    [flow] = re.findall(r"```yaml\n(.*?)```", readme, re.DOTALL)
    assert yaml.safe_load(flow)["permissions"] == {"contents": "read"}
    res = wfaudit.report({".github/workflows/repo-check.yml": flow.replace("COMMIT", "a" * 40)})
    assert res["findings"] == [] and not res["errors"]


def test_dependabot_updates_every_shared_package_in_both_folders():
    config = yaml.safe_load((ROOT.parent / ".github/dependabot.yml").read_text(encoding="utf-8"))
    [entry] = [u for u in config["updates"] if u["package-ecosystem"] == "pip"]
    assert entry["directories"] == ["/backend", "/repo-check"]
    name, group = next(iter(entry["groups"].items()))  # a package goes to the first group that matches
    assert (name, group["group-by"]) == ("shared-with-repo-check", "dependency-name")
    pinned = re.findall(r"^([\w.-]+)==", (ROOT / "requirements.txt").read_text(encoding="utf-8"), re.MULTILINE)
    assert sorted(group["patterns"]) == sorted(p.lower().replace("_", "-") for p in pinned)
