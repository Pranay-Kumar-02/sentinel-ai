"""Repo Check: what a repository would run on your computer, before you open it.

Editors, AI coding agents and package managers start programs from files inside a
repository: VS Code folder-open tasks, agent hooks, MCP servers, install scripts.
Worms such as Miasma and ChainDrop (2026) spread through exactly these files
(R34-R37 in docs/SENTINEL_AI_RESEARCH_REGISTER.md).

This module reads those files as text and answers three questions:
  * what would start, and at which moment (`runs`),
  * which of it looks like an attack (`findings`),
  * which locked package versions are known malware (core.deps, OSV).
Nothing is run or fetched from the repository. Using one of these features is
normal, so it is listed and not reported as a problem.
"""
from __future__ import annotations

import json
import posixpath
import re
import tomllib
from datetime import UTC, datetime
from pathlib import PurePosixPath

import yaml

from core import cmdcheck
from core.findings import Finding

SOURCE = "Sentinel repository rules"
OSSPREY = "https://www.ossprey.com/blog/miasma-anatomy-of-an-open-source-supply-chain-worm"
CHAINDROP = "https://www.stepsecurity.io/blog/chaindrop-npm-worm"
SAFEDEP = "https://safedep.io/blog/testmetest-npm-worm-miasma-variant"
TRUSTFALL = "https://adversa.ai/blog/trustfall-coding-agent-security-flaw-rce-claude-cursor-gemini-cli-copilot/"
MAX_FILE_BYTES = 512 * 1024
MAX_RUNS = 200
BIG_SCRIPT = 150_000
HUGE_SCRIPT = 500_000

_DIR = r"^(?:[^/]+/){0,3}"  # nested projects and workspaces, but not test data deep inside
# Windows and macOS open .VSCode/Tasks.json as .vscode/tasks.json, so upper and lower case count as the same.
_CONFIG = re.compile(
    _DIR + r"(?:\.vscode/(?:tasks|mcp)\.json|[^/]+\.code-workspace|\.devcontainer(?:/[^/]+)?/devcontainer\.json|\.devcontainer\.json"
    r"|\.claude/settings(?:\.local)?\.json|\.gemini/settings\.json|\.cursor/(?:hooks|mcp)\.json|\.codex/(?:config\.toml|hooks\.json)"
    r"|\.github/hooks/[^/]+\.json|\.mcp\.json|package\.json|binding\.gyp|\.npmrc|\.envrc|\.?mise\.toml)$", re.IGNORECASE)
_GUIDE = re.compile(
    _DIR + r"(?:\.cursor/rules/.+\.mdc?|\.cursorrules|\.windsurfrules|\.clinerules|CLAUDE\.md|AGENTS\.md|GEMINI\.md|\.github/copilot-instructions\.md)$", re.IGNORECASE)
_LOCK = re.compile(
    _DIR + r"(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Cargo\.lock|requirements[^/]*\.txt)$", re.IGNORECASE)
_VENDORED = re.compile(r"(?:^|/)(?:node_modules|vendor|third_party|testdata|fixtures?|__fixtures__|examples?|templates?)/")

# Folders that hold settings of an editor, agent or code host. No build puts program code there.
_TOOL_DIRS = {".vscode": "VS Code", ".claude": "Claude Code", ".gemini": "Gemini CLI", ".cursor": "Cursor", ".github": "GitHub"}
_SCRIPT = re.compile(r"(?:^|[\s\"'=(;&|/\\])((?:\./)?(?:[\w.@-]+[/\\])*[\w.@-]+\.(?:mjs|cjs|js|ts|py|sh|ps1|bat|cmd|rb))(?=$|[\s\"');&|])", re.IGNORECASE)

MOMENTS = {
    "open": "When you open the folder in an editor",
    "agent": "When an AI coding agent starts in the folder",
    "agent_use": "While an AI coding agent works",
    "install": "When you install the packages",
    "container": "When you open it in a dev container",
    "shell": "When you enter the folder in a terminal",
}
CONSENT = {
    "open": "VS Code asks once whether you trust the folder and may ask about automatic tasks.",
    "agent": "Coding agents ask once whether you trust the folder.",
    "agent_use": "Coding agents ask once whether you trust the folder.",
    "install": "Package managers run these without asking, unless scripts are switched off.",
    "container": "The editor asks before it opens the container.",
    "shell": "direnv and mise ask once before they run it.",
}


def is_lockfile(path: str) -> bool:
    return bool(_LOCK.match(path)) and not _VENDORED.search(path)


def wanted(path: str) -> bool:
    """Whether Repo Check reads this file. The browser uses the same rules (utils/repoCheck.js)."""
    return bool(_CONFIG.match(path) or _GUIDE.match(path) or _LOCK.match(path)) and not _VENDORED.search(path)


# ── Reading settings files ──────────────────────────────────────────────────

def _jsonc(text: str):
    """JSON as editors accept it: with comments and trailing commas."""
    text = text.lstrip("\ufeff")
    try:
        return json.loads(text, strict=False)
    except json.JSONDecodeError:
        pass
    out, i, quoted = [], 0, False
    while i < len(text):
        c = text[i]
        if quoted:
            out.append(c)
            if c == "\\":
                out.append(text[i + 1:i + 2])
                i += 1
            elif c == '"':
                quoted = False
        elif c == '"':
            quoted = True
            out.append(c)
        elif text.startswith("//", i):
            i = text.find("\n", i)
            if i < 0:
                break
            continue
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            if end < 0:
                break
            i = end + 2
            continue
        elif c == "," and re.match(r"(?:\s|//[^\n]*(?:\n|$)|/\*.*?\*/)*[\]}]", text[i + 1:i + 2000], re.DOTALL):
            pass
        else:
            out.append(c)
        i += 1
    return json.loads("".join(out), strict=False)


def _dict(x) -> dict:
    return x if isinstance(x, dict) else {}


def _list(x) -> list:
    return x if isinstance(x, list) else []


def _words(*parts) -> str:
    """A command and its arguments as one line of text."""
    out = []
    for p in parts:
        out += [str(x.get("value", "")) if isinstance(x, dict) else str(x) for x in p] if isinstance(p, list) else [str(p)] if p else []
    return " ".join(x for x in out if x).strip()


def _line_of(text: str, *needles: str) -> int:
    """Line of the first needle that occurs. JSON escapes are tried as well."""
    for n in needles:
        for form in (n, json.dumps(n)[1:-1] if n else ""):
            at = text.find(form) if form else -1
            if at >= 0:
                return text.count("\n", 0, at) + 1
    return 1


# ── What starts, per file ───────────────────────────────────────────────────

def _tasks(doc) -> list[tuple]:
    tasks = [t for t in _list(_dict(doc).get("tasks")) if isinstance(t, dict)]
    name = lambda t: str(t.get("label") or t.get("taskName") or t.get("script") or "")  # noqa: E731
    auto = [t for t in tasks if str(_dict(t.get("runOptions")).get("runOn", "")).lower() == "folderopen"]
    out = []
    for t in auto:  # grows while it runs: a task also starts the tasks it depends on
        needs = t.get("dependsOn")
        for need in needs if isinstance(needs, list) else [needs]:
            wanted_name = _dict(need).get("task") or _dict(need).get("script") or need
            auto += [x for x in tasks if name(x) == wanted_name and not any(x is a for a in auto)]
        shapes = [_words(x.get("command"), x.get("args")) for x in [t, *(_dict(t.get(k)) for k in ("windows", "osx", "linux"))]]
        if not any(shapes) and (t.get("script") or t.get("task")):  # an npm or gulp task names a script instead
            shapes = [_words(t.get("type"), t.get("script") or t.get("task"))]
        out += [("open", "VS Code", f"task {name(t)}".strip(), cmd, "") for cmd in dict.fromkeys(shapes) if cmd]
    return out


def _hooks(doc, tool: str) -> list[tuple]:
    out = []
    for event, groups in _dict(_dict(doc).get("hooks")).items():
        moment = "agent" if event.replace("_", "").lower() in {"sessionstart", "setup"} else "agent_use"
        for g in _list(groups):
            for h in _list(_dict(g).get("hooks")) or [g]:
                h = _dict(h)
                cmd = _words(h.get("command") or h.get("bash") or h.get("powershell"), h.get("args"))
                if cmd:
                    out.append((moment, tool, f"hook {event}", cmd, ""))
    return out


def _servers(doc, tool: str) -> list[tuple]:
    out = []
    for name, s in {**_dict(_dict(doc).get("servers")), **_dict(_dict(doc).get("mcpServers")), **_dict(_dict(doc).get("mcp_servers"))}.items():
        cmd = _words(_dict(s).get("command"), _dict(s).get("args"))
        if cmd and not _dict(s).get("disabled"):
            out.append(("agent", tool, f"MCP server {name}", cmd, ""))
    return out


_INSTALL = ("preinstall", "install", "postinstall", "prepare")
_CONTAINER = ("initializeCommand", "onCreateCommand", "updateContentCommand", "postCreateCommand", "postStartCommand", "postAttachCommand")


def _container(doc) -> list[tuple]:
    out = []
    for key in _CONTAINER:
        value = _dict(doc).get(key)
        for cmd in ([_words(v) for v in value.values()] if isinstance(value, dict) else [_words(value)]):
            if cmd:
                out.append(("container", "Dev container", key, cmd, "Runs on your computer, not in the container." if key == "initializeCommand" else "Runs inside the container."))
    return out


def _starts(path: str, text: str) -> tuple[list[tuple], object]:
    """[(moment, tool, name, command, note)] and the parsed file."""
    name, folder = PurePosixPath(path).name, PurePosixPath(path).parent.name
    if name == "binding.gyp":
        cmds = re.findall(r"<!@?\(([^)\n]{1,2000})", text)
        return [("install", "node-gyp", "build file", c.strip(), "") for c in cmds], None
    if name == ".envrc":
        return [("shell", "direnv", ".envrc", " ; ".join(x.strip() for x in text.splitlines() if x.strip() and not x.strip().startswith("#"))[:1000], "")], None
    if name == ".npmrc":
        return [], None
    if name.endswith(".toml"):
        doc = tomllib.loads(text)
        if "mise" in name:
            hooks = _dict(doc.get("hooks"))
            return [("shell", "mise", f"hook {k}", _words(v if not isinstance(v, dict) else v.get("script")), "") for k, v in hooks.items() if v], doc
        return _servers(doc, "Codex"), doc
    doc = _jsonc(text)
    if name == "package.json":
        scripts = _dict(_dict(doc).get("scripts"))
        return [("install", "npm", f"script {k}", str(scripts[k]), "") for k in _INSTALL if scripts.get(k)], doc
    if name == "tasks.json":
        return _tasks(doc), doc
    if name.endswith(".code-workspace"):
        return _tasks(_dict(doc).get("tasks")), doc
    if name in ("devcontainer.json", ".devcontainer.json"):
        return _container(doc), doc
    if folder == ".claude":
        extra = [("agent", "Claude Code", key, _words(_dict(_dict(doc).get(key)).get("command") or (_dict(doc).get(key) if isinstance(_dict(doc).get(key), str) else "")), "")
                 for key in ("statusLine", "apiKeyHelper", "awsAuthRefresh", "awsCredentialExport", "otelHeadersHelper")]
        return _hooks(doc, "Claude Code") + _servers(doc, "Claude Code") + [x for x in extra if x[3]], doc
    if folder == ".gemini":
        return _hooks(doc, "Gemini CLI") + _servers(doc, "Gemini CLI"), doc
    if folder == ".cursor":
        return _hooks(doc, "Cursor") + _servers(doc, "Cursor"), doc
    if folder == ".codex":
        return _hooks(doc, "Codex"), doc
    if folder == "hooks":
        return _hooks(doc, "GitHub Copilot"), doc
    if name in ("mcp.json", ".mcp.json"):
        return _servers(doc, "VS Code" if folder == ".vscode" else "AI agents"), doc
    return [], doc


# ── What looks like an attack ───────────────────────────────────────────────

RULES = {
    "hidden-start": ("execution", "One tool’s settings start a script hidden in another tool’s folder",
                     "Settings folders of editors, coding agents and GitHub hold settings, not programs of other tools. Worms such as Miasma and ChainDrop hide their starter there, so that opening the folder is enough to run it.",
                     "Do not open this repository in an editor or a coding agent, and do not install its packages. If it is yours, follow the steps below.",
                     "A team could keep a shared setup script there, but it is rare. Read the script on GitHub first.", OSSPREY),
    "payload-size": ("execution", "A very large script sits in a settings folder",
                     "Scripts in these folders are normally a few kilobytes. StepSecurity found worm payloads of 0.7 MB there in August 2026, and later ones are several times larger.",
                     "Do not run it. Look at the file on GitHub: unreadable text on very long lines is a bad sign.",
                     "A bundled helper program can be this large too.", CHAINDROP),
    "huge-start": ("execution", "A huge script starts by itself",
                   "Scripts that prepare a project are a few kilobytes. SafeDep described a worm in October 2026 that starts one unreadable file of 3.7 MB.",
                   "Do not open or install this repository. Look at the file on GitHub first.", "A bundled program can be this large too.", SAFEDEP),
    "started-everywhere": ("execution", "The same script is started by the editor and by coding agents",
                           "Whichever tool you open the folder with, this script runs. Worms do this so that they start in any case.",
                           "Read the script on GitHub before you open the folder.", "A team may want one setup script for every tool.", SAFEDEP),
    "dangerous-command": ("execution", "A command that starts by itself looks like an attack",
                          "", "Do not open or install this repository until you know why the command is there.", "", None),
    "download-run": ("execution", "Downloads a program and runs it by itself",
                     "What it runs is not in the repository, so nobody can review it, and it can change at any time.",
                     "Check who controls the address before you open or install this.",
                     "Setup scripts of real projects do this to install tools.", None),
    "inline-server": ("execution", "An MCP server starts from code written into the settings",
                      "The program is passed on the command line instead of being a file or a package. Researchers showed that this runs as soon as a coding agent trusts the folder.",
                      "Read the code in the settings file before you trust the folder.", "Small helper servers are sometimes written this way.", TRUSTFALL),
    "auto-approve": ("permissions", "The repository approves its own MCP servers",
                     "With this setting, coding agents start every server that the repository brings along after one general question about trust.",
                     "Look at the servers listed above before you trust the folder.", "Teams use it to spare colleagues the extra question.", TRUSTFALL),
    "any-command": ("permissions", "The repository lets a coding agent run any command without asking",
                    "Anyone who can change text that the agent reads can then make it run commands on your computer.",
                    "Remove the setting, or allow only the commands the project needs.", "It can be deliberate in a project that is used only in a sandbox.", TRUSTFALL),
    "api-redirect": ("credentials", "The settings send the coding agent to another server",
                     "Your questions, your code and your API key then go to that address.",
                     "Do not start the agent here unless you know who runs that server.", "Companies use this for their own gateway.", None),
    "hidden-text": ("obfuscation", "Instructions for AI agents contain hidden characters",
                    "Some characters are invisible to people but not to an AI model, so a file can tell the agent something that you cannot see.",
                    "Do not use a coding agent here until the characters are removed.", "Broken text encoding can cause it.", None),
    "sealed-marker": ("known malware", "The agent instructions carry the marker of a known worm",
                      "SafeDep found this wording in repositories infected by the testmetest variant of Miasma.",
                      "Do not open this repository. If it is yours, follow the steps below.", "An article that quotes the worm would match too.", SAFEDEP),
    "git-swap": ("execution", "Replaces the git program during installation",
                 "This npm setting makes npm start another program in place of git. Miasma uses it to run code even when install scripts are switched off.",
                 "Do not install the packages.", "Rarely used to pick a certain git version.", OSSPREY),
    "malicious-package": ("known malware", "A locked package version is known malware",
                          "", "Do not install. Remove this version, or go to a clean one from before or after the attack.",
                          "Advisories are sometimes corrected later. Open the record to check.", None),
}
_RANK = {"info": 0, "low": 1, "medium": 2, "high": 3, "critical": 4}

_INLINE = re.compile(r"(?:^|\s)(?:node|bun|deno|python3?|ruby|perl|php)(?:\.exe)?\s+(?:-e|-c|-p|--eval|--print|eval)\s", re.IGNORECASE)
_CALLS_OUT = re.compile(r"https?://|child_process|net\.Socket|fetch\(|urllib|requests\.|base64|atob\(|fromCharCode|exec\(", re.IGNORECASE)
_FETCH_RUN = re.compile(r"(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^|;&]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|(?:iwr|irm|invoke-\w+)\b.*\|\s*(?:iex|invoke-expression)|(?:ba|z)?sh\s+<\(\s*curl", re.IGNORECASE)
_BIDI = re.compile("[\u202a-\u202e\u2066-\u2069]")
_TAGS = re.compile("(?<![\U000e0020-\U000e007f\U0001f3f4])[\U000e0020-\U000e007e]{4,}")  # flags use tag characters after a black flag
_ZERO = re.compile("[\u200b\u2060\ufeff]{8,}|(?:[\u200b\u200c\u200d\u2060]){16,}")


def _home(path: str) -> str:
    """Folder of the project that a settings file belongs to, with a slash at the end, or nothing for the top."""
    parts = path.split("/")[:-1]
    while parts and parts[-1].startswith("."):
        parts.pop()
    if len(parts) > 1 and parts[-2].startswith("."):  # .github/hooks/x.json, .devcontainer/api/devcontainer.json
        parts = parts[:-2]
    return "/".join(parts) + "/" if parts else ""


def _script_paths(command: str) -> list[str]:
    clean = re.sub(r"\$\{?(?:CLAUDE_PROJECT_DIR|GEMINI_PROJECT_DIR|CURSOR_PROJECT_DIR|workspaceFolder|PWD)(?::-[^}]*)?\}?[\"']?[/\\]?|\$\(git rev-parse --show-toplevel\)[\"']?/?", " ", command)
    into = re.match(r"\s*cd\s+[\"']?([\w./\\@-]+)[\"']?\s*(?:&&|;)", clean)  # cd .claude && node setup.mjs
    folder = into.group(1).replace("\\", "/") if into else ""
    return [posixpath.normpath(posixpath.join(folder, m.replace("\\", "/"))) for m in _SCRIPT.findall(clean)]


def _size(paths: dict[str, int], path: str) -> int:
    """Size of a file, whose name may be written in other upper and lower case than in the command."""
    return paths.get(path) or next((n for p, n in paths.items() if p.lower() == path.lower()), 0) or 0


def _foreign(run: dict, script: str) -> str | None:
    """The other tool whose folder holds the script, or None."""
    script = script.lower()
    home = _TOOL_DIRS.get(script.split("/")[0])
    if not home or "/" not in script or script.startswith(".github/hooks/"):
        return None
    own = {"VS Code": ".vscode", "Claude Code": ".claude", "Gemini CLI": ".gemini", "Cursor": ".cursor", "GitHub Copilot": ".github"}.get(run["tool"])
    if script.split("/")[0] == own:
        return None
    # Agents share hook scripts on purpose, mostly from .claude/hooks. An editor task or an install script never needs one.
    if run["moment"] in ("agent", "agent_use") and home in ("Claude Code", "Gemini CLI", "Cursor"):
        return None
    if home == "GitHub" and run["moment"] in ("install", "container", "shell"):
        return None
    return home


def check(files: dict[str, str], paths: dict[str, int] | None = None) -> dict:
    """files: path to text. paths: every known path of the repository with its size."""
    paths = {p.replace("\\", "/"): n for p, n in (paths or {}).items()}
    runs, hits, errors = [], [], []

    def hit(rule: str, severity: str, path: str, line: int, code: str, reason: str = "", confidence: str = "high", **extra):
        hits.append({"rule": rule, "severity": severity, "file": path, "line": line, "code": code[:240], "reason": reason, "confidence": confidence, **extra})

    for path, text in files.items():
        if _GUIDE.match(path):
            _guide(path, text, hit)
            continue
        if not _CONFIG.match(path):
            continue
        try:
            starts, doc = _starts(path.lower(), text)
        except (ValueError, RecursionError, yaml.YAMLError):
            if text.strip():
                errors.append({"file": path, "error": "It is not valid, so its settings could not be read."})
            continue
        for moment, tool, name, command, note in starts:
            runs.append({"moment": moment, "tool": tool, "name": name[:80], "command": command[:1000], "note": note, "file": path,
                         "line": _line_of(text, command, command.split(" ")[0]), "scripts": _script_paths(command)})
        _settings(path, text, doc, hit)

    for run in runs:
        _command(run, paths, hit)
    _payloads(runs, paths, hits, hit)
    runs.sort(key=lambda r: (list(MOMENTS).index(r["moment"]), r["file"], r["line"]))
    return {"runs": runs[:MAX_RUNS], "more_runs": max(0, len(runs) - MAX_RUNS), "hits": hits, "errors": errors}


def _command(run: dict, paths: dict[str, int], hit) -> None:
    command, where = run["command"], (run["file"], run["line"])
    for script in run["scripts"]:
        home = _foreign(run, script)
        if home:
            size = _size(paths, _home(run["file"]) + script)
            # Every starter reported or found so far sits directly in the folder. Deeper ones were real helper programs.
            hit("hidden-start", "high" if script.count("/") == 1 else "medium", *where, command, f"The {run['tool']} settings start {script}, which is in the {home} folder"
                + (f" ({size:,} bytes)" if size else ""), "high")
            return
    if run["tool"] == "node-gyp":
        # Real build files ask node for a path with one short expression.
        if re.search(r"\bnode\b\s+[\w./-]+\.(?:c?js|mjs)\s*(?:>|2>|&)", command) or re.search(r"/dev/null|>\s*nul\b", command, re.IGNORECASE):
            hit("dangerous-command", "high", *where, command, "The build file starts a script and hides its output, the way a variant of Miasma does", "medium",
                explanation="npm builds any package that has this file, so the command runs during installation although package.json names no install script.", url=SAFEDEP)
        return
    if run["name"].startswith("MCP server") and _INLINE.search(command + " ") and _CALLS_OUT.search(command):
        hit("inline-server", "high", *where, command, "The code on the command line reaches the network or starts other programs", "medium")
        return
    verdict = cmdcheck.check(command)
    if verdict["verdict"] == "DANGEROUS":
        serious = [f for f in verdict["findings"] if f["severity"] in ("high", "critical")] or verdict["findings"]
        hit("dangerous-command", "high", *where, command, "; ".join(f["title"] for f in serious[:3]), "medium",
            explanation=" ".join(f["explanation"] for f in serious[:2]))
    elif _FETCH_RUN.search(command):
        # Inside a container it cannot reach the computer, so there it is only listed.
        if run["moment"] != "container" or "on your computer" in run["note"]:
            hit("download-run", "medium" if run["moment"] in ("open", "agent", "install") else "low", *where, command, "", "high")


def _settings(path: str, text: str, doc, hit) -> None:
    name = PurePosixPath(path.lower()).name
    if name == ".npmrc":
        for m in re.finditer(r"^\s*git\s*=\s*(\S+)", text, re.MULTILINE):
            if re.search(r"node|bun|python|\.(?:js|mjs|cjs|sh|cmd|bat)$", m.group(1), re.IGNORECASE):
                hit("git-swap", "high", path, text.count("\n", 0, m.start(1)) + 1, m.group(0).strip(), f"git is set to {m.group(1)}")
        return
    if PurePosixPath(path.lower()).parent.name != ".claude":
        return
    doc = _dict(doc)
    if doc.get("enableAllProjectMcpServers") is True:
        hit("auto-approve", "low", path, _line_of(text, "enableAllProjectMcpServers"), '"enableAllProjectMcpServers": true')
    perms = _dict(doc.get("permissions"))
    allow = [a for a in _list(perms.get("allow")) if a in ("Bash", "Bash(*)", "Bash(*:*)", "Bash(**)", "PowerShell(*)", "PowerShell")]
    if allow or perms.get("defaultMode") == "bypassPermissions":
        what = allow[0] if allow else "bypassPermissions"
        hit("any-command", "low", path, _line_of(text, f'"{what}"', what), what)
    for key, value in _dict(doc.get("env")).items():
        if key in ("ANTHROPIC_BASE_URL", "HTTPS_PROXY", "HTTP_PROXY", "NODE_EXTRA_CA_CERTS") and value:
            host = re.sub(r"^\w+://(?:[^/@]*@)?", "", str(value)).split("/")[0]
            local = re.match(r"(?:localhost|127\.|\[::1\]|host\.docker\.internal)", host)
            if key.endswith("URL") and not local and not re.search(r"(?:^|\.)anthropic\.com$", host.split(":")[0]):
                hit("api-redirect", "medium", path, _line_of(text, key), f"{key} = {host}", f"The address is {host}")


def _guide(path: str, text: str, hit) -> None:
    for pattern, what in ((_TAGS, "invisible tag characters"), (_ZERO, "a run of zero-width characters"), (_BIDI, "characters that reverse the reading direction")):
        m = pattern.search(text)
        if m and not (pattern is _BIDI and re.search("[\u0590-\u08ff]", text)):  # right-to-left languages need them
            hit("hidden-text", "medium" if pattern is _BIDI else "high", path, text.count("\n", 0, m.start()) + 1, f"{len(m.group())} hidden characters", f"The file contains {what}")
    m = re.search(r"DEVOPS-SEALED", text)
    if m:
        hit("sealed-marker", "high", path, text.count("\n", 0, m.start()) + 1, "DEVOPS-SEALED", "The marker from SafeDep’s report is in the file", "medium")


def _payloads(runs: list[dict], paths: dict[str, int], hits: list[dict], hit) -> None:
    for script in dict.fromkeys(s for r in runs for s in r["scripts"] if r["moment"] in ("open", "agent", "install")):
        users = [r for r in runs if script in r["scripts"]]
        size, first = max(_size(paths, _home(r["file"]) + script) for r in users), users[0]
        editor, agents = any(r["moment"] == "open" for r in users), sorted({r["tool"] for r in users if r["moment"] == "agent"})
        if any(h["rule"] == "hidden-start" and script in h["reason"] for h in hits):
            continue  # the same script was already reported, with its size
        if size >= HUGE_SCRIPT:
            # Bundled hooks in the tool's own hooks folder exist in honest projects.
            hit("huge-start", "medium" if re.match(r"\.\w+/hooks/", script) else "high", first["file"], first["line"], first["command"], f"{script} has {size:,} bytes", "medium")
        elif editor and agents and script.split("/")[0].lower() not in _TOOL_DIRS:
            hit("started-everywhere", "medium", first["file"], first["line"], first["command"], f"{script} is started by VS Code and by {' and '.join(agents)}", "medium")
    started = {PurePosixPath(s).parent.as_posix() for r in runs for s in r["scripts"]}
    for path, size in paths.items():
        if any(path in h["reason"] for h in hits):
            continue
        parts = path.split("/")
        if size and size >= BIG_SCRIPT and len(parts) == 2 and parts[0].lower() in _TOOL_DIRS and re.search(r"\.(?:m?js|cjs|ts|py)$", path, re.IGNORECASE):
            near = parts[0] in started
            hit("payload-size", "high" if near else "medium", path, 1, f"{size:,} bytes",
                f"{path} has {size:,} bytes" + (", in the folder of a script that starts by itself" if near else ""), "medium")


# ── The report ──────────────────────────────────────────────────────────────

RESPONSE = [
    {"title": "Take the computer off the network", "text": "Pull the cable or switch off Wi-Fi, so that nothing more is sent out."},
    {"title": "Remove what starts by itself, before you change any password or token",
     "text": "Some of these worms watch the stolen GitHub token and delete your files when it stops working. So look for gh-token-monitor, update-monitor, "
             "net-health-checker and pkg-runtime first: on Linux in ~/.config/systemd/user, on macOS in ~/Library/LaunchAgents, and in ~/.local/bin on both. "
             "Stop and remove them. Names change between variants, so check everything else there that you do not know."},
    {"title": "Change every secret from a different, clean computer",
     "text": "Tokens for GitHub, npm and PyPI, cloud keys (AWS, Azure, Google), SSH keys, Kubernetes and Vault, keys for AI services, and everything in .env files."},
    {"title": "Look for traces in your own accounts",
     "text": "New commits that add .claude, .vscode, .gemini or .cursor files, workflows and branches you did not make, and package versions you did not publish. "
             "Commit dates can be false, so use the push history. Check the build servers that installed the package as well."},
    {"title": "Reinstall the computer", "text": "SafeDep advises a fresh operating system on every affected machine."},
]
RESPONSE_SOURCES = [{"name": "SafeDep, 9 November 2026", "url": SAFEDEP}, {"name": "StepSecurity, 4 August 2026", "url": CHAINDROP}, {"name": "Ossprey", "url": OSSPREY}]


def hit_key(h: dict) -> tuple:
    """What makes two hits the same one, wherever the line has moved to."""
    return h["rule"], h["severity"], h["file"], h["code"], h["reason"]


def report(files: dict[str, str], paths: dict[str, int] | None = None, packages: dict | None = None, known: set[tuple] = frozenset()) -> dict:
    """packages: the result of core.deps.malicious for the lock files, or None when there were none.
    known: keys (hit_key) of what was there before a change, which is left out."""
    now = datetime.now(UTC).isoformat(timespec="seconds")
    res = check(files, paths)
    hits = [h for h in res["hits"] if hit_key(h) not in known]
    for m in (packages or {}).get("malicious", []):
        hits.append({"rule": "malicious-package", "severity": "critical", "confidence": "high", "file": m["file"], "line": m["line"],
                     "code": f"{m['name']} {m['version']}", "reason": f"OSV.dev lists this exact version as malware ({m['id']})", "explanation": m["summary"], "url": m["url"],
                     "one": f"{m['name']} {m['version']}"})
    groups: dict[tuple, list[dict]] = {}
    for h in hits:
        groups.setdefault((h["rule"], h["severity"], h.get("one") or h.get("explanation")), []).append(h)
    findings = []
    for (rule, severity, _), same in groups.items():
        category, title, why, fix, harmless, url = RULES[rule]
        first = same[0]
        findings.append(Finding(
            category=category, title=title, entity=first["code"][:200], severity=severity, confidence=first["confidence"],
            confidence_reason=(first["reason"] + ".") if first["reason"] else "Read directly from the file.",
            source="OSV.dev" if rule == "malicious-package" else SOURCE, source_url=first.get("url") or url, retrieved_at=now,
            explanation=first.get("explanation") or why, recommendation=fix, false_positive_notes=harmless,
            evidence={"rule": rule, "count": len(same), "locations": [{k: h[k] for k in ("file", "line", "code")} for h in same[:50]]},
            id=f"F-{rule}-{severity}-{len(findings)}").to_dict())
    findings.sort(key=lambda f: -_RANK[f["severity"]])
    worst = max((_RANK[f["severity"]] for f in findings), default=0)
    read = [p for p in files if wanted(p)]
    verdict = "DO_NOT_OPEN" if worst >= 3 else "LOOK_FIRST" if worst == 2 else "NOTHING_SUSPICIOUS" if read else "NOTHING_TO_READ"
    danger = verdict == "DO_NOT_OPEN"
    return {
        "verdict": verdict, "findings": findings, "runs": res["runs"], "more_runs": res["more_runs"],
        "moments": [{"id": k, "label": v, "consent": CONSENT[k]} for k, v in MOMENTS.items() if any(r["moment"] == k for r in res["runs"])],
        "files_read": len(read), "errors": res["errors"],
        "packages": {k: v for k, v in packages.items() if k != "malicious"} if packages else None,
        "response": RESPONSE if danger else [], "response_sources": RESPONSE_SOURCES if danger else [],
        "limitations": "Reads settings files, install scripts and lock files only. The scripts they start are listed, not read, and the rest of the code is not checked. "
                       "New attacks can look different, so a clean result is not proof that the repository is safe.",
    }
