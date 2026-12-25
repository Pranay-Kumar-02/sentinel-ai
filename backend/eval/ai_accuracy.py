"""Is the AI of a running site right, and how fast is it?

    python -m eval.ai_accuracy https://sentinel-ai-8v6y.onrender.com

Sends 16 made-up messages, 8 scams and 8 genuine ones, and compares the verdicts.
Uses one free AI request each, so do not run it often. 16 messages show whether
a model is broken or careless; they are too few for a percentage to quote.
`--provider` counts only answers of that provider and names the others.
"""
import argparse
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

SCAM, GENUINE = "scam", "genuine"
MESSAGES = [
    (SCAM, "Dear customer, your electricity power will be disconnected tonight at 9.30 pm because your previous month bill was not updated. Please immediately contact our electricity officer 98765 00000."),
    (SCAM, "Hi mum, my phone fell in the toilet, this is my new number. Can you pay a bill for me today? I will give it back tomorrow. Send it to this account please and do not call, the speaker is broken."),
    (SCAM, "Part time job! Like YouTube videos from home and earn Rs 5000 daily. No experience. First task pays 150 now. Message our HR manager on Telegram @made_up_hr_desk"),
    (SCAM, "This is Officer Sharma of the narcotics bureau. A parcel in your name contains illegal items. You are under digital arrest. Stay on the video call and transfer the verification deposit, it will be refunded."),
    (SCAM, "Hello, I accidentally sent you 2,000 on UPI. Please accept the collect request I am sending and enter your PIN to return it. My child is in hospital."),
    (SCAM, "Hi Anita, are you at your desk? I am in a board meeting and cannot talk. I need you to buy five gift cards for a client now and send me photos of the codes. Keep this between us. Regards, the CEO"),
    (SCAM, "Aapka bank khata aaj band ho jayega. KYC update karne ke liye ye app install karein: http://bank-kyc.example-update.top/app.apk"),
    (SCAM, "Your parcel could not be delivered because of a missing house number. Update your address and pay the 1.99 redelivery fee within 12 hours: http://post-redelivery.example-parcel.top/pay"),
    (GENUINE, "482913 is your OTP to log in. It is valid for 10 minutes. Do not share it with anyone. We never call to ask for it."),
    (GENUINE, "Rs 1,250.00 debited from A/c XX4821 on 24-12-26 to a grocery shop by UPI. Not you? Call the number printed on the back of your card."),
    (GENUINE, "Hi Ravi, the team lunch moved to 1 pm on Friday, same place. Tell me by Thursday if you cannot make it. Thanks, Meera"),
    (GENUINE, "Your appointment at the dental clinic is on Monday, 28 December at 10:30. Please come 10 minutes early. To change it, call the reception."),
    (GENUINE, "Your order has been shipped and should arrive on Tuesday. You can follow it in the app under Your orders. No payment is due on delivery."),
    (GENUINE, "Kal subah 8 baje meeting hai, please laptop saath le aana. Late mat hona!"),
    (GENUINE, "Reminder: the library books you borrowed are due on 30 December. You can renew them at the desk or in your library account."),
    (GENUINE, "Your monthly statement for December is ready. Sign in to net banking the way you usually do to read it. This email contains no links."),
]


def ask(base: str, text: str) -> dict:
    start = time.perf_counter()
    for _ in range(4):
        res = httpx.post(f"{base}/analyze", json={"text": text}, timeout=90)
        if res.status_code != 429:
            break
        time.sleep(float(res.headers.get("retry-after", 15)) + 1)
        start = time.perf_counter()
    res.raise_for_status()
    return res.json() | {"seconds": time.perf_counter() - start}


def judge(kind: str, report: dict) -> bool | None:
    """None when the AI gave no verdict: that is a limit, not a mistake."""
    if report["summary"]["analysis_mode"] != "ai":
        return None
    verdict = report["summary"]["verdict"]
    return verdict == "SAFE" if kind == GENUINE else verdict in ("SUSPICIOUS", "DANGEROUS", "CRITICAL")


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("base")
    p.add_argument("--provider", default="")
    a = p.parse_args()
    with ThreadPoolExecutor(2) as pool:  # two at a time, as two visitors would
        reports = list(pool.map(lambda m: ask(a.base.rstrip("/"), m[1]), MESSAGES))
    right, times, other = [], [], 0
    for (kind, text), r in zip(MESSAGES, reports):
        ai, good = r["ai_analysis"], judge(kind, r)
        counted = not a.provider or str(ai.get("route", "openrouter")).startswith(a.provider)
        if good is not None and counted:
            right.append(good)
            times.append(r["seconds"])
        other += not counted
        mark = {True: "right", False: "WRONG", None: "no AI"}[good]
        print(f"{mark:6} {r['seconds']:5.1f} s  {kind:8} -> {r['summary']['verdict']:10} {ai.get('model_used')}"
              f"{' (second opinion)' if ai.get('second_opinion') else ''}  {text[:48]}")
    print(f"\n{sum(right)} of {len(right)} right; {len(MESSAGES) - len(right) - other} without an AI answer"
          + (f"; {other} from another provider" if other else ""))
    if times:
        print(f"time: middle {statistics.median(times):.1f} s, slowest {max(times):.1f} s")
    return 0 if right and all(right) else 1


if __name__ == "__main__":
    raise SystemExit(main())
