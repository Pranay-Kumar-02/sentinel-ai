"""
Evaluate the scanner's rule-based verdict (core/textrules) on labelled messages.

This is the verdict users get when no AI provider is configured or it fails.
The AI path is not measured here (it needs a paid API key).

Data (CC BY 4.0, fetched once into eval/.cache and checked against the
publishers' checksums; never committed):
  SMS    Mishra & Soni, "SMS Phishing Dataset for Machine Learning and Pattern
         Recognition", Mendeley Data, doi:10.17632/f45bkkt8pr.1
         ham -> legit, Smishing -> scam, spam -> spam (marketing; reported apart)
  Email  Champa, "Phishing Email Curated Datasets", Zenodo,
         doi:10.5281/zenodo.8339691: Nazario.csv (phishing -> scam) and
         SpamAssasin.csv (label 0 -> legit, label 1 -> spam)

Method: duplicates removed; each message goes to "dev" or "heldout" by a hash
of its text, so the split is fixed. Change rules looking only at dev results;
score heldout once at the end.

A message counts as flagged when the verdict is SUSPICIOUS or DANGEROUS. The
rules never return SAFE, so "not flagged" means UNKNOWN.

    python -m eval.evaluate_scam --split dev --name scam-dev
    python -m eval.evaluate_scam --split heldout --name scam-heldout
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import urllib.request
import zipfile
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from core import analyzer, textrules  # noqa: E402
from eval.evaluate_lookalike import wilson  # noqa: E402

CACHE = HERE / ".cache"
OUT = HERE.parent.parent / "docs" / "eval"

SOURCES = {
    "sms": {
        "url": "https://data.mendeley.com/public-files/datasets/f45bkkt8pr/files/edb361de-918d-469f-9106-e84823830665/file_downloaded",
        "path": CACHE / "sms" / "Dataset_5971.zip",
        "sha256": "9bbf3188fdad81495d8e82825648b9b63b53fc86841a3d26c02629990b233cc3",
        "cite": "Mishra & Soni, SMS Phishing Dataset, Mendeley Data, doi:10.17632/f45bkkt8pr.1 (CC BY 4.0)",
    },
    "nazario": {
        "url": "https://zenodo.org/records/8339691/files/Nazario.csv?download=1",
        "path": CACHE / "email" / "Nazario.csv",
        "md5": "4022d055bb7cf8602f30f768f652e91e",
        "cite": "Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): Nazario.csv",
    },
    "spamassassin": {
        "url": "https://zenodo.org/records/8339691/files/SpamAssasin.csv?download=1",
        "path": CACHE / "email" / "SpamAssasin.csv",
        "md5": "d921e0b2333bfaa058bd38193e6b3fbd",
        "cite": "Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): SpamAssasin.csv",
    },
}


def _fetch(key: str) -> bytes:
    src = SOURCES[key]
    path: Path = src["path"]
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(src["url"], headers={"User-Agent": "Sentinel-AI-eval"})
        with urllib.request.urlopen(req, timeout=300) as res:  # noqa: S310 (fixed https URLs)
            path.write_bytes(res.read())
    data = path.read_bytes()
    if "sha256" in src and hashlib.sha256(data).hexdigest() != src["sha256"]:
        raise SystemExit(f"{path.name}: checksum mismatch; delete it and re-run")
    if "md5" in src and hashlib.md5(data).hexdigest() != src["md5"]:  # noqa: S324 (publisher's checksum)
        raise SystemExit(f"{path.name}: checksum mismatch; delete it and re-run")
    return data


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def split_of(text: str) -> str:
    return "dev" if hashlib.sha256(_norm(text).encode()).digest()[0] % 2 == 0 else "heldout"


def load_sms() -> list[dict]:
    raw = zipfile.ZipFile(io.BytesIO(_fetch("sms"))).read("Dataset_5971.csv").decode("utf-8")
    label = {"ham": "legit", "smishing": "scam", "spam": "spam"}
    return [{"text": r["TEXT"].strip(), "label": label[r["LABEL"].strip().lower()], "source": "sms"}
            for r in csv.DictReader(io.StringIO(raw)) if r["TEXT"].strip()]


def _email_text(r: dict) -> str:
    return f"From: {r.get('sender') or ''}\nSubject: {r.get('subject') or ''}\n\n{(r.get('body') or '').strip()}"


def load_email() -> list[dict]:
    csv.field_size_limit(10**8)
    out = []
    for key, mapping in (("nazario", {"1": "scam"}), ("spamassassin", {"0": "legit", "1": "spam"})):
        text = _fetch(key).decode("utf-8", errors="replace")
        for r in csv.DictReader(io.StringIO(text, newline="")):
            lab = mapping.get(str(r.get("label", "")).strip())
            if lab and (r.get("body") or "").strip():
                out.append({"text": _email_text(r)[:20_000], "label": lab, "source": key})
    return out


def dedupe(items: list[dict]) -> tuple[list[dict], int]:
    seen, out, conflicts = {}, [], 0
    for it in items:
        k = _norm(it["text"])
        if k in seen:
            if seen[k] != it["label"]:
                conflicts += 1
            continue
        seen[k] = it["label"]
        out.append(it)
    return out, conflicts


def assess(text: str) -> dict:
    """Exactly the inputs full_analysis gives the rules."""
    return textrules.assess(text, analyzer.extract_urls(text), analyzer.detect_urgency_language(text),
                            analyzer.detect_impersonation(text), analyzer.detect_prompt_injection(text))


def score(items: list[dict]) -> dict:
    by_label: dict[str, Counter] = {}
    fired: dict[str, Counter] = {}
    examples: dict[str, list] = {"missed_scam": [], "false_alarm": []}
    for it in items:
        r = assess(it["text"])
        v = r["verdict"]
        by_label.setdefault(it["label"], Counter())[v] += 1
        titles = sorted({f["title"] for f in r["findings"]})
        for t in titles:
            fired.setdefault(it["label"], Counter())[t] += 1
        flagged = v in ("SUSPICIOUS", "DANGEROUS")
        if it["label"] == "scam" and not flagged:
            examples["missed_scam"].append(it["text"][:300])
        if it["label"] == "legit" and flagged:
            examples["false_alarm"].append({"verdict": v, "findings": titles, "text": it["text"][:300]})

    def rate(lab: str, verdicts: tuple[str, ...]) -> dict:
        c = by_label.get(lab, Counter())
        n, k = sum(c.values()), sum(c[v] for v in verdicts)
        lo, hi = wilson(k, n)
        return {"k": k, "n": n, "rate": k / n if n else 0.0, "ci": [lo, hi]}

    return {
        "verdicts": {lab: dict(c) for lab, c in by_label.items()},
        "scam_flagged": rate("scam", ("SUSPICIOUS", "DANGEROUS")),
        "scam_dangerous": rate("scam", ("DANGEROUS",)),
        "legit_flagged": rate("legit", ("SUSPICIOUS", "DANGEROUS")),
        "legit_dangerous": rate("legit", ("DANGEROUS",)),
        "spam_flagged": rate("spam", ("SUSPICIOUS", "DANGEROUS")),
        "findings_by_label": {lab: dict(c.most_common()) for lab, c in fired.items()},
        "_examples": examples,
    }


def run(args) -> dict:
    sets = {"sms": load_sms, "email": load_email}
    result = {"evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"), "split": args.split,
              "sources": {k: v["cite"] for k, v in SOURCES.items()}, "datasets": {}}
    for name, loader in sets.items():
        items, conflicts = dedupe(loader())
        chosen = [it for it in items if args.split == "both" or split_of(it["text"]) == args.split]
        res = score(chosen)
        res["counts"] = dict(Counter(it["label"] for it in chosen))
        res["duplicates_with_conflicting_labels"] = conflicts
        result["datasets"][name] = res
    return result


def render_markdown(r: dict, title: str) -> str:
    def cell(m):
        return f"{m['rate']:.1%} ({m['k']}/{m['n']}; 95% CI {m['ci'][0]:.1%}–{m['ci'][1]:.1%})"
    lines = [f"# {title}", "",
             f"Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. "
             f"Split: **{r['split']}**. Run {r['evaluated_at']} with `python -m eval.evaluate_scam`.", "",
             "| Data | Scams flagged (recall) | Scams marked DANGEROUS | Legitimate flagged (false alarms) | Legitimate marked DANGEROUS | Marketing spam flagged |",
             "|---|---|---|---|---|---|"]
    for name, d in r["datasets"].items():
        lines.append(f"| {name.upper()} | {cell(d['scam_flagged'])} | {cell(d['scam_dangerous'])} | {cell(d['legit_flagged'])} "
                     f"| {cell(d['legit_dangerous'])} | {cell(d['spam_flagged'])} |")
    lines += ["", "Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.", "",
              "## Which rules fired", ""]
    for name, d in r["datasets"].items():
        for lab in ("scam", "legit"):
            fired = d["findings_by_label"].get(lab, {})
            n = d["counts"].get(lab, 0)
            top = ", ".join(f"{t} {c / n:.0%}" for t, c in list(fired.items())[:6]) if n else "none"
            lines.append(f"- {name.upper()} {lab} (n={n}): {top or 'none'}")
    lines += ["", "## Data", ""] + [f"- {c}" for c in r["sources"].values()] + [
        "", "Scam = Smishing (SMS) or Nazario phishing (email). Legitimate = ham (SMS) or SpamAssassin non-spam (email). "
        "Marketing spam is reported apart: flagging it is neither a hit nor a false alarm.", "",
        "## Limits", "",
        "- The SMS scams are mostly 2000s-era UK premium-rate and prize lures, with some Indian (INR) examples; "
        "modern UPI, KYC, OTP and delivery scams are under-represented.",
        "- The email sets are older (SpamAssassin 2002; Nazario 2005 onward) and English only.",
        "- The AI verdict path is not measured (no API key).",
    ]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=("dev", "heldout", "both"), default="dev")
    ap.add_argument("--name", default=None, help="write docs/eval/<name>.json/.md")
    ap.add_argument("--title", default="Scam-message evaluation")
    args = ap.parse_args(argv)
    r = run(args)
    examples = {k: v.pop("_examples") for k, v in r["datasets"].items()}
    # Message texts stay in the local cache (dataset content), only metrics are published.
    (CACHE / f"scam-errors-{args.split}.json").write_text(json.dumps(examples, indent=1), encoding="utf-8")
    md = render_markdown(r, args.title)
    if args.name:
        OUT.mkdir(parents=True, exist_ok=True)
        (OUT / f"{args.name}.json").write_text(json.dumps(r, indent=2), encoding="utf-8")
        (OUT / f"{args.name}.md").write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    main()
