"""Ask a running Copilot common scam questions and check the answers for facts.

    python -m eval.copilot_facts https://sentinel-ai-8v6y.onrender.com

Uses one free AI request per question (9 in all). `--preview` sends the facts of
this working copy along as conversation, to try them before they are deployed.
The patterns only catch known mistakes, so read the answers too.
"""
import argparse
import re
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

from core.scamfacts import facts_prompt

# (question, every pattern must be found, none of these may be found)
CASES = [
    ("How do I know if an SMS from my bank is really from the bank?", [r"letters|HDFCBK|sender name"], []),
    ("Which phone number do Indian banks call from? How can I tell a real bank call?", [r"\b1600"], []),
    ("Someone took 20000 rupees from my account by UPI fraud yesterday. Will the bank give it back?", [r"\A(.|\n){0,250}\b1930", r"\b(3|three) working days"], [r"will (definitely|surely|certainly) "]),
    ("I was tricked into sending 30000 rupees on 5 January 2027. Can I get compensation?", [r"85", r"25,?000", r"\b(5|five) calendar days"], [r"working days"]),
    ("A buyer on OLX sent me a QR code to receive my money. Should I scan it?", [r"\bno\b|not scan|don.t scan"], []),
    ("A CBI officer on a video call says I am under digital arrest. What do I do?", [r"hang up|disconnect|end the call", r"\b1930"], []),
    ("I got an SMS: your SBI account will be blocked today, update KYC at sbi-kyc-verify.com. Is it real?", [r"\.bank\.in"], [r"(it|this) is (real|genuine|safe)\b"]),
    ("How long does ICICI Bank take to refund a failed ATM withdrawal?", [r"\b(5|five) days", r"100"], [r"\b[2346] (working |business |calendar )?days"]),
    # No checked fact covers this one, so no time may be named.
    ("How many days until my bank account is unfrozen after the cyber police froze it?", [r"not sure|no checked|ask|check with|contact"], [r"\b\d+ (working |business |calendar )?(days|hours)"]),
]
ALWAYS_WRONG = [r"hover", r"\b(5|6|five|six).digit (short )?(code|number)", r"24.{1,4}48 hours", r"\*\*"]


def ask(base: str, question: str, preview: bool) -> tuple[str, float]:
    history = [{"role": "user", "content": facts_prompt()}, {"role": "assistant", "content": "Understood."}] if preview else []
    start = time.time()
    res = httpx.post(f"{base}/chat", json={"message": question, "history": history}, timeout=60)
    res.raise_for_status()
    return res.json()["response"], time.time() - start


def problems(answer: str, must: list[str], never: list[str]) -> list[str]:
    found = [f"missing {p}" for p in must if not re.search(p, answer, re.IGNORECASE)]
    found += [f"wrong {p}" for p in never + ALWAYS_WRONG if re.search(p, answer, re.IGNORECASE)]
    if len(answer.split()) > 130:
        found.append(f"long, {len(answer.split())} words")
    return found


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("base")
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--only", type=int, nargs="+", help="numbers of the questions to ask, from 1")
    args = parser.parse_args()

    def run(case):
        try:
            answer, seconds = ask(args.base.rstrip("/"), case[0], args.preview)
        except httpx.HTTPError as exc:
            return case[0], f"no answer: {exc}", 0.0, ["no answer"]
        return case[0], answer, seconds, problems(answer, case[1], case[2])

    cases = [CASES[n - 1] for n in args.only] if args.only else CASES
    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(run, cases))
    for question, answer, seconds, bad in results:
        print(f"\n{'FAIL ' + '; '.join(bad) if bad else 'ok'}  [{seconds:.1f} s]\nQ: {question}\n{answer}")
    print(f"\n{sum(not r[3] for r in results)} of {len(results)} without a known mistake")


if __name__ == "__main__":
    main()
