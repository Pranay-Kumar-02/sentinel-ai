"""Measure Repo Check on saved public repositories (see eval.repocheck_collect).

    python -m eval.repocheck_eval <list name> [...] [--show]

infected.txt in the cache names the repositories that a person confirmed as infected.
It stays out of Git, because their owners are victims.
"""
import json
import sys
import time
from collections import Counter

from core import repocheck
from eval.repocheck_collect import CACHE

if __name__ == "__main__":
    lists = [a for a in sys.argv[1:] if not a.startswith("--")]
    infected = set((CACHE / "infected.txt").read_text(encoding="utf-8").split())
    for name in lists:
        tally, rules, runs, slow, clean_alarms, missed = Counter(), Counter(), 0, 0.0, [], []
        for repo in (CACHE / f"{name}.list").read_text(encoding="utf-8").split():
            saved = CACHE / f"{repo.replace('/', '__')}.json"
            if not saved.exists():
                tally["unreadable"] += 1
                continue
            d = json.loads(saved.read_text(encoding="utf-8"))
            start = time.perf_counter()
            res = repocheck.report({f["path"]: f["content"] for f in d["files"]}, dict(d["paths"]))
            slow = max(slow, time.perf_counter() - start)
            bad = repo in infected
            tally[("infected" if bad else "clean", res["verdict"])] += 1
            runs += bool(res["runs"])
            for f in res["findings"]:
                rules[(f["evidence"]["rule"], f["severity"])] += 1
            if bad and res["verdict"] != "DO_NOT_OPEN":
                missed.append(repo)
            if not bad and res["verdict"] in ("DO_NOT_OPEN", "LOOK_FIRST"):
                clean_alarms += [(repo, f["severity"], f["evidence"]["rule"], f["evidence"]["locations"][0], f["confidence_reason"]) for f in res["findings"] if f["severity"] in ("medium", "high", "critical")]
            if res["errors"] and "--show" in sys.argv:
                print("not read:", repo, [e["file"] for e in res["errors"]])
        print(f"\n{name}: {dict(tally)}\n  something starts by itself in {runs}, slowest check {slow * 1000:.0f} ms\n  {dict(rules)}\n  missed: {missed}")
        if "--show" in sys.argv:
            for a in clean_alarms:
                print("  alarm:", *a)
