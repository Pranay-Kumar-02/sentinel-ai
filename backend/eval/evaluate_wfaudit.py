"""Compare the workflow auditor (core/wfaudit.py) with zizmor on real workflows.

zizmor is a reference, not ground truth: a disagreement can be either tool's
error or a deliberate difference. Workflows come from collect_workflows.py
(public repositories at pinned commits); a repository's hash decides dev or
held-out. Results are aggregate; findings are never listed per repository.

    python -m eval.collect_workflows
    python -m eval.evaluate_wfaudit --split dev
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import datetime as dt
import hashlib
import json
import pathlib
import re
import subprocess
import sys

from core import wfaudit
from eval.evaluate_lookalike import wilson

ROOT = pathlib.Path(__file__).resolve().parent
WF = ROOT / ".cache" / "workflows"
ZZ = ROOT / ".cache" / "zizmor"
DOCS = ROOT.parent.parent / "docs" / "eval"
ZIZMOR = "1.33.1"

# rule family -> (our rules, zizmor audit, zizmor severities (None: all), unit)
# "Script injection" compares every severity except zizmor's informational level. zizmor rates inputs.* and
# matrix.* high; Sentinel rates by who can set the value, so severities are not comparable.
FAMILIES = {
    "Script injection": ({"script-injection"}, "template-injection", {"High", "Medium", "Low"}, "step"),
    "Fork-guard opt-out": ({"checkout-opt-out"}, "unsafe-checkout", None, "step"),
    "Unpinned actions": ({"unpinned-action-tag", "unpinned-action-branch", "unpinned-github-action"},
                         "unpinned-uses", None, "step"),
    "Privileged triggers": ({"privileged-trigger"}, "dangerous-triggers", None, "file"),
    "Token permissions": ({"permissions-unset", "permissions-write-all", "permissions-broad",
                           "permissions-read-all"},
                          "excessive-permissions", None, "file"),
    "secrets: inherit": ({"secrets-inherit"}, "secrets-inherit", None, "job"),
    "Spoofable bot checks": ({"spoofable-bot-check"}, "bot-conditions", None, "job"),
}


def split_of(repo_dir: str) -> str:
    return "dev" if hashlib.sha256(repo_dir.encode()).digest()[0] % 2 == 0 else "heldout"


def zizmor(repo_dir: str):
    out = ZZ / f"{repo_dir}.json"
    if not out.exists():
        ZZ.mkdir(parents=True, exist_ok=True)
        r = subprocess.run(["uvx", f"zizmor@{ZIZMOR}", "--offline", "--no-config", "--no-ignores", "--no-exit-codes",
                            "-q", "--format", "json", str(WF / repo_dir)], capture_output=True)
        out.write_bytes(r.stdout)
    text = out.read_text(encoding="utf-8")
    return json.loads(text) if text.strip() else None  # None: zizmor could not load the repository


def _key(unit: str, file: str, job, step):
    return (file,) if unit == "file" else (file, job) if unit == "job" else (file, job, step)


def reference(repo_dir: str, findings: list) -> dict[str, set]:
    out = collections.defaultdict(set)
    for f in findings:
        for fam, (_, ident, sevs, unit) in FAMILIES.items():
            if f["ident"] != ident or (sevs and f["determinations"]["severity"] not in sevs):
                continue
            for loc in f["locations"]:
                if loc["symbolic"]["kind"] != "Primary":
                    continue
                path = re.split(r"[\\/]", loc["symbolic"]["key"]["Local"]["verbatim_path"])[-1]
                route = [next(iter(x.values())) for x in loc["symbolic"]["route"]["route"]]
                job = route[1] if len(route) > 1 and route[0] == "jobs" else ""
                step = route[3] if len(route) > 3 and route[2] == "steps" else None
                out[fam].add((repo_dir, *_key(unit, path, job, step)))
    return out


def ours(repo_dir: str) -> tuple[dict[str, set], int, int, collections.Counter]:
    sev = collections.Counter()
    out, files, failed = collections.defaultdict(set), 0, 0
    for p in sorted((WF / repo_dir / ".github" / "workflows").iterdir()):
        files += 1
        try:
            hits = wfaudit.audit(p.read_text(encoding="utf-8", errors="replace"))["hits"]
        except wfaudit.WorkflowError:
            failed += 1
            continue
        for h in hits:
            if h["rule"] == "script-injection" and h["severity"] != "low":
                sev[h["severity"]] += 1
            for fam, (rules, _, _, unit) in FAMILIES.items():
                if h["rule"] in rules:
                    out[fam].add((repo_dir, *_key(unit, p.name, h["job"], h["step"])))
    return out, files, failed, sev


def _rate(k, n):
    if not n:
        return {"k": 0, "n": 0, "rate": None, "ci95": None}
    lo, hi = wilson(k, n)
    return {"k": k, "n": n, "rate": round(k / n, 4), "ci95": [round(lo, 4), round(hi, 4)]}


def run(split: str):
    repos = [d.name for d in sorted(WF.iterdir()) if split_of(d.name) == split]
    with cf.ThreadPoolExecutor(8) as pool:
        refs = dict(zip(repos, pool.map(zizmor, repos)))
    skipped = [r for r in repos if refs[r] is None]
    ref_all, our_all = collections.defaultdict(set), collections.defaultdict(set)
    files = failed = 0
    outsider = collections.Counter()
    for r in repos:
        if refs[r] is None:
            continue
        for fam, keys in reference(r, refs[r]).items():
            ref_all[fam] |= keys
        mine, n, bad, sev = ours(r)
        outsider.update(sev)
        files += n
        failed += bad
        for fam, keys in mine.items():
            our_all[fam] |= keys
    rows = {}
    for fam in FAMILIES:
        a, b = our_all[fam], ref_all[fam]
        rows[fam] = {"unit": FAMILIES[fam][3], "sentinel": len(a), "zizmor": len(b), "both": len(a & b),
                     "zizmor_found_by_sentinel": _rate(len(a & b), len(b)),
                     "sentinel_confirmed_by_zizmor": _rate(len(a & b), len(a))}
    result = {"split": split, "run_at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds"),
              "zizmor": ZIZMOR, "repositories": len(repos) - len(skipped), "repositories_zizmor_failed": len(skipped),
              "outsider_injection": outsider, "files": files, "files_sentinel_rejected": failed, "families": rows}
    return result, our_all, ref_all


def _pct(r):
    return "n/a" if r["rate"] is None else (f"{r['rate'] * 100:.1f}% ({r['k']}/{r['n']}; 95% CI "
                                            f"{r['ci95'][0] * 100:.1f}–{r['ci95'][1] * 100:.1f}%)")


def render(r: dict, title: str) -> str:
    lines = [f"# {title}", "",
             f"`core/wfaudit.py` against zizmor {r['zizmor']} (offline, default persona). Split: **{r['split']}**: "
             f"{r['files']} workflow files from {r['repositories']} public repositories. Run {r['run_at']}.", "",
             "| Check | Unit | Sentinel | zizmor | Both | zizmor's findings Sentinel also has | "
             "Sentinel's findings zizmor also has |", "|---|---|---|---|---|---|---|"]
    lines += [f"| {fam} | {v['unit']} | {v['sentinel']} | {v['zizmor']} | {v['both']} | "
              f"{_pct(v['zizmor_found_by_sentinel'])} | {_pct(v['sentinel_confirmed_by_zizmor'])} |"
              for fam, v in r["families"].items()]
    lines += ["", "zizmor is a reference, not ground truth: these are agreement rates, not accuracy.", "",
              "- Script injection: zizmor also flags matrix.*, branch names and other values only maintainers can set. "
              "Sentinel leaves those out or rates them low; `outsider_injection` in the JSON counts the rest.",
              "- Intervals treat findings as independent, but findings cluster within a repository, so real "
              "uncertainty is larger.",
              f"- {r['repositories_zizmor_failed']} repositories were left out because zizmor could not load them; "
              f"Sentinel rejected {r['files_sentinel_rejected']} files as unparsable.",
              "- Repositories: `wfaudit-sample.json` (language and star bands, pinned commits, at most 25 files each). "
              "Popular projects are better maintained than average. Findings are not listed per repository."]
    return "\n".join(lines) + "\n"


def main(argv=None):
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["dev", "heldout"], default="dev")
    ap.add_argument("--name")
    ap.add_argument("--title", default="Workflow auditor: agreement with zizmor")
    a = ap.parse_args(argv)
    result, _, _ = run(a.split)
    md = render(result, a.title)
    print(md)
    if a.name:
        (DOCS / f"{a.name}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        (DOCS / f"{a.name}.md").write_text(md, encoding="utf-8")


if __name__ == "__main__":
    main()
