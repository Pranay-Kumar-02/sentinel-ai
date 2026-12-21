"""
Evaluate the CT watch's ownership triage (core/ctwatch.triage).

The triage decides which brand-named domains are "likely brand-owned" (hidden
from the review list) and which to "investigate". Two labelled sets:

  Phishing:     Phishing.Database ACTIVE domains (pinned commit, MIT) that
                contain a tracked brand's name, as a CT keyword search would
                find them. Marking one "owned" is the dangerous error.
  Brand-owned:  core/data/brand_owned_domains.txt (registrar verified through
                RDAP as a corporate brand-protection registrar). The allowlist is
                switched off for this run, so the result is not circular for the
                DNS signals. The RDAP-registrar signal is the same evidence that
                built the list, so it is reported separately.

Live DNS and RDAP: results drift as domains change hands or are taken down.

    python -m eval.evaluate_ct_triage [--per-brand 40] [--seed 7]
"""
from __future__ import annotations

import argparse
import asyncio
import json
import random
import sys
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from core import ctwatch  # noqa: E402
from eval.evaluate_lookalike import DEFAULT_PHISH_COMMIT, load_phishing, wilson  # noqa: E402

OFFICIAL = {
    "paypal": "paypal.com", "netflix": "netflix.com", "microsoft": "microsoft.com", "amazon": "amazon.com",
    "apple": "apple.com", "instagram": "instagram.com", "facebook": "facebook.com", "whatsapp": "whatsapp.com",
    "linkedin": "linkedin.com", "google": "google.com", "youtube": "youtube.com", "twitter": "twitter.com",
    "telegram": "telegram.org", "flipkart": "flipkart.com", "gmail": "gmail.com",
}
OUT = HERE.parent.parent / "docs" / "eval"


def _site(domain: str) -> dict:
    return {"site": domain, "names": {domain}, "cert_ids": set(), "issuers": Counter(), "first_seen": None,
            "last_seen": None, "in_label": True, "subdomain_only": False}


def _brand_of(domain: str) -> str | None:
    return next((b for b in sorted(OFFICIAL, key=len, reverse=True) if b in domain), None)


def _evidence_kind(g: dict) -> str:
    ev = " ".join(g.get("evidence", []))
    for key, kind in (("Same DNS name servers", "same name servers"), ("own name servers", "brand's own name servers"),
                      ("Shares DNS", "shared name servers"), ("Parked", "brand-protection parking"),
                      ("Registered through", "brand-protection registrar (RDAP)")):
        if key in ev:
            return kind
    return "none"


async def classify(domains: list[str]) -> dict[str, dict]:
    by_brand: dict[str, dict[str, dict]] = {}
    for d in domains:
        b = _brand_of(d)
        if b:
            by_brand.setdefault(b, {})[d] = _site(d)
    out = {}
    for brand, sites in by_brand.items():
        await ctwatch.triage(sites, brand, OFFICIAL[brand])
        out.update(sites)
    return out


def run(args) -> dict:
    ctwatch.OFFICIAL_RELATED_DOMAINS = frozenset()  # measure the evidence, not the allowlist
    ctwatch.MAX_RDAP = args.rdap_per_brand
    phish_all = load_phishing(args.phish_commit)
    officials = set(OFFICIAL.values())
    rng = random.Random(args.seed)
    phish = []
    for brand in OFFICIAL:
        pool = sorted({d for d in phish_all if brand in d and d not in officials and _brand_of(d) == brand})
        phish += rng.sample(pool, min(args.per_brand, len(pool)))
    owned_file = HERE.parent / "core" / "data" / "brand_owned_domains.txt"
    owned = [ln.split()[0] for ln in owned_file.read_text(encoding="utf-8").splitlines()
             if ln.strip() and not ln.startswith("#") and _brand_of(ln.split()[0])]

    res_p = asyncio.run(classify(phish))
    res_o = asyncio.run(classify(owned))

    def tally(res: dict) -> dict:
        n = len(res)
        st = Counter(g["status"] for g in res.values())
        ev = Counter(_evidence_kind(g) for g in res.values() if g["status"] == "owned")
        return {"n": n, "status": dict(st), "owned_by_evidence": dict(ev),
                "owned_rate": st.get("owned", 0) / n if n else 0, "owned_ci": wilson(st.get("owned", 0), n)}

    p, o = tally(res_p), tally(res_o)
    dns_owned = sum(v for k, v in o["owned_by_evidence"].items() if "RDAP" not in k)
    o["owned_dns_only_rate"] = dns_owned / o["n"] if o["n"] else 0
    o["owned_dns_only_ci"] = wilson(dns_owned, o["n"])
    return {
        "evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "data": {"phishing": {"source": "Phishing.Database phishing-domains-ACTIVE.txt", "commit": args.phish_commit,
                              "per_brand": args.per_brand, "seed": args.seed},
                 "brand_owned": {"source": "core/data/brand_owned_domains.txt (RDAP-verified)"}},
        "phishing": p, "brand_owned": o,
        "phishing_marked_owned": sorted((d, g["evidence"]) for d, g in res_p.items() if g["status"] == "owned"),
        "owned_missed": sorted(d for d, g in res_o.items() if g["status"] != "owned"),
    }


def render_markdown(r: dict) -> str:
    def pct(x, ci):
        return f"{x:.1%} (95% CI {ci[0]:.1%}–{ci[1]:.1%})"
    p, o = r["phishing"], r["brand_owned"]
    lines = [
        "# CT watch: ownership triage evaluation", "",
        f"Run {r['evaluated_at']} with `python -m eval.evaluate_ct_triage`. Live DNS and RDAP, so results drift.", "",
        "| Set | Domains | Marked likely brand-owned | Investigate | Inactive (no DNS) |", "|---|---|---|---|---|",
        f"| Phishing (Phishing.Database `{r['data']['phishing']['commit'][:12]}`, ≤{r['data']['phishing']['per_brand']} per brand) "
        f"| {p['n']} | {pct(p['owned_rate'], p['owned_ci'])} | {p['status'].get('investigate', 0)} | {p['status'].get('inactive', 0)} |",
        f"| Brand-owned (RDAP-verified list, allowlist off) | {o['n']} | {pct(o['owned_rate'], o['owned_ci'])} "
        f"| {o['status'].get('investigate', 0)} | {o['status'].get('inactive', 0)} |", "",
        f"Brand-owned recall from DNS evidence alone (excluding the RDAP registrar signal, which built the list): "
        f"{pct(o['owned_dns_only_rate'], o['owned_dns_only_ci'])}.", "",
        "Evidence used for brand-owned domains: " + ", ".join(f"{k} {v}" for k, v in o["owned_by_evidence"].items()) + ".", "",
        "## Phishing domains marked brand-owned", "",
    ]
    lines += [f"- `{d}`: {'; '.join(ev)}" for d, ev in r["phishing_marked_owned"]] or ["None."]
    lines += ["", "## Brand-owned domains not recognised", ""]
    lines += [f"`{d}`" for d in r["owned_missed"]] and [", ".join(f"`{d}`" for d in r["owned_missed"])] or ["None."]
    lines += ["", "## Limits", "",
              "- Phishing domains are those still listed ACTIVE at the pinned commit; many have since been taken down "
              "(\"inactive\") or transferred to the brand after a dispute, which then counts as brand-owned correctly.",
              "- The brand-owned list contains only domains held by brand-protection registrars, so it measures that "
              "kind of ownership; brands that self-register defensive domains are not represented.",
              "- RDAP lookups are capped per brand (rate limits), so some domains are decided on DNS alone."]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--phish-commit", default=DEFAULT_PHISH_COMMIT)
    ap.add_argument("--per-brand", type=int, default=40)
    ap.add_argument("--rdap-per-brand", type=int, default=30)
    ap.add_argument("--seed", type=int, default=7)
    args = ap.parse_args(argv)
    r = run(args)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "ct_triage.json").write_text(json.dumps(r, indent=2), encoding="utf-8")
    (OUT / "ct_triage.md").write_text(render_markdown(r), encoding="utf-8")
    print(render_markdown(r))


if __name__ == "__main__":
    main()
