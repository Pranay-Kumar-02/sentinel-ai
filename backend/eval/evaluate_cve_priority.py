"""
Does exploitation-aware ranking surface exploited CVEs earlier than CVSS?

Ground truth: CVEs CISA added to KEV in a recent window. For each, we ask
what each rule said *the day before* CISA added it:

  * EPSS >= 0.10            (Sentinel's "Attend" threshold)
  * EPSS percentile >= 0.90 (Sentinel's "Track closely" threshold)
  * CVSS >= 9.0 / >= 7.0    (common severity cut-offs)

and how much work each rule creates: the share of all EPSS-scored CVEs (on
the reference date) that the EPSS rules flag. CVSS shares come from the CVE
records sampled here and from the published-recently NVD sample, stated with n.

Data (fetched at run time, cached in eval/.cache, never committed):
  * CISA KEV JSON (current catalog; dateAdded per CVE)
  * FIRST EPSS API, historical scores by date (api.first.org/data/v1/epss)
  * EPSS daily bulk file for the reference date (population shares)
  * CVE List V5 records (github.com/CVEProject/cvelistV5) for CVSS

Caveats, also printed in the report: KEV addition is not when exploitation
began; EPSS uses exploitation signals that may overlap with what led CISA to
add a CVE, so this measures timeliness against KEV, not independent foresight.

Usage: python -m eval.evaluate_cve_priority [--since 2026-09-21] [--until 2026-12-18]
"""
from __future__ import annotations

import argparse
import gzip
import json
import random
import sys
import time
import urllib.request
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from core.vulnintel import EPSS_ATTEND, EPSS_PCTL_TRACK, KEV_URL  # noqa: E402
from eval.evaluate_lookalike import wilson  # noqa: E402

CACHE = HERE / ".cache"
EPSS_API = "https://api.first.org/data/v1/epss?cve={cves}&date={day}"
EPSS_BULK = "https://epss.empiricalsecurity.com/epss_scores-{day}.csv.gz"
CVELIST = "https://raw.githubusercontent.com/CVEProject/cvelistV5/main/cves/{year}/{bucket}xxx/{cve}.json"


def fetch(url: str, name: str) -> bytes:
    path = CACHE / name
    if path.exists():
        return path.read_bytes()
    CACHE.mkdir(exist_ok=True)
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "sentinel-ai-eval"})
            with urllib.request.urlopen(req, timeout=60) as res:  # noqa: S310 (fixed https URLs)
                data = res.read()
            path.write_bytes(data)
            time.sleep(0.2)
            return data
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                path.write_bytes(b"")
                return b""
            time.sleep(2 * (attempt + 1))
        except OSError:
            time.sleep(2 * (attempt + 1))
    return b""


def parse_record(raw: bytes) -> dict:
    """CVSS (highest base score, with network/no-privilege flag) and CISA SSVC
    assessments (with timestamps) from a CVE List V5 record."""
    out = {"cvss": None, "net_noauth": False, "ssvc": []}
    if not raw:
        return out
    rec = json.loads(raw)
    containers = [rec.get("containers", {}).get("cna", {})] + rec.get("containers", {}).get("adp", [])
    for c in containers:
        for m in c.get("metrics", []):
            for key in ("cvssV4_0", "cvssV3_1", "cvssV3_0"):
                d = m.get(key)
                if d and isinstance(d.get("baseScore"), (int, float)):
                    score = float(d["baseScore"])
                    vec = d.get("vectorString", "")
                    if out["cvss"] is None or score > out["cvss"]:
                        out["cvss"] = score
                    if score >= 9.0 and "AV:N" in vec and "PR:N" in vec:
                        out["net_noauth"] = True
            other = m.get("other", {})
            if str(other.get("type", "")).lower() == "ssvc":
                content = other.get("content", {})
                opts = {k.lower().replace(" ", ""): str(v).lower()
                        for o in content.get("options", []) for k, v in o.items()}
                out["ssvc"].append({"timestamp": content.get("timestamp", ""), **opts})
    return out


def sentinel_attend(epss: float | None, rec: dict, before: str | None = None) -> bool:
    """Sentinel's 'Attend or above' rule without KEV (KEV is the ground truth).
    SSVC assessments made on/after `before` are ignored to avoid hindsight."""
    if epss is not None and epss >= EPSS_ATTEND:
        return True
    if rec["net_noauth"]:
        return True
    for a in rec["ssvc"]:
        if before and a.get("timestamp", "")[:10] >= before:
            continue
        if a.get("exploitation") == "active" or (a.get("exploitation") == "poc" and a.get("automatable") == "yes"):
            return True
    return False


def record_url(cve: str) -> str:
    _, year, num = cve.split("-")
    bucket = num[:-3] if len(num) > 3 else "0"
    return CVELIST.format(year=year, bucket=bucket, cve=cve)


def run(args) -> dict:
    kev = json.loads(fetch(KEV_URL, f"kev-{args.until}.json"))
    since, until = date.fromisoformat(args.since), date.fromisoformat(args.until)
    entries = [v for v in kev["vulnerabilities"] if since <= date.fromisoformat(v["dateAdded"]) <= until]

    by_day = defaultdict(list)
    for v in entries:
        by_day[(date.fromisoformat(v["dateAdded"]) - timedelta(days=1)).isoformat()].append(v["cveID"])
    epss_before = {}
    for day, cves in sorted(by_day.items()):
        for i in range(0, len(cves), 100):
            chunk = cves[i:i + 100]
            raw = fetch(EPSS_API.format(cves=",".join(chunk), day=day), f"epss-{day}-{i}.json")
            for row in (json.loads(raw).get("data", []) if raw else []):
                epss_before[row["cve"]] = (float(row["epss"]), float(row["percentile"]))

    records = {v["cveID"]: parse_record(fetch(record_url(v["cveID"]), f"cve-{v['cveID']}.json")) for v in entries}
    cvss = {c: r["cvss"] for c, r in records.items()}

    # Population share flagged by each EPSS rule on the reference date.
    ref = (until - timedelta(days=1)).isoformat()
    bulk = fetch(EPSS_BULK.format(day=ref), f"epss-bulk-{ref}.csv.gz")
    pop_total = pop_attend = pop_track = 0
    population = {}
    for line in gzip.decompress(bulk).decode().splitlines():
        if not line.startswith("CVE-"):
            continue
        cve, e, p = line.split(",")
        population[cve] = float(e)
        pop_total += 1
        pop_attend += float(e) >= EPSS_ATTEND
        pop_track += float(p) >= EPSS_PCTL_TRACK

    # Random sample of all scored CVEs for CVSS-based and full-rule shares.
    rng = random.Random(args.seed)
    sample = rng.sample(sorted(population), args.population_sample)
    sample_recs = {c: parse_record(fetch(record_url(c), f"cve-{c}.json")) for c in sample}
    with_score = [c for c in sample if sample_recs[c]["cvss"] is not None]

    n = len(entries)
    scored = [c for c in (v["cveID"] for v in entries) if c in epss_before]
    with_cvss = [c for c in cvss if cvss[c] is not None]
    unscored_new = n - len(scored)

    def rate(k, m):
        lo, hi = wilson(k, m)
        return {"k": k, "n": m, "rate": round(k / m, 4) if m else None, "ci95": [round(lo, 4), round(hi, 4)]}

    attend = sum(epss_before[c][0] >= EPSS_ATTEND for c in scored)
    track = sum(epss_before[c][1] >= EPSS_PCTL_TRACK for c in scored)
    cvss9 = sum(cvss[c] >= 9.0 for c in with_cvss)
    cvss7 = sum(cvss[c] >= 7.0 for c in with_cvss)
    attend_full = sum(sentinel_attend(epss_before.get(c, (None,))[0], records[c],
                                      before=next(v["dateAdded"] for v in entries if v["cveID"] == c))
                      for c in records)
    either = sum((c in epss_before and (epss_before[c][0] >= EPSS_ATTEND)) or (cvss.get(c) or 0) >= 9.0
                 for c in (v["cveID"] for v in entries))

    return {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "window": {"since": args.since, "until": args.until, "kev_catalog": kev.get("catalogVersion")},
        "kev_added_in_window": n,
        "epss_scored_day_before": len(scored),
        "not_yet_scored_day_before": unscored_new,
        "with_cvss": len(with_cvss),
        "recall_day_before_kev": {
            "epss_attend_ge_0.10": rate(attend, len(scored)),
            "epss_percentile_ge_0.90": rate(track, len(scored)),
            "cvss_ge_9": rate(cvss9, len(with_cvss)),
            "cvss_ge_7": rate(cvss7, len(with_cvss)),
            "epss_attend_or_cvss_ge_9_all_kev": rate(either, n),
            "sentinel_attend_or_above_all_kev": rate(attend_full, n),
        },
        "population_flagged": {
            "reference_date": ref,
            "epss_scored_cves": pop_total,
            "epss_attend_ge_0.10": rate(pop_attend, pop_total),
            "epss_percentile_ge_0.90": rate(pop_track, pop_total),
            "random_sample": {"n": len(sample), "seed": args.seed, "with_cvss": len(with_score)},
            "cvss_ge_9": rate(sum(sample_recs[c]["cvss"] >= 9.0 for c in with_score), len(with_score)),
            "cvss_ge_7": rate(sum(sample_recs[c]["cvss"] >= 7.0 for c in with_score), len(with_score)),
            "sentinel_attend_or_above": rate(sum(sentinel_attend(population[c], sample_recs[c]) for c in sample), len(sample)),
        },
    }


def render(r: dict) -> str:
    def pct(m):
        return f"{m['rate'] * 100:.1f}% ({m['k']}/{m['n']}; 95% CI {m['ci95'][0] * 100:.1f}–{m['ci95'][1] * 100:.1f}%)" if m["n"] else "n/a"
    rc, pop = r["recall_day_before_kev"], r["population_flagged"]
    return "\n".join([
        "# CVE prioritisation evaluation",
        "",
        f"Generated {r['generated_at']} by `backend/eval/evaluate_cve_priority.py`.",
        f"Ground truth: {r['kev_added_in_window']} CVEs added to CISA KEV between {r['window']['since']} and {r['window']['until']} (catalog {r['window']['kev_catalog']}).",
        "",
        "## Would each rule have flagged them the day before CISA added them?",
        "",
        "| Rule | Flagged before KEV addition |",
        "|---|---|",
        f"| EPSS ≥ 0.10 (Sentinel \"Attend\") | {pct(rc['epss_attend_ge_0.10'])} |",
        f"| EPSS percentile ≥ 0.90 (Sentinel \"Track closely\") | {pct(rc['epss_percentile_ge_0.90'])} |",
        f"| CVSS ≥ 9.0 | {pct(rc['cvss_ge_9'])} |",
        f"| CVSS ≥ 7.0 | {pct(rc['cvss_ge_7'])} |",
        f"| EPSS ≥ 0.10 or CVSS ≥ 9.0, over all KEV additions | {pct(rc['epss_attend_or_cvss_ge_9_all_kev'])} |",
        f"| **Sentinel \"Attend\" rule without KEV** (EPSS ≥ 0.10, CISA SSVC active or PoC+automatable before the KEV date, CVSS ≥ 9 network/no-auth), over all KEV additions | {pct(rc['sentinel_attend_or_above_all_kev'])} |",
        "",
        f"{r['not_yet_scored_day_before']} of the CVEs had no EPSS score the day before (usually published that week); EPSS rows exclude them. "
        f"CVSS rows use the {r['with_cvss']} CVEs with a CVSS score in their CVE record.",
        "",
        "## How much work each rule creates",
        "",
        f"Share of all CVEs each rule flags. EPSS rows: all {pop['epss_scored_cves']:,} EPSS-scored CVEs on {pop['reference_date']}. "
        f"Other rows: a random sample of {pop['random_sample']['n']} of them (seed {pop['random_sample']['seed']}); "
        f"{pop['random_sample']['with_cvss']} have a CVSS score in their CVE record.",
        "",
        "| Rule | Share of all CVEs flagged |",
        "|---|---|",
        f"| EPSS ≥ 0.10 | {pct(pop['epss_attend_ge_0.10'])} |",
        f"| EPSS percentile ≥ 0.90 | {pct(pop['epss_percentile_ge_0.90'])} |",
        f"| CVSS ≥ 9.0 | {pct(pop['cvss_ge_9'])} |",
        f"| CVSS ≥ 7.0 | {pct(pop['cvss_ge_7'])} |",
        f"| Sentinel \"Attend\" rule without KEV | {pct(pop['sentinel_attend_or_above'])} |",
        "",
        "## Caveats",
        "",
        "- KEV addition is when CISA confirmed exploitation, not when it began.",
        "- EPSS is trained on exploitation activity; some of the same signals may have led CISA to add the CVE. This measures timeliness against KEV, not independent prediction.",
        "- CVSS comes from current CVE List V5 records (CNA and CISA-ADP; highest base score of v4.0/v3.x), which can differ from NVD's own score. "
        "Some scores may have been added after the KEV date, which favours the CVSS rows and the CVSS part of the Sentinel rule; SSVC assessments dated on or after the KEV date are ignored.",
        "- The rule rows answer \"how many would have been flagged early\"; the population rows answer \"at what cost in work\". Read them together: "
        "a rule that flags everything catches everything.",
        "",
    ])


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--since", default="2026-09-21")
    p.add_argument("--until", default="2026-12-18")
    p.add_argument("--population-sample", type=int, default=1000)
    p.add_argument("--seed", type=int, default=11)
    p.add_argument("--out", default=str(HERE.parent.parent / "docs" / "eval"))
    args = p.parse_args(argv)
    r = run(args)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "cve_priority.json").write_text(json.dumps(r, indent=2) + "\n", encoding="utf-8")
    (out / "cve_priority.md").write_text(render(r), encoding="utf-8")
    print(json.dumps(r["recall_day_before_kev"], indent=1))
    print(json.dumps(r["population_flagged"], indent=1))


if __name__ == "__main__":
    main()
