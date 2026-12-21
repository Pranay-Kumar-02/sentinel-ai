"""GitHub Actions workflow auditor: static checks on workflow YAML.

The file is parsed, never run. Checks work on the YAML node tree, so every hit
has a line number, and severity depends on who can reach the problem: the same
script injection matters far more on issue_comment (anyone, with secrets) than
on pull_request (fork runs get a read-only token and no secrets).

Platform facts behind the rules are in docs/SENTINEL_AI_RESEARCH_REGISTER.md
(R24-R26). Agreement with zizmor on real workflows: docs/eval/wfaudit-*.md.
"""
from __future__ import annotations

import re
from datetime import UTC, datetime

import yaml

from core.findings import Finding

SOURCE = "Sentinel workflow rules"
MAX_BYTES = 512 * 1024
# YAML aliases can repeat a large block cheaply, so the work is bounded, not just the file size.
MAX_JOBS = 256
MAX_STEPS = 2000
MAX_WORK = 4 * MAX_BYTES
# libyaml is about 15x faster and limits nesting depth itself.
_LOADER = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
_LEVELS = ("info", "low", "medium", "high")
_RANK = {s: i for i, s in enumerate(_LEVELS)}


class WorkflowError(ValueError):
    """The text is not a workflow this module can audit."""


# ── YAML node helpers ───────────────────────────────────────────────────────
def _items(node):
    if isinstance(node, yaml.MappingNode):
        for k, v in node.value:
            if isinstance(k, yaml.ScalarNode):
                yield k.value, v


def _get(node, key):
    return next((v for k, v in _items(node) if k == key), None)


def _text(node) -> str:
    return node.value if isinstance(node, yaml.ScalarNode) else ""


def _seq(node) -> list:
    return node.value if isinstance(node, yaml.SequenceNode) else []


def _line(node) -> int:
    return node.start_mark.line + 1


def _triggers(root) -> set[str]:
    on = _get(root, "on")
    if isinstance(on, yaml.ScalarNode):
        return {on.value}
    return {_text(n) for n in _seq(on)} or {k for k, _ in _items(on)}


# ── Untrusted expressions ───────────────────────────────────────────────────
# Quantifiers below are bounded so hostile files cannot cause quadratic matching.
_EXPR = re.compile(r"\$\{\{((?:(?!\$\{\{|\}\}).){0,2000})\}\}", re.DOTALL)
_STRING = re.compile(r"'(?:[^']|'')*'")
_SAFE_CALL = re.compile(r"\b(?:contains|startsWith|endsWith|hashFiles)\s*\([^()]*\)", re.IGNORECASE)
_COMPARED = re.compile(r"(?<![\w.*\-\[\]])[\w.*\-\[\]]+\s*(?:==|!=|<=|>=|<|>)\s*[\w.*\-\[\]]+")
_CONTEXT = re.compile(r"\b(?:github|env|inputs)(?:\.[\w*-]+)+|\btojson\s*\(\s*github(?:\.event)?\s*\)", re.IGNORECASE)

# Text an outsider writes. Numbers, SHAs and booleans are left out: they cannot carry shell syntax.
_FREE_TEXT = (
    ("issue", re.compile(r"^github\.event\.issue\.(?:title|body)$")),
    ("comment", re.compile(r"^github\.event\.comment\.body$")),
    ("discussion", re.compile(r"^github\.event\.discussion\.(?:title|body)$")),
    ("review", re.compile(r"^github\.event\.review\.body$")),
    ("pr", re.compile(r"^github\.head_ref$|^github\.event\.pull_request\.(?:title|body|head\.(?:ref|label)|"
                      r"head\.repo\.(?:default_branch|description|homepage))$")),
    ("run", re.compile(r"^github\.event\.workflow_run\.(?:head_branch|display_title|head_commit\.(?:message|"
                       r"author\.(?:name|email))|head_repository\.description|pull_requests\.[\w*]+\.head\.ref)$")),
    ("push", re.compile(r"^github\.event\.(?:head_commit|commits\.[\w*]+)\.(?:message|(?:author|committer)\."
                        r"(?:name|email))$")),
    ("page", re.compile(r"^github\.event\.pages\.[\w*]+\.page_name$")),
)
# Events anyone with a GitHub account can start and that run with the repository's own token and secrets.
_PRIVILEGED = {"pull_request_target", "issue_comment", "issues", "discussion", "discussion_comment", "workflow_run"}
_REACH = {
    "issue": ({"issues", "issue_comment"}, set()),
    "comment": ({"issue_comment", "discussion_comment"}, {"pull_request_review_comment", "commit_comment"}),
    "discussion": ({"discussion", "discussion_comment"}, set()),
    "review": (set(), {"pull_request_review"}),
    "pr": ({"pull_request_target"}, {"pull_request", "pull_request_review", "pull_request_review_comment"}),
    "run": ({"workflow_run"}, set()),
    "push": (set(), {"push"}),
    "page": (set(), {"gollum"}),
}


def _norm_context(c: str) -> str:
    c = re.sub(r"\[\s*'([\w-]+)'\s*\]", r".\1", c)
    c = re.sub(r"\[\s*(\d+|\*)\s*\]", r".\1", c)
    return c


def _level(kind: str, triggers: set[str]) -> str:
    high, medium = _REACH[kind]
    if triggers & high:
        return "high"
    if triggers & medium or "workflow_call" in triggers:
        return "medium"
    return "low"  # the value is empty for this workflow's events today


def _untrusted(expr: str, triggers: set[str], env: dict[str, tuple[str, str]]) -> list[tuple[str, str]]:
    """(context, severity) for each attacker-influenced value this expression can output."""
    e = _STRING.sub("STR", _norm_context(expr))
    e = _SAFE_CALL.sub("true", e)
    e = _COMPARED.sub("true", e)
    out = []
    for m in _CONTEXT.finditer(e):
        raw = m.group(0)
        c = raw.lower()
        if c.startswith("tojson"):
            levels = [_level(k, triggers) for k, _ in _FREE_TEXT]
            out.append((raw, max(levels, key=_RANK.get)))
        elif c.startswith("env."):
            if raw[4:] in env:
                src, lvl = env[raw[4:]]
                out.append((f"{raw} (set from {src})", lvl))
        elif c.startswith("inputs.") or c.startswith("github.event.inputs."):
            out.append((raw, "low"))
        else:
            for kind, rx in _FREE_TEXT:
                if rx.match(c):
                    out.append((raw, _level(kind, triggers)))
                    break
    return out


def _env_taint(node, triggers, base):
    env = dict(base)
    for k, v in _items(node):
        env.pop(k, None)
        for expr in _EXPR.findall(_text(v)):
            hits = _untrusted(expr, triggers, base)
            if hits:
                env[k] = max(hits, key=lambda h: _RANK[h[1]])
                break
    return env


# ── Permissions, guards ─────────────────────────────────────────────────────
def _perms(node):
    """None if unset, 'write-all'/'read-all', or {scope: level}."""
    if node is None:
        return None
    if isinstance(node, yaml.ScalarNode):
        return node.value.strip() or {}
    return {k: _text(v) for k, v in _items(node)}


def _can_write(p) -> bool:
    return p is None or p == "write-all" or (isinstance(p, dict) and "write" in p.values())


_GUARD = re.compile(r"author_association|head\.repo\.(?:full_name|owner\.login|fork)|head_repository\.|"
                    r"(?:pull_request|issue|comment|sender)\.(?:user\.)?login|github\.(?:actor|triggering_actor)\b|"
                    r"\.labels|github\.event\.label\.name|permission", re.IGNORECASE)


def _lower(sev: str, by: int = 1) -> str:
    return _LEVELS[max(1, _RANK[sev] - by)] if sev != "info" else sev


# ── Fork checkout ───────────────────────────────────────────────────────────
_FORK_REF = re.compile(r"github\.head_ref|pull_request\.head\.(?:sha|ref|repo)|workflow_run\.head_(?:sha|branch|"
                       r"commit|repository)|refs/pull/|pull_request\.merge_commit_sha", re.IGNORECASE)
_FORK_GIT = re.compile(r"\bgh\s+pr\s+checkout\b|\bgit\s+(?:fetch|checkout|pull)\b[^\n]{0,300}?(?:\bpull/|"
                       r"pull_request\.head|github\.head_ref)", re.IGNORECASE)
# actions/checkout releases whose action.yml has the fork guard (read from each tag, 2026-12-22).
_GUARDED_MINOR = {2: 8, 3: 7, 4: 4, 5: 1, 6: 1}
_GUARDED_SHAS = {
    "3d3c42e5aac5ba805825da76410c181273ba90b1", "9c091bb21b7c1c1d1991bb908d89e4e9dddfe3e0",
    "d23441a48e516b6c34aea4fa41551a30e30af803", "fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09",
    "11d5960a326750d5838078e36cf38b85af677262", "a37ce9120846195fa4ece8f58b268e6043cb2f26",
    "0717577d45739eb3c851188b29f50ed6c0b2194e",
}
_SHA = re.compile(r"^[0-9a-f]{40}$")


def checkout_guarded(ref: str) -> bool:
    """Does this actions/checkout ref refuse fork pull request code by default?"""
    if ref in _GUARDED_SHAS or ref == "main":
        return True
    m = re.fullmatch(r"v(\d+)(?:\.(\d+))?(?:\.\d+)?", ref)
    if not m:
        return False
    major, minor = int(m.group(1)), m.group(2)
    if major >= 7:
        return True
    if major not in _GUARDED_MINOR:
        return False
    return minor is None or int(minor) >= _GUARDED_MINOR[major]


# ── Rule texts ──────────────────────────────────────────────────────────────
RULES = {
    "script-injection": (
        "injection", "Untrusted text is pasted into a script",
        "GitHub substitutes ${{ }} values into the script before the shell sees them, so a crafted title, branch "
        "name or comment can run its own commands in this job.",
        "Pass the value through env: and use it as a quoted shell variable (\"$TITLE\"), not as ${{ }} in the script.",
        "Safe if the value can only come from people who already have write access."),
    "fork-checkout": (
        "fork_code", "Checks out fork code in a privileged run",
        "This event runs with the repository's own token and secrets. Checking out a pull request's code here lets "
        "anyone who opens a pull request run code with that access.",
        "Build fork code in a pull_request workflow instead, and hand results over as data. If you must check it out, "
        "run nothing from it.",
        "Harmless if nothing from the checked-out code runs, including build tools and their config files."),
    "checkout-opt-out": (
        "fork_code", "Turns off checkout's fork protection",
        "allow-unsafe-pr-checkout: true disables the guard that stops fork pull request code reaching a privileged run.",
        "Remove the option and move the build to a pull_request workflow.", ""),
    "privileged-trigger": (
        "trigger", "Uses a trigger that gives outsiders a privileged run",
        "Anyone with a GitHub account can start this workflow, and it runs with the repository's token and secrets.",
        "Prefer pull_request where possible. Otherwise keep permissions minimal and treat all event data as untrusted. "
        "Since 2 December 2026 GitHub blocks pull_request_target by default in affected public repositories unless an "
        "event policy allows it.",
        "Often intentional (labelling, commenting); a risk only if untrusted code or text reaches a script."),
    "unpinned-action-branch": (
        "supply_chain", "Third-party action follows a moving branch",
        "Any new commit to that branch runs in your workflow immediately, with its token and secrets.",
        "Pin to a full commit SHA and note the version in a comment.", ""),
    "unpinned-action-tag": (
        "supply_chain", "Third-party action pinned to a tag, not a commit",
        "Tags can be moved. If the action's owner is compromised, the attacker's code runs in your workflow without "
        "any change on your side, as happened with tj-actions/changed-files in March 2025.",
        "Pin to a full commit SHA with the version in a comment; Dependabot can keep both up to date.", ""),
    "unpinned-github-action": (
        "supply_chain", "GitHub's own action pinned to a tag",
        "Lower risk because GitHub maintains it, but only a commit SHA cannot change.",
        "Pin to a SHA if your policy needs it. For actions/checkout, a SHA older than the June-July 2026 releases lacks "
        "the fork guard, so pin a current one.", ""),
    "unpinned-container": (
        "supply_chain", "Container image not pinned to a digest",
        "The image behind a tag can be replaced.", "Use image@sha256:... .", ""),
    "permissions-write-all": (
        "permissions", "Grants every write permission",
        "Any compromised step could push code, publish packages or change releases.",
        "List only the scopes each job needs.", ""),
    "permissions-read-all": (
        "permissions", "Grants every read permission",
        "Cannot change anything, but gives every job more access than it needs, which matters most in private "
        "repositories.",
        "List only the scopes each job needs, usually contents: read.", ""),
    "permissions-unset": (
        "permissions", "Token permissions are not set",
        "The jobs get the repository's default token, which in older repositories can write to everything.",
        "Add a top-level permissions: contents: read, and grant more per job.",
        "Fine if the repository default is already read-only; that setting is not visible in the file."),
    "permissions-broad": (
        "permissions", "Write permission given to the whole workflow",
        "Every job gets this write access, including ones that do not need it.",
        "Move the write scope to the job that uses it.", ""),
    "secrets-inherit": (
        "secrets", "Passes all secrets to another workflow",
        "secrets: inherit hands over every secret, not just the needed ones.",
        "Pass the required secrets by name.", ""),
    "spoofable-bot-check": (
        "access_control", "Bot check that an outsider can satisfy",
        "github.actor is whoever triggered the latest event, not who wrote the code, so a pull request can be "
        "arranged to look like it came from the bot.",
        "Check github.event.pull_request.user.login instead.", ""),
    "env-file-write": (
        "injection", "Writes to GITHUB_ENV or GITHUB_PATH in a privileged run",
        "If outside data reaches this line it can set variables such as LD_PRELOAD for later steps.",
        "Use step outputs (GITHUB_OUTPUT) instead.", "Safe if only fixed values are written."),
    "insecure-commands": (
        "injection", "Re-enables GitHub's removed insecure commands",
        "ACTIONS_ALLOW_UNSECURE_COMMANDS lets any text printed to the log set environment variables.",
        "Remove it and write to GITHUB_ENV or GITHUB_PATH.", ""),
    "self-hosted-pr": (
        "runner", "Pull requests run on your own runner",
        "In a public repository, a fork's pull request can run code on this machine and leave something behind.",
        "Use GitHub-hosted runners for pull requests, or require approval for all outside contributors.",
        "Not an issue in a private repository."),
    "checkout-credentials": (
        "secrets", "Checkout leaves the token on disk",
        "actions/checkout stores the token for later steps, and this job uploads files afterwards.",
        "Set persist-credentials: false unless a later step pushes.", ""),
}
_SCRIPT_INPUTS = {"actions/github-script": ("script",), "azure/cli": ("inlinescript",),
                  "azure/powershell": ("inlinescript",), "appleboy/ssh-action": ("script",)}
_BOT = re.compile(r"github\.(?:actor|triggering_actor)\s*==\s*'[^']*\[bot\]'|'[^']*\[bot\]'\s*==\s*github\.actor",
                  re.IGNORECASE)

_PR_AUTHOR = re.compile(r"pull_request\.user\.login\s*==\s*'[^']*\[bot\]'", re.IGNORECASE)


class _Audit:
    def __init__(self, text: str):
        self.lines = text.splitlines()
        self.hits: list[dict] = []
        self.steps = 0
        self.notes: list[str] = []

    def hit(self, rule, node, severity, confidence, *, job="", step=None, entity="", reason="", line=None):
        n = line or _line(node)
        self.hits.append({"rule": rule, "severity": severity, "confidence": confidence, "line": n, "job": job,
                          "step": step, "entity": entity[:160], "reason": reason,
                          "code": self.lines[n - 1].strip()[:200] if n <= len(self.lines) else ""})

    def uses(self, node, job, step):
        ref = _text(node).strip()
        # "$/" (July 2026) is this repository at the running commit, so it is already pinned.
        if not ref or ref.startswith(("./", "$/")):
            return
        if ref.startswith("docker://"):
            if "@sha256:" not in ref:
                self.hit("unpinned-container", node, "medium", "high", job=job, step=step, entity=ref)
            return
        name, _, version = ref.partition("@")
        if _SHA.match(version) or "${{" in ref:
            return
        owner = name.split("/")[0].lower()
        if owner in ("actions", "github"):
            self.hit("unpinned-github-action", node, "low", "high", job=job, step=step, entity=ref)
        elif re.match(r"^v?\d", version):
            self.hit("unpinned-action-tag", node, "medium", "high", job=job, step=step, entity=ref)
        else:
            self.hit("unpinned-action-branch", node, "high", "medium", job=job, step=step, entity=ref)

    def script(self, node, triggers, env, job, step, soften, reason):
        """Untrusted values substituted into code: one hit per expression."""
        body = _text(node)
        seen = set()
        # Line of the first script character: block scalars start on the line after the indicator.
        first = _line(node) + (1 if node.style in ("|", ">") else 0)
        for m in _EXPR.finditer(body):
            for ctx, sev in _untrusted(m.group(1), triggers, env):
                if ctx in seen:
                    continue
                seen.add(ctx)
                if sev != "low":
                    sev = _lower(sev, soften)
                self.hit("script-injection", node, sev, "medium" if soften or sev == "low" else "high", job=job,
                         step=step, entity=ctx, reason=reason, line=first + body[:m.start()].count("\n"))


def _runs_code(steps: list, start: int) -> bool:
    return any(_get(s, "run") is not None or _text(_get(s, "uses")).startswith("./") for s in steps[start + 1:])


def audit(text: str) -> dict:
    """Audit one workflow file. Raises WorkflowError if it is not one."""
    if len(text.encode("utf-8")) > MAX_BYTES:
        raise WorkflowError(f"The file is larger than {MAX_BYTES // 1024} KB.")
    try:
        root = yaml.compose(text, Loader=_LOADER)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        raise WorkflowError("Not valid YAML" + (f" (line {mark.line + 1})" if mark else "") + ".") from None
    except RecursionError:
        raise WorkflowError("The YAML is nested too deeply.") from None
    jobs = _get(root, "jobs")
    if not isinstance(jobs, yaml.MappingNode) or _get(root, "on") is None:
        raise WorkflowError("This does not look like a workflow: it needs both 'on:' and 'jobs:'.")

    a = _Audit(text)
    triggers = _triggers(root)
    privileged = sorted(triggers & _PRIVILEGED)
    on = _get(root, "on")

    for t in sorted(triggers & {"pull_request_target", "workflow_run", "issue_comment"}):
        node = next((k for k, _ in on.value if _text(k) == t), on) if isinstance(on, yaml.MappingNode) else on
        a.hit("privileged-trigger", node, "low", "high", entity=t)

    top = _perms(_get(root, "permissions"))
    if top == "write-all":
        a.hit("permissions-write-all", _get(root, "permissions"), "high", "high", entity="write-all")
    elif top == "read-all":
        a.hit("permissions-read-all", _get(root, "permissions"), "low", "high", entity="read-all")
    elif isinstance(top, dict) and len(list(_items(jobs))) > 1:
        scopes = [k for k, v in top.items() if v == "write"]
        if scopes:
            a.hit("permissions-broad", _get(root, "permissions"), "low", "high", entity=", ".join(scopes))

    root_env = _env_taint(_get(root, "env"), triggers, {})
    work = 0
    for n, (job_id, job) in enumerate(_items(jobs)):
        work += job.end_mark.index - job.start_mark.index
        if n >= MAX_JOBS or work > MAX_WORK or a.steps >= MAX_STEPS:
            a.notes.append(f"Only the first {n} jobs were checked; the file is unusually large or repetitive.")
            break
        perms_node = _get(job, "permissions")
        own = _perms(perms_node)
        perms = own if own is not None else top
        if own == "write-all":
            a.hit("permissions-write-all", perms_node, "high", "high", job=job_id, entity="write-all")
        elif own == "read-all":
            a.hit("permissions-read-all", perms_node, "low", "high", job=job_id, entity="read-all")
        elif perms is None:
            a.hit("permissions-unset", job, "medium" if privileged else "low", "medium", job=job_id, entity=job_id)

        job_text = "\n".join(a.lines[job.start_mark.line:job.end_mark.line + 1])
        secrets_used = bool(re.search(r"\bsecrets\.(?!github_token\b)|secrets:\s*inherit", job_text, re.IGNORECASE))
        job_if = _text(_get(job, "if"))
        limited = not _can_write(perms) and not secrets_used

        called = _get(job, "uses")
        if called is not None:
            a.uses(called, job_id, None)
        if _text(_get(job, "secrets")) == "inherit":
            local = _text(called).startswith(("./", "$/"))
            a.hit("secrets-inherit", _get(job, "secrets"), "low" if local else "medium", "high", job=job_id,
                  entity=_text(called))

        container = _get(job, "container")
        image = _text(container) or _text(_get(container, "image"))
        if image and "@sha256:" not in image and "${{" not in image:
            a.hit("unpinned-container", container, "low", "high", job=job_id, entity=image)

        labels = _get(job, "runs-on")
        names = {_text(labels)} | {_text(n) for n in _seq(labels)}
        if "self-hosted" in names and triggers & {"pull_request", "pull_request_target"}:
            a.hit("self-hosted-pr", labels, "medium", "medium", job=job_id, entity="self-hosted")

        job_env = _env_taint(_get(job, "env"), triggers, root_env)
        for scope in (root, job):
            flag = _get(_get(scope, "env"), "ACTIONS_ALLOW_UNSECURE_COMMANDS")
            if _text(flag).lower() == "true":
                a.hit("insecure-commands", flag, "high", "high", job=job_id, entity="ACTIONS_ALLOW_UNSECURE_COMMANDS")
        bot_sev = "medium" if privileged else "low" if "pull_request" in triggers else None

        def bot_check(node, step=None):
            cond = _text(node)
            # Also requiring the pull request's author to be the bot closes the gap.
            if bot_sev and _BOT.search(cond) and not _PR_AUTHOR.search(cond):
                a.hit("spoofable-bot-check", node, bot_sev, "medium", job=job_id, step=step, entity=cond.strip())
        bot_check(_get(job, "if"))

        steps = _seq(_get(job, "steps"))
        leaves_token = None
        for i, step in enumerate(steps):
            a.steps += 1
            work += step.end_mark.index - step.start_mark.index
            if a.steps > MAX_STEPS or work > MAX_WORK:
                a.notes.append(f"Job {job_id[:60]}: only the first {i} steps were checked.")
                break
            env = _env_taint(_get(step, "env"), triggers, job_env)
            step_if = _text(_get(step, "if"))
            guarded = bool(_GUARD.search(job_if) or _GUARD.search(step_if))
            soften = int(guarded) + int(limited)
            why = "; ".join(filter(None, ["an if: condition limits who can reach it" if guarded else "",
                                          "the job has no secrets and a read-only token" if limited else ""]))
            uses_node, run = _get(step, "uses"), _get(step, "run")
            name, _, ref = _text(uses_node).partition("@")
            name = name.lower()
            args = _get(step, "with")
            if uses_node is not None:
                a.uses(uses_node, job_id, i)
            bot_check(_get(step, "if"), i)
            flag = _get(_get(step, "env"), "ACTIONS_ALLOW_UNSECURE_COMMANDS")
            if _text(flag).lower() == "true":
                a.hit("insecure-commands", flag, "high", "high", job=job_id, step=i,
                      entity="ACTIONS_ALLOW_UNSECURE_COMMANDS")

            if run is not None:
                a.script(run, triggers, env, job_id, i, soften, why)
                body = _text(run)
                if privileged and re.search(r">>\s*[\"']?\$\{?(?:env:)?GITHUB_(?:ENV|PATH)\b", body, re.IGNORECASE):
                    a.hit("env-file-write", run, "low", "low", job=job_id, step=i, entity="GITHUB_ENV / GITHUB_PATH")
                if privileged and _FORK_GIT.search(body):
                    a.hit("fork-checkout", run, _lower("high", soften), "medium", job=job_id, step=i,
                          entity=_FORK_GIT.search(body).group(0), reason=why)
            for k, v in _items(args):
                if k.lower() in _SCRIPT_INPUTS.get(name, ()):
                    a.script(v, triggers, env, job_id, i, soften, why)

            if name == "actions/checkout":
                target = " ".join(_text(_get(args, k)) for k in ("ref", "repository"))
                unsafe = _get(args, "allow-unsafe-pr-checkout")
                opted_out = _text(unsafe).strip().lower() not in ("", "false")
                if opted_out:
                    always = _text(unsafe).strip().lower() == "true"
                    a.hit("checkout-opt-out", unsafe, "high" if always else "medium", "high" if always else "medium",
                          job=job_id, step=i, entity="allow-unsafe-pr-checkout",
                          reason="" if always else "the option is set by an expression that decides at run time")
                if privileged and _FORK_REF.search(target):
                    # The guard covers pull_request_target and PR-triggered workflow_run, not issue_comment.
                    covered = checkout_guarded(ref) and not opted_out and set(privileged) <= {
                        "pull_request_target", "workflow_run"}
                    runs = _runs_code(steps, i)
                    if covered:
                        sev, note = "low", f"actions/checkout@{ref[:12]} refuses fork code by default"
                    else:
                        sev = _lower("high" if runs else "medium", soften)
                        note = why or ("later steps run commands on the checked-out code" if runs
                                       else "no later step runs a script")
                        if _SHA.match(ref) or "." in ref:
                            note += "; this pinned version of checkout has no fork guard"
                    a.hit("fork-checkout", _get(args, "ref") or _get(args, "repository"), sev,
                          "low" if covered else "medium" if soften else "high", job=job_id, step=i,
                          entity=target.strip(), reason=note)
                if _text(_get(args, "persist-credentials")).lower() != "false":
                    leaves_token = (uses_node, i)
            elif name == "actions/upload-artifact" and leaves_token:
                path = _text(_get(args, "path")).strip()
                whole = path in (".", "./", "*", "**", "${{ github.workspace }}")
                if whole:
                    a.hit("checkout-credentials", leaves_token[0], "high", "medium", job=job_id, step=leaves_token[1],
                          entity=f"uploads {path}", reason="the whole workspace, including .git, is uploaded")
                    leaves_token = None

    return {"triggers": sorted(triggers), "hits": a.hits, "notes": a.notes, "steps": min(a.steps, MAX_STEPS)}


# ── Report ──────────────────────────────────────────────────────────────────
_GROUPED = {"unpinned-action-tag", "unpinned-github-action", "unpinned-action-branch", "unpinned-container",
            "permissions-unset"}


def report(files: dict[str, str]) -> dict:
    """Audit several workflow files and group the hits into findings, most serious first."""
    now = datetime.now(UTC).isoformat(timespec="seconds")
    groups: dict[tuple, list[dict]] = {}
    summaries, errors = [], []
    for name, text in files.items():
        try:
            res = audit(text)
        except WorkflowError as exc:
            errors.append({"file": name, "error": str(exc)})
            continue
        top = max((_RANK[h["severity"]] for h in res["hits"]), default=0)
        summaries.append({"file": name, "triggers": res["triggers"], "hits": len(res["hits"]),
                          "worst": _LEVELS[top] if res["hits"] else None, "notes": res["notes"]})
        for h in res["hits"]:
            h["file"] = name
            key = (h["rule"], h["severity"]) if h["rule"] in _GROUPED else (
                h["rule"], h["severity"], name, h["job"], h["step"], h["entity"])
            groups.setdefault(key, []).append(h)

    findings = []
    for hits in groups.values():
        h = hits[0]
        category, title, why, fix, fp = RULES[h["rule"]]
        entities = list(dict.fromkeys(x["entity"] for x in hits))
        findings.append(Finding(
            category=category, title=title, entity=", ".join(entities[:6]) + (" …" if len(entities) > 6 else ""),
            severity=h["severity"], confidence=h["confidence"],
            confidence_reason=(h["reason"][:1].upper() + h["reason"][1:] + ".") if h["reason"]
            else "Read directly from the workflow file.",
            source=SOURCE, retrieved_at=now, explanation=why, recommendation=fix, false_positive_notes=fp,
            evidence={"rule": h["rule"], "locations": [
                {k: x[k] for k in ("file", "line", "job", "code")} for x in hits[:50]], "count": len(hits)},
            id=f"F-{h['rule']}-{h['severity']}-{len(findings)}",
        ))
    findings.sort(key=lambda f: _RANK[f.severity], reverse=True)
    counts = {s: sum(f.severity == s for f in findings) for s in ("high", "medium", "low")}
    if not summaries:
        verdict = "NOT_CHECKED"
    elif counts["high"]:
        verdict = "HIGH_RISK"
    elif counts["medium"]:
        verdict = "NEEDS_WORK"
    else:
        verdict = "NO_SERIOUS_ISSUES_FOUND"
    return {
        "verdict": verdict, "counts": counts, "files": summaries, "errors": errors,
        "findings": [f.to_dict() for f in findings],
        "limitations": "Reads the workflow files only. It cannot see repository settings (default token permissions, "
                       "fork approval, event policies), what a called action does, or scripts the workflow runs.",
    }
