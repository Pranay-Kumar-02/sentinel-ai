# Indian scam messages: before the new rules (held-out half)

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **heldout**. Run 2026-12-24T05:14:54+00:00 with `python -m eval.evaluate_scam_india`.

## Real messages

| Messages | Flagged | Marked DANGEROUS | Families | Flagged, each family counted once |
|---|---|---|---|---|
| Reported scams | 28.7% (356/1241; 95% CI 26.2%–31.3%) | 10.0% (124/1241; 95% CI 8.4%–11.8%) | 847 | 23.3% |
| Genuine bank alerts (false alarms) | 0.8% (2/257; 95% CI 0.2%–2.8%) | 0.8% (2/257; 95% CI 0.2%–2.8%) | 153 | 1.3% |
| Reported marketing spam | 45.5% (20/44; 95% CI 31.7%–59.9%) | 0.0% (0/44; 95% CI 0.0%–8.0%) | 35 | 50.0% |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Reported messages checked by hand

People also report genuine messages, so "reported" does not mean "scam". A random sample, one message per family, was read and labelled before any verdict was seen (rubric in `backend/eval/labels/scam_india_heldout.json`).

| Label | Flagged | Marked DANGEROUS |
|---|---|---|
| genuine | 5.9% (8/135; 95% CI 3.0%–11.3%) | 0.7% (1/135; 95% CI 0.1%–4.1%) |
| scam | 48.2% (68/141; 95% CI 40.1%–56.4%) | 13.5% (19/141; 95% CI 8.8%–20.1%) |
| unclear | 15.9% (7/44; 95% CI 7.9%–29.4%) | 0.0% (0/44; 95% CI 0.0%–8.0%) |

| Kind of scam (publisher's label) | Flagged |
|---|---|
| banking | 30.5% (196/643; 95% CI 27.0%–34.1%) |
| delivery | 25.0% (10/40; 95% CI 14.2%–40.2%) |
| government | 3.1% (1/32; 95% CI 0.6%–15.7%) |
| others | 23.6% (58/246; 95% CI 18.7%–29.3%) |
| telecom | 32.9% (91/277; 95% CI 27.6%–38.6%) |
| wrong number | 0.0% (0/3; 95% CI 0.0%–56.2%) |

## Synthetic messages

Written by language models. They show which languages the rules cover, not real-world accuracy.

| Language | Scams flagged | Genuine look-alikes flagged |
|---|---|---|
| bn_en | 12.5% (5/40; 95% CI 5.5%–26.1%) | 0.0% (0/33; 95% CI 0.0%–10.4%) |
| en | 44.1% (26/59; 95% CI 32.2%–56.7%) | 1.5% (1/66; 95% CI 0.3%–8.1%) |
| hi | 4.3% (2/46; 95% CI 1.2%–14.5%) | 0.0% (0/39; 95% CI 0.0%–9.0%) |
| hinglish | 31.1% (50/161; 95% CI 24.4%–38.6%) | 1.3% (2/150; 95% CI 0.4%–4.7%) |
| mr_en | 10.0% (3/30; 95% CI 3.5%–25.6%) | 0.0% (0/31; 95% CI 0.0%–11.0%) |
| ta_en | 19.2% (5/26; 95% CI 8.5%–37.9%) | 0.0% (0/27; 95% CI 0.0%–12.5%) |
| te_en | 14.3% (6/42; 95% CI 6.7%–27.8%) | 0.0% (0/37; 95% CI 0.0%–9.4%) |
| all | 24.0% (97/404; 95% CI 20.1%–28.4%) | 0.8% (3/383; 95% CI 0.3%–2.3%) |

## Which rules fired (real messages)

- Reported scams: Says your account or card is blocked or at risk 18%, Names a brand but links somewhere else 17%, Mentions account details alongside a link 10%, Asks you to call or text a number about money or an account 7%, Promises a prize, cash or reward 7%, Shortened link hides the destination 3%, Asks you to verify or update account details 3%, Uses urgency or threats 3%, Mailbox full or messages held: a common login lure 1%, Digits disguised as letters 0%
- Genuine bank alerts (false alarms): Asks you to call or text a number about money or an account 11%, Names a brand but links somewhere else 3%, Mentions account details alongside a link 1%, Link imitates kotak 1%

## Data

- Scams: Agarwal, Papasavva, Suarez-Tangil & Vasek, Fishing for Smishing, ACM IMC 2025, doi:10.1145/3730567.3764431, github.com/reportsmishing/Smishing-Dataset-IMC25 (CC BY 4.0)
- Genuine: anonymised bank alerts in the tests of github.com/sarim2000/pennywiseai-tracker (AGPL-3.0; read, not redistributed)
- Synthetic: huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited (CC BY 4.0)

## Limits

- The reported scams with a known date are from 2017 to 2023. "Digital arrest", parcel-in-your-name and harmful-app (APK) scams are hardly in them; those rules are covered by unit tests written from official warnings, not by measurements.
- Links and numbers were masked by the publisher, so look-alike domains earn nothing here.
- The genuine side is bank and wallet alerts only. No open collection of real Indian OTP, delivery or bill messages was found.
- Many reported messages are genuine (debit alerts, OTPs, deliveries). In the first table they all count as scams, so it understates how many real scams are caught; the hand-checked sample corrects for this.
- The sample was labelled by one reader, an AI assistant, not by independent experts.
- The AI verdict is not measured (no API key).
