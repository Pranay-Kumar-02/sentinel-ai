"""Workflow auditor rules, severity logic and robustness against hostile input."""
import time

import pytest
from fastapi.testclient import TestClient

from core import wfaudit
from core.wfaudit import WorkflowError, audit, checkout_guarded, report

SHA = "a" * 40


def wf(on="push", steps="", job="", top="permissions:\n  contents: read\n"):
    return (f"on: {on}\n{top}jobs:\n  build:\n    runs-on: ubuntu-latest\n{job}    steps:\n"
            + (steps or "      - run: make\n"))


def hits(text, rule=None):
    return [h for h in audit(text)["hits"] if rule in (None, h["rule"])]


def run(script):
    return f"      - run: |\n          echo start\n          {script}\n"


# ── Script injection ────────────────────────────────────────────────────────
@pytest.mark.parametrize("on,expr,severity", [
    ("issue_comment", "github.event.comment.body", "high"),
    ("issues", "github.event.issue.title", "high"),
    ("pull_request_target", "github.head_ref", "high"),
    ("pull_request_target", "github.event['pull_request']['title']", "high"),
    ("pull_request_target", "github.event.pull_request.title || 'none'", "high"),
    ("pull_request_target", "format('{0}', github.head_ref)", "high"),
    ("issues", "toJSON(github.event)", "high"),
    ("workflow_run", "github.event.workflow_run.head_branch", "high"),
    ("pull_request", "github.event.pull_request.title", "medium"),
    ("push", "github.event.head_commit.message", "medium"),
    ("workflow_dispatch", "inputs.version", "low"),
])
def test_injection_severity_follows_who_can_reach_it(on, expr, severity):
    # A secret is used, so the job is worth attacking and nothing lowers the severity.
    steps = run(f"echo ${{{{ {expr} }}}} ${{{{ secrets.X }}}}")
    found = hits(wf(on, steps), "script-injection")
    assert [h["severity"] for h in found] == [severity]
    assert found[0]["line"] == 10  # the line of the expression, not of the step


@pytest.mark.parametrize("expr", [
    "github.event.pull_request.number", "github.sha", "github.event.pull_request.head.sha",
    "github.head_ref == 'main'", "contains(github.event.comment.body, '/deploy')",
    "'github.event.comment.body'", "github.event.pull_request.title != ''",
])
def test_values_that_cannot_carry_shell_syntax_are_not_flagged(expr):
    assert not hits(wf("pull_request_target", run(f"echo ${{{{ {expr} }}}}")), "script-injection")


def test_env_indirection():
    quoted = "      - env:\n          T: ${{ github.event.issue.title }}\n        run: echo \"$T\"\n"
    assert not hits(wf("issues", quoted), "script-injection")
    expanded = quoted.replace('"$T"', "${{ env.T }} ${{ secrets.X }}")
    assert hits(wf("issues", expanded), "script-injection")[0]["severity"] == "high"


def test_github_script_and_guard_and_read_only_job():
    script = "      - uses: actions/github-script@v8\n        with:\n          script: x(`${{ github.event.issue.title }}`)\n"
    assert hits(wf("issues", script), "script-injection")
    steps = run("echo ${{ github.event.comment.body }} ${{ secrets.X }}")
    guarded = wf("issue_comment", steps, job="    if: github.event.comment.author_association == 'OWNER'\n")
    assert hits(guarded, "script-injection")[0]["severity"] == "medium"
    no_access = wf("issue_comment", run("echo ${{ github.event.comment.body }}"))
    assert hits(no_access, "script-injection")[0]["severity"] == "medium"


# ── Fork code ───────────────────────────────────────────────────────────────
def checkout(ref, extra=""):
    return (f"      - uses: actions/checkout@{ref}\n        with:\n          "
            f"ref: ${{{{ github.event.pull_request.head.sha }}}}\n{extra}      - run: make ${{{{ secrets.X }}}}\n")


@pytest.mark.parametrize("ref,guarded", [
    ("v7", True), ("v7.0.0", True), ("v4", True), ("v4.4.0", True), ("v4.3.1", False), ("v6.0.2", False),
    ("v1", False), (SHA, False), ("3d3c42e5aac5ba805825da76410c181273ba90b1", True), ("some-branch", False),
])
def test_checkout_guard_versions(ref, guarded):
    assert checkout_guarded(ref) is guarded
    found = hits(wf("pull_request_target", checkout(ref)), "fork-checkout")
    assert found[0]["severity"] == ("low" if guarded else "high")


def test_checkout_guard_does_not_cover_issue_comment_or_opt_out():
    assert hits(wf("issue_comment", checkout("v7")), "fork-checkout")[0]["severity"] == "high"
    opt = checkout("v7", "          allow-unsafe-pr-checkout: true\n")
    assert hits(wf("pull_request_target", opt), "checkout-opt-out")[0]["severity"] == "high"
    assert hits(wf("pull_request_target", opt), "fork-checkout")[0]["severity"] == "high"
    conditional = opt.replace("checkout: true", "checkout: ${{ inputs.trusted }}")
    assert hits(wf("pull_request_target", conditional), "checkout-opt-out")[0]["severity"] == "medium"
    off = opt.replace("checkout: true", "checkout: false")
    assert not hits(wf("pull_request_target", off), "checkout-opt-out")


def test_fork_checkout_on_pull_request_is_normal():
    assert not hits(wf("pull_request", checkout("v4.3.0")), "fork-checkout")


def test_gh_pr_checkout_in_script():
    steps = run("gh pr checkout ${{ github.event.issue.number }} ${{ secrets.X }}")
    assert hits(wf("issue_comment", steps), "fork-checkout")[0]["severity"] == "high"


# ── Supply chain, permissions, others ───────────────────────────────────────
@pytest.mark.parametrize("uses,rule", [
    ("tj-actions/changed-files@v45", "unpinned-action-tag"), ("some/action@main", "unpinned-action-branch"),
    ("actions/cache@v5", "unpinned-github-action"), ("docker://alpine:3", "unpinned-container"),
    (f"some/action@{SHA}", None), ("./.github/actions/x", None), ("$/.github/actions/x", None),
])
def test_pinning(uses, rule):
    found = [h["rule"] for h in hits(wf(steps=f"      - uses: {uses}\n")) if h["rule"].startswith("unpinned")]
    assert found == ([rule] if rule else [])


@pytest.mark.parametrize("top,rule,severity", [
    ("permissions: write-all\n", "permissions-write-all", "high"),
    ("permissions: read-all\n", "permissions-read-all", "low"),
    ("", "permissions-unset", "low"), ("permissions: {}\n", None, None),
])
def test_permissions(top, rule, severity):
    found = [(h["rule"], h["severity"]) for h in hits(wf(top=top)) if h["rule"].startswith("permissions")]
    assert found == ([(rule, severity)] if rule else [])


def test_bot_checks():
    spoofable = "    if: github.actor == 'dependabot[bot]'\n"
    assert hits(wf("pull_request_target", job=spoofable), "spoofable-bot-check")[0]["severity"] == "medium"
    assert hits(wf("pull_request", job=spoofable), "spoofable-bot-check")[0]["severity"] == "low"
    both = ("    if: github.actor == 'dependabot[bot]' && "
            "github.event.pull_request.user.login == 'dependabot[bot]'\n")
    assert not hits(wf("pull_request_target", job=both), "spoofable-bot-check")


def test_other_rules():
    call = "on: push\npermissions: {}\njobs:\n  a:\n    uses: o/r/.github/workflows/x.yml@v1\n    secrets: inherit\n"
    assert hits(call, "secrets-inherit")[0]["severity"] == "medium"
    assert hits(wf("pull_request").replace("ubuntu-latest", "[self-hosted, linux]"), "self-hosted-pr")
    insecure = "      - run: make\n        env:\n          ACTIONS_ALLOW_UNSECURE_COMMANDS: true\n"
    assert hits(wf(steps=insecure), "insecure-commands")
    upload = ("      - uses: actions/checkout@v7\n      - uses: actions/upload-artifact@v7\n"
              "        with:\n          path: .\n")
    assert hits(wf(steps=upload), "checkout-credentials")


# ── Input handling ──────────────────────────────────────────────────────────
@pytest.mark.parametrize("text", ["", "hello", "a: [", "on: push\n", "jobs: {}\n", "- a\n", "[" * 5000,
                                  "on: push\njobs: &j\n  a: *j\n", "\x00"])
def test_not_a_workflow(text):
    try:
        audit(text)  # a recursive alias may parse; it must simply not crash
    except WorkflowError:
        pass


@pytest.mark.parametrize("text", [
    wf(steps="      - run: '" + "${{ " * 100_000 + "'\n"),
    wf("issue_comment", steps="      - run: '" + "git fetch " * 45_000 + "'\n"),
    wf(steps="      - run: '${{ " + "a" * 400_000 + " }}'\n"),
    "on: push\nx: &s\n  runs-on: a\n  steps:\n    - run: '" + "${{ github.x }} " * 15_000 + "'\njobs:\n"
    + "".join(f"  j{i}: *s\n" for i in range(15_000)),
], ids=["open-exprs", "git-fetch", "long-word", "aliased-jobs"])
def test_hostile_input_stays_fast(text):
    start = time.perf_counter()
    audit(text)
    assert time.perf_counter() - start < 5


# ── Report and endpoint ─────────────────────────────────────────────────────
def test_report_groups_sorts_and_keeps_errors():
    bad = wf("issue_comment", run("echo ${{ github.event.comment.body }} ${{ secrets.X }}"))
    pins = wf(steps="      - uses: a/b@v1\n      - uses: c/d@v2\n")
    r = report({"bad.yml": bad, "pins.yml": pins, "broken.yml": "a: ["})
    assert r["verdict"] == "HIGH_RISK"
    assert r["findings"][0]["evidence"]["rule"] == "script-injection"
    grouped = next(f for f in r["findings"] if f["evidence"]["rule"] == "unpinned-action-tag")
    assert grouped["evidence"]["count"] == 2 and "a/b@v1" in grouped["entity"]
    assert r["errors"][0]["file"] == "broken.yml"
    assert report({"x.yml": "nope"})["verdict"] == "NOT_CHECKED"
    assert report({"ok.yml": wf(steps=f"      - uses: a/b@{SHA}\n")})["verdict"] == "NO_SERIOUS_ISSUES_FOUND"


def test_every_rule_has_text():
    for category, title, why, fix, _ in wfaudit.RULES.values():
        assert category and title and why and fix


def test_endpoint():
    from main import app
    client = TestClient(app)

    def post(*files):
        return client.post("/workflow/audit", json={"files": [{"name": n, "content": c} for n, c in files]})
    ok = post(("ci.yml", wf("issues", run("echo ${{ github.event.issue.title }} ${{ secrets.X }}"))))
    assert ok.status_code == 200 and ok.json()["verdict"] == "HIGH_RISK"
    assert ok.json()["findings"][0]["evidence"]["locations"][0]["line"] == 10
    assert post().status_code == 422
    assert post(("a.yml", "x"), ("a.yml", "y")).status_code == 422
    assert post(*[(f"{i}.yml", "x" * 400_000) for i in range(3)]).status_code == 413
    assert post(("a.yml", "a: [")).json()["verdict"] == "NOT_CHECKED"
