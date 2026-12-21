"""
Reproducible accuracy evaluation of the look-alike domain detector
(core/domain.check_typosquatting) on real data.

  Legitimate: Tranco top-sites list, pinned by list ID (https://tranco-list.eu).
  Phishing:   Phishing.Database ACTIVE domains, pinned by git commit (MIT).

Both are downloaded on first run into eval/.cache (git-ignored) and never
committed: Tranco includes non-commercial upstream data. Nothing is fetched
from, resolved, or visited on the phishing domains themselves; only the
domain strings are analysed.

Usage:
    python -m eval.evaluate_lookalike [--tranco LGNZ4] [--phish-commit d2d168a...]
        [--legit-top 100000] [--phish-sample 20000] [--seed 7] [--out ../docs/eval]

What the numbers mean:
  * False-positive rate: share of popular legitimate sites flagged. Popularity
    is not proof of legitimacy (the list can contain abused domains), so this
    is an upper bound on true false positives; flagged sites are listed for
    review.
  * Flag rate on phishing domains is NOT recall for phishing in general: most
    phishing uses compromised or random domains, which a look-alike detector
    is not meant to catch. The "brand-token" subset (domains containing the
    text of a tracked brand) approximates the detector's target population.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import random
import sys
import time
import urllib.request
import zipfile
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from core.domain import KNOWN_BRANDS, check_typosquatting, registrable_domain  # noqa: E402

CACHE = HERE / ".cache"
DEFAULT_TRANCO = "LGNZ4"                                     # built 2026-12-20
DEFAULT_PHISH_COMMIT = "d2d168aa5681289c5ecc3ffd38499dc251ed9a69"  # 2026-12-20
PHISH_URL = "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/{commit}/phishing-domains-ACTIVE.txt"
TRANCO_URL = "https://tranco-list.eu/download_daily/{list_id}"
TRANCO_CSV_URL = "https://tranco-list.eu/download/{list_id}/1000000"


def _fetch(url: str, dest: Path) -> bytes:
    if dest.exists():
        return dest.read_bytes()
    CACHE.mkdir(exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "sentinel-ai-eval"})
    with urllib.request.urlopen(req, timeout=120) as res:  # noqa: S310 (fixed https URLs)
        data = res.read()
    dest.write_bytes(data)
    return data


def load_tranco(list_id: str, top: int, offset: int = 0) -> list[str]:
    raw = _fetch(TRANCO_CSV_URL.format(list_id=list_id), CACHE / f"tranco-{list_id}.csv")
    if raw[:2] == b"PK":  # some mirrors serve a zip
        raw = zipfile.ZipFile(io.BytesIO(raw)).read("top-1m.csv")
    out = []
    for line in raw.decode().splitlines():
        rank, _, domain = line.partition(",")
        if domain and int(rank) > offset:
            out.append(domain.strip().lower())
        if len(out) >= top:
            break
    return out


def load_phishing(commit: str) -> list[str]:
    raw = _fetch(PHISH_URL.format(commit=commit), CACHE / f"phish-{commit[:12]}.txt")
    domains = {line.strip().lower() for line in raw.decode(errors="replace").splitlines()}
    return sorted(d for d in domains if d and not d.startswith("#"))


def wilson(k: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% Wilson score interval for a proportion."""
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, centre - half), min(1.0, centre + half))


def has_brand_token(domain: str) -> str | None:
    label = (registrable_domain(domain) or domain).split(".")[0]
    full = domain.replace(".", "-")
    for brand in sorted(KNOWN_BRANDS, key=len, reverse=True):
        if len(brand) >= 4 and (brand in label or brand in full):
            return brand
    return None


def run(args) -> dict:
    legit = load_tranco(args.tranco, args.legit_top, args.legit_offset)
    phish_all = load_phishing(args.phish_commit)
    legit_set = set(load_tranco(args.tranco, args.legit_offset + args.legit_top))  # exclusion uses all ranks seen
    overlap = sorted(d for d in phish_all if registrable_domain(d) in legit_set)
    phish_pool = [d for d in phish_all if registrable_domain(d) not in legit_set]
    rng = random.Random(args.seed)
    phish = rng.sample(phish_pool, min(args.phish_sample, len(phish_pool)))

    t0 = time.perf_counter()
    legit_hits = []
    for rank, d in enumerate(legit, args.legit_offset + 1):
        r = check_typosquatting(d)
        if r.get("is_typosquatting"):
            legit_hits.append({"rank": rank, "domain": d, "brand": r.get("matched_brand"), "technique": r.get("technique")})
    phish_flags, techniques, brand_subset, brand_subset_hits = 0, Counter(), 0, 0
    missed_brand = []
    for d in phish:
        r = check_typosquatting(d)
        hit = bool(r.get("is_typosquatting"))
        phish_flags += hit
        if hit:
            techniques[r.get("technique", "").split(" (")[0]] += 1
        if has_brand_token(d):
            brand_subset += 1
            brand_subset_hits += hit
            if not hit and len(missed_brand) < 25:
                missed_brand.append(d)
    elapsed = time.perf_counter() - t0
    n_checks = len(legit) + len(phish)

    def rate(k, n):
        lo, hi = wilson(k, n)
        return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "ci95": [round(lo, 4), round(hi, 4)]}

    return {
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "detector": "core.domain.check_typosquatting",
        "brands_tracked": len(KNOWN_BRANDS),
        "data": {
            "legitimate": {"source": "Tranco", "list_id": args.tranco, "top": len(legit), "offset": args.legit_offset,
                           "url": f"https://tranco-list.eu/list/{args.tranco}"},
            "phishing": {"source": "Phishing.Database phishing-domains-ACTIVE.txt", "commit": args.phish_commit,
                         "total_domains": len(phish_all), "excluded_as_in_tranco": len(overlap),
                         "sampled": len(phish), "seed": args.seed},
        },
        "false_positive_rate_tranco": rate(len(legit_hits), len(legit)),
        "false_positive_rate_tranco_top10k": rate(sum(h["rank"] <= 10_000 for h in legit_hits), min(10_000, len(legit)))
        if args.legit_offset == 0 else None,
        "flag_rate_all_phishing": rate(phish_flags, len(phish)),
        "flag_rate_brand_token_phishing": rate(brand_subset_hits, brand_subset),
        "phishing_techniques": dict(techniques.most_common()),
        "legit_flagged": legit_hits[:500],
        "brand_token_misses_sample": missed_brand,
        "overlap_examples": overlap[:15],
        "throughput_domains_per_s": round(n_checks / elapsed, 1),
    }


def render_markdown(r: dict) -> str:
    def pct(m):
        return (f"{m['rate'] * 100:.2f}% ({m['k']:,} / {m['n']:,}; 95% CI "
                f"{m['ci95'][0] * 100:.2f}–{m['ci95'][1] * 100:.2f}%)") if m["n"] else "n/a"
    d = r["data"]
    lines = [
        "# Look-alike detector evaluation",
        "",
        f"Generated {r['generated_at']} by `backend/eval/evaluate_lookalike.py`. Rerun with the same arguments to reproduce.",
        "",
        "| Data | Pinned to | Size |",
        "|---|---|---|",
        f"| Legitimate: [Tranco]({d['legitimate']['url']}) | list `{d['legitimate']['list_id']}` | ranks {d['legitimate']['offset'] + 1:,}–{d['legitimate']['offset'] + d['legitimate']['top']:,} |",
        f"| Phishing: [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) ACTIVE domains (MIT) | commit `{d['phishing']['commit'][:12]}` | {d['phishing']['total_domains']:,} total; {d['phishing']['excluded_as_in_tranco']:,} excluded (also in Tranco); {d['phishing']['sampled']:,} sampled, seed {d['phishing']['seed']} |",
        "",
        "## Results",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| False positives, Tranco ranks {d['legitimate']['offset'] + 1:,}–{d['legitimate']['offset'] + d['legitimate']['top']:,} | {pct(r['false_positive_rate_tranco'])} |",
        *([f"| False positives, Tranco top 10,000 | {pct(r['false_positive_rate_tranco_top10k'])} |"]
          if r.get("false_positive_rate_tranco_top10k") else []),
        f"| Flagged, all sampled phishing domains | {pct(r['flag_rate_all_phishing'])} |",
        f"| Flagged, phishing domains containing a tracked brand name | {pct(r['flag_rate_brand_token_phishing'])} |",
        f"| Speed | {r['throughput_domains_per_s']:,} domains/s (single process) |",
        "",
        "## How to read this",
        "",
        "- **False positives** are popular sites the detector flags. Popular is not proof of legitimate, so each is listed below for review; the true rate is at most this.",
        "- **Flag rate on all phishing** is not recall. Most phishing uses compromised or random domains, which a look-alike detector is not designed to catch. It shows what share of real phishing this one signal covers.",
        f"- **Brand-name subset** is the detector's target: phishing domains whose text contains one of the {r['brands_tracked']} tracked brands. Misses here are the actionable errors.",
        "- Phishing labels come from a community list and contain some errors; domains also in Tranco were excluded for that reason.",
        "",
        "## Flagged legitimate domains (first 30)",
        "",
        "| Rank | Domain | Brand | Technique |",
        "|---|---|---|---|",
        *[f"| {h['rank']:,} | {h['domain']} | {h['brand']} | {h['technique']} |" for h in r["legit_flagged"][:30]],
        "",
        "## Techniques among flagged phishing domains",
        "",
        *[f"- {k or 'other'}: {v:,}" for k, v in r["phishing_techniques"].items()],
        "",
        "## Brand-name phishing domains the detector missed (sample, defanged)",
        "",
        *[f"- `{m.replace('.', '[.]')}`" for m in r["brand_token_misses_sample"]],
        "",
    ]
    return "\n".join(lines)


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--tranco", default=DEFAULT_TRANCO)
    p.add_argument("--phish-commit", default=DEFAULT_PHISH_COMMIT)
    p.add_argument("--legit-top", type=int, default=100_000)
    p.add_argument("--legit-offset", type=int, default=0, help="skip the first N ranks (held-out evaluation)")
    p.add_argument("--name", default="lookalike", help="output file stem")
    p.add_argument("--phish-sample", type=int, default=20_000)
    p.add_argument("--seed", type=int, default=7)
    p.add_argument("--out", default=str(HERE.parent.parent / "docs" / "eval"))
    args = p.parse_args(argv)
    result = run(args)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"{args.name}.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    (out / f"{args.name}.md").write_text(render_markdown(result), encoding="utf-8")
    print(json.dumps({k: v for k, v in result.items() if k.endswith(("rate_tranco", "top10k", "phishing", "per_s"))}, indent=2))


if __name__ == "__main__":
    main()
