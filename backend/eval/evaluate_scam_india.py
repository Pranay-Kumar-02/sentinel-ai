"""
Evaluate the rule-based verdict (core/textrules) on messages Indian users get.

Companion to evaluate_scam.py, whose public data is older and mostly British.

Data (fetched once into eval/.cache at fixed revisions; never committed):
  Scams      Agarwal et al., "Fishing for Smishing", ACM IMC 2025,
             doi:10.1145/3730567.3764431 (CC BY 4.0): messages people reported
             in public. Used: messages sent from an Indian network, or naming an
             Indian bank, wallet, telecom or power company with no network given.
  Genuine    Bank and wallet alerts kept as test cases by the PennyWise SMS
             expense tracker (AGPL-3.0): the wording Indian banks send, with
             names and numbers replaced. Read as data only; no code is used.
  Synthetic  Ridham115/indian-scam-sms-synthetic-audited, Hugging Face
             (CC BY 4.0): written by language models, scams and look-alike
             genuine messages in English, Hindi and mixed styles. Reported
             apart: it shows language coverage, not real-world accuracy.

The publishers masked links, numbers, names and times. They are filled in with
neutral values (an unknown example domain unless the shortener is known, a phone
number of zeros), so rules about look-alike domains or mobile numbers get no
credit here.

Method: messages that share half of their word pairs form one family, and a
family is never split between "dev" and "heldout". Families of more than 100
messages (the best-known scripts) always go to dev. Tune on dev only; score
heldout once at the end.

    python -m eval.evaluate_scam_india --split dev --name scam-india-dev
    python -m eval.evaluate_scam_india --split heldout --name scam-india-heldout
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
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from eval.evaluate_lookalike import wilson  # noqa: E402
from eval.evaluate_scam import CACHE, OUT, assess  # noqa: E402

IMC = "https://raw.githubusercontent.com/reportsmishing/Smishing-Dataset-IMC25/a6175560b57387199871e51fbef6bc523d2516b4/dataset/final_dataset_output.csv"
IMC_SHA256 = "1bbd1e9e82c3ea023112207b80da268a5c4a07d2353c2b0898360ab037fa9a64"
SYNTHETIC = "https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited/resolve/45e92c38ba20e973ef3ff5d1893a0a710f622018/data/synthetic_audited.csv"
SYNTHETIC_SHA256 = "45bde5f156a1a42698bab209e32bcd41b3639013d772f644cc3208ed39fb61e2"
BANK_REPO = "https://raw.githubusercontent.com/sarim2000/pennywiseai-tracker/74750215de75dbe04692ade8b1a07a8bcc107f7f/parser-core/src/test/kotlin/"
_BANK = "com/pennywiseai/parser/core/bank/"
BANK_FILES = [
    *(f"Test{n}.kt" for n in (
        "AUBankParser", "AxisBankParser", "BandhanBankParser", "BankOfBarodaParser", "BankOfIndiaParser",
        "CentralBankOfIndiaParser", "CitiBankParser", "DhanlaxmiBankParser", "EquitasBankParser",
        "FederalBankMandateParsing", "FederalBankOutgoingParser", "FederalBankParser", "HDFCBankParser",
        "HDFCMandateParsing", "HDFCMutualFundParser", "HSBCBankParser", "ICICIBankParser", "IDBIBankParser",
        "IDFCFirstBankParser", "IndianBankParser", "IndusIndBankParser", "JuspayParser", "KeralaGraminBankParser",
        "KotakBankParser", "NaviMutualFundParser", "SBIParser", "SaraswatBankParser", "SouthIndianBankParser",
        "StandardCharteredBankParser", "YesBankParser", "AllNewParsers")),
    "PNBBankParserTest.kt", "PluxeeBankParserTest.kt", "SmsReportRegressionTest.kt",
    *(f"{_BANK}{n}ParserTest.kt" for n in (
        "CanaraBank", "CityUnionBank", "Cred", "DOPBank", "HSBCBank", "JanaSmallFinanceBank", "JioPay", "JupiterBank",
        "KarnatakaBank", "KeralaBank", "NSDLPaymentsBank", "PayZappWallet", "PhonePeWallet", "PunjabSindBank", "SVCBank",
        "Slice", "SuryodayBank", "TamilnadMercantileBank", "UCOBank", "UnionBank", "WBSCBLBank")),
]
CITE = [
    "Scams: Agarwal, Papasavva, Suarez-Tangil & Vasek, Fishing for Smishing, ACM IMC 2025, "
    "doi:10.1145/3730567.3764431, github.com/reportsmishing/Smishing-Dataset-IMC25 (CC BY 4.0)",
    "Genuine: anonymised bank alerts in the tests of github.com/sarim2000/pennywiseai-tracker (AGPL-3.0; read, not redistributed)",
    "Synthetic: huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited (CC BY 4.0)",
]

INDIAN_NAMES = re.compile(
    r"state bank of india|\bsbi\b|yono|hdfc|icici|axis bank|kotak|punjab national|\bpnb\b|canara|bank of baroda|"
    r"union bank of india|yes bank|idfc|indusind|\brbl\b|paytm|phonepe|mobikwik|\bjio\b|airtel|bsnl|flipkart|meesho|"
    r"myntra|snapdeal|electric|india post|irctc|income tax|\brbi\b|\btrai\b|npci|bharatpe", re.IGNORECASE)
LANGUAGES = {"English", "Hindi", "Tamil", "Telugu", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati",
             "Punjabi", "unknown", "Unknown", ""}
MASKS = {"URL": "https://masked-link.example/x", "PHONE_NUMBER": "0000000000", "DATE_TIME": "12/12",
         "EMAIL_ADDRESS": "name@masked-mail.example", "LOCATION": "Pune", "IP_ADDRESS": "10:30"}
BIG_FAMILY = 100
LABELS = Path(__file__).parent / "labels" / "scam_india_heldout.json"


def _get(url: str, path: Path, sha256: str | None = None) -> bytes:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "Sentinel-AI-eval"})
        with urllib.request.urlopen(req, timeout=120) as res:  # noqa: S310 (fixed https URLs)
            path.write_bytes(res.read())
    data = path.read_bytes()
    if sha256 and hashlib.sha256(data).hexdigest() != sha256:
        raise SystemExit(f"{path.name}: checksum mismatch; delete it and re-run")
    return data


def fill(text: str, entity: str, shortener: str) -> str:
    """Put neutral values where the publishers masked something."""
    values = dict(MASKS, NAMED_ENTITY=entity or "Company")
    if shortener:
        values["URL"] = f"https://{shortener}/x"
    return re.sub(r"<([A-Z_]{3,})>", lambda m: values.get(m.group(1), "48291"), text)


def load_scams() -> list[dict]:
    raw = _get(IMC, CACHE / "india" / "imc25.csv", IMC_SHA256).decode("utf-8", errors="replace")
    out = []
    for r in csv.DictReader(io.StringIO(raw, newline="")):
        country, entity = r["original_network_country"], r["named_entity"]
        indian = country == "IND" or (not country and INDIAN_NAMES.search(entity))
        if not indian or r["language"] not in LANGUAGES or not r["text"].strip() or not r["scam_type"]:
            continue
        kind = r["scam_type"]
        out.append({"text": fill(r["text"], entity, r["url_shortener"]).strip(), "kind": kind,
                    "label": "spam" if kind == "spam" else "scam"})
    return out


_KOTLIN_STRING = re.compile(r'"""(.*?)"""|"((?:[^"\\\n]|\\.)*)"', re.DOTALL)
_INR = re.compile(r"(?:\brs\.?|\binr|₹)\s*\.?\s*\d", re.IGNORECASE)


def load_genuine() -> list[dict]:
    def one(name: str) -> str:
        return _get(BANK_REPO + name, CACHE / "india" / "banks" / Path(name).name).decode("utf-8")
    with ThreadPoolExecutor(8) as pool:
        sources = list(pool.map(one, BANK_FILES))
    out = []
    for name, src in zip(BANK_FILES, sources, strict=True):
        for m in _KOTLIN_STRING.finditer(src):
            text = m.group(1) if m.group(1) is not None else m.group(2)
            text = text.replace("${'$'}", "$").replace('\\"', '"').replace("\\n", "\n").replace("\\$", "$").strip()
            before = src[max(0, m.start() - 12):m.start()]
            if len(text) >= 40 and _INR.search(text) and "name =" not in before:
                out.append({"text": text, "kind": Path(name).stem, "label": "legit"})
    return out


def load_synthetic() -> list[dict]:
    raw = _get(SYNTHETIC, CACHE / "india" / "synthetic.csv", SYNTHETIC_SHA256).decode("utf-8")
    return [{"text": r["text"].strip(), "kind": r["language"], "label": {"safe": "legit", "scam": "scam"}[r["label"]]}
            for r in csv.DictReader(io.StringIO(raw, newline=""))]


def _words(text: str) -> list[str]:
    return re.findall(r"[^\W\d_]+", re.sub(r"https?://\S+", " ", text.lower()))


def families(items: list[dict]) -> list[dict]:
    """Drop messages that differ only in numbers or links; give each remaining one a family and a split."""
    unique: dict[str, dict] = {}
    for it in items:
        unique.setdefault(" ".join(_words(it["text"])), it)
    keys, kept = list(unique), list(unique.values())
    pairs = [frozenset(zip(w, w[1:], strict=False)) or frozenset([tuple(w)]) for w in (k.split() for k in keys)]
    parent = list(range(len(kept)))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    having = defaultdict(list)
    for i, p in enumerate(pairs):
        shared = Counter(j for g in p for j in having[g])
        for j, n in shared.items():
            if n / (len(p) + len(pairs[j]) - n) >= 0.5:
                parent[root(i)] = root(j)
        for g in p:
            having[g].append(i)
    groups = defaultdict(list)
    for i in range(len(kept)):
        groups[root(i)].append(i)
    out = []
    for members in groups.values():
        name = min(hashlib.sha256(keys[i].encode()).hexdigest() for i in members)
        split = "dev" if len(members) > BIG_FAMILY or int(name[:2], 16) % 2 == 0 else "heldout"
        out += [dict(kept[i], family=name[:12], split=split) for i in members]
    return out


def score(items: list[dict]) -> dict:
    rows = []
    for it in items:
        r = assess(it["text"])
        rows.append(dict(it, verdict=r["verdict"], findings=sorted({f["title"] for f in r["findings"]})))

    def rate(rs: list[dict], verdicts=("SUSPICIOUS", "DANGEROUS")) -> dict:
        n, k = len(rs), sum(r["verdict"] in verdicts for r in rs)
        return {"k": k, "n": n, "rate": k / n if n else 0.0, "ci": list(wilson(k, n))}

    def by_family(rs: list[dict]) -> float:
        """Average over families, so a script sent in fifty variants counts once."""
        fam = defaultdict(list)
        for r in rs:
            fam[r["family"]].append(r["verdict"] != "UNKNOWN")
        return sum(sum(v) / len(v) for v in fam.values()) / len(fam) if fam else 0.0

    result = {}
    for label in ("scam", "legit", "spam"):
        rs = [r for r in rows if r["label"] == label]
        if rs:
            result[label] = {
                "flagged": rate(rs), "dangerous": rate(rs, ("DANGEROUS",)), "families": len({r["family"] for r in rs}),
                "flagged_family_average": by_family(rs),
                "by_kind": {k: rate([r for r in rs if r["kind"] == k]) for k in sorted({r["kind"] for r in rs})}
                if label != "legit" or len({r["kind"] for r in rs}) < 12 else {},
                "rules": dict(Counter(t for r in rs for t in r["findings"]).most_common()),
            }
    result["_rows"] = rows
    return result


def checked_sample(rows: list[dict]) -> dict:
    """The reported messages read by hand: many turned out to be genuine, so this gives the fairer numbers."""
    labels = json.loads(LABELS.read_text(encoding="utf-8"))["labels"]
    got: dict[str, list[str]] = defaultdict(list)
    for r in rows:
        label = labels.get(hashlib.sha256(r["text"].encode()).hexdigest()[:16])
        if label:
            got[label].append(r["verdict"])

    def rate(vs: list[str], verdicts=("SUSPICIOUS", "DANGEROUS")) -> dict:
        n, k = len(vs), sum(v in verdicts for v in vs)
        return {"k": k, "n": n, "rate": k / n if n else 0.0, "ci": list(wilson(k, n))}
    return {lab: {"flagged": rate(vs), "dangerous": rate(vs, ("DANGEROUS",))} for lab, vs in sorted(got.items())}


def render_markdown(r: dict, title: str) -> str:
    def cell(m):
        return f"{m['rate']:.1%} ({m['k']}/{m['n']}; 95% CI {m['ci'][0]:.1%}–{m['ci'][1]:.1%})"
    real, syn = r["real"], r["synthetic"]
    lines = [f"# {title}", "",
             f"Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. "
             f"Split: **{r['split']}**. Run {r['evaluated_at']} with `python -m eval.evaluate_scam_india`.", "",
             "## Real messages", "",
             "| Messages | Flagged | Marked DANGEROUS | Families | Flagged, each family counted once |", "|---|---|---|---|---|"]
    names = {"scam": "Reported scams", "legit": "Genuine bank alerts (false alarms)", "spam": "Reported marketing spam"}
    for lab, name in names.items():
        if lab in real:
            d = real[lab]
            lines.append(f"| {name} | {cell(d['flagged'])} | {cell(d['dangerous'])} | {d['families']} | {d['flagged_family_average']:.1%} |")
    lines += ["", "Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN."]
    if r.get("checked"):
        lines += ["", "## Reported messages checked by hand", "",
                  "People also report genuine messages, so \"reported\" does not mean \"scam\". A random sample, one message per family, "
                  "was read and labelled before any verdict was seen (rubric in `backend/eval/labels/scam_india_heldout.json`).", "",
                  "| Label | Flagged | Marked DANGEROUS |", "|---|---|---|"]
        lines += [f"| {k} | {cell(m['flagged'])} | {cell(m['dangerous'])} |" for k, m in r["checked"].items()]
    lines += ["",
              "| Kind of scam (publisher's label) | Flagged |", "|---|---|"]
    lines += [f"| {k} | {cell(m)} |" for k, m in real["scam"]["by_kind"].items()]
    lines += ["", "## Synthetic messages", "",
              "Written by language models. They show which languages the rules cover, not real-world accuracy.", "",
              "| Language | Scams flagged | Genuine look-alikes flagged |", "|---|---|---|"]
    for k, m in syn["scam"]["by_kind"].items():
        lines.append(f"| {k} | {cell(m)} | {cell(syn['legit']['by_kind'][k])} |")
    lines.append(f"| all | {cell(syn['scam']['flagged'])} | {cell(syn['legit']['flagged'])} |")
    lines += ["", "## Which rules fired (real messages)", ""]
    for lab in ("scam", "legit"):
        d = real[lab]
        lines.append(f"- {names[lab]}: " + (", ".join(f"{t} {c / d['flagged']['n']:.0%}" for t, c in list(d["rules"].items())[:10]) or "none"))
    lines += ["", "## Data", ""] + [f"- {c}" for c in CITE] + [
        "", "## Limits", "",
        "- The reported scams with a known date are from 2017 to 2023. \"Digital arrest\", parcel-in-your-name and harmful-app "
        "(APK) scams are hardly in them; those rules are covered by unit tests written from official warnings, not by measurements.",
        "- Links and numbers were masked by the publisher, so look-alike domains earn nothing here.",
        "- The genuine side is bank and wallet alerts only. No open collection of real Indian OTP, delivery or bill messages was found.",
        "- Many reported messages are genuine (debit alerts, OTPs, deliveries). In the first table they all count as scams, "
        "so it understates how many real scams are caught; the hand-checked sample corrects for this.",
        "- The sample was labelled by one reader, an AI assistant, not by independent experts.",
        "- The AI verdict is not measured (no API key).",
    ]
    return "\n".join(lines) + "\n"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=("dev", "heldout"), default="dev")
    ap.add_argument("--name", default=None, help="write docs/eval/<name>.json/.md")
    ap.add_argument("--title", default="Indian scam messages")
    args = ap.parse_args(argv)
    result = {"evaluated_at": datetime.now(UTC).isoformat(timespec="seconds"), "split": args.split, "sources": CITE}
    rows = []
    for name, loaders in (("real", (load_scams, load_genuine)), ("synthetic", (load_synthetic,))):
        items = [it for load in loaders for it in families(load()) if it["split"] == args.split]
        result[name] = score(items)
        rows += [dict(r, data=name) for r in result[name].pop("_rows")]
    if args.split == "heldout":
        result["checked"] = checked_sample([r for r in rows if r["data"] == "real"])
    # Message texts stay in the local cache; only numbers are published.
    (CACHE / f"scam-india-rows-{args.split}.json").write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding="utf-8")
    md = render_markdown(result, args.title)
    if args.name:
        (OUT / f"{args.name}.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
        (OUT / f"{args.name}.md").write_text(md, encoding="utf-8")
    print(md)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
