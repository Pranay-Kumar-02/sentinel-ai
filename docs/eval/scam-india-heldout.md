# Indian scam messages: with the new rules (held-out half)

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **heldout**. Run 2026-12-24T05:19:11+00:00 with `python -m eval.evaluate_scam_india`.

## Real messages

| Messages | Flagged | Marked DANGEROUS | Families | Flagged, each family counted once |
|---|---|---|---|---|
| Reported scams | 48.3% (600/1241; 95% CI 45.6%–51.1%) | 32.6% (405/1241; 95% CI 30.1%–35.3%) | 847 | 38.6% |
| Genuine bank alerts (false alarms) | 0.0% (0/257; 95% CI 0.0%–1.5%) | 0.0% (0/257; 95% CI 0.0%–1.5%) | 153 | 0.0% |
| Reported marketing spam | 47.7% (21/44; 95% CI 33.8%–62.1%) | 6.8% (3/44; 95% CI 2.3%–18.2%) | 35 | 51.4% |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Reported messages checked by hand

People also report genuine messages, so "reported" does not mean "scam". A random sample, one message per family, was read and labelled before any verdict was seen (rubric in `backend/eval/labels/scam_india_heldout.json`).

| Label | Flagged | Marked DANGEROUS |
|---|---|---|
| genuine | 5.9% (8/135; 95% CI 3.0%–11.3%) | 1.5% (2/135; 95% CI 0.4%–5.2%) |
| scam | 79.4% (112/141; 95% CI 72.0%–85.3%) | 51.8% (73/141; 95% CI 43.6%–59.9%) |
| unclear | 9.1% (4/44; 95% CI 3.6%–21.2%) | 2.3% (1/44; 95% CI 0.4%–11.8%) |

| Kind of scam (publisher's label) | Flagged |
|---|---|
| banking | 46.2% (297/643; 95% CI 42.4%–50.1%) |
| delivery | 35.0% (14/40; 95% CI 22.1%–50.5%) |
| government | 46.9% (15/32; 95% CI 30.9%–63.6%) |
| others | 49.6% (122/246; 95% CI 43.4%–55.8%) |
| telecom | 54.9% (152/277; 95% CI 49.0%–60.6%) |
| wrong number | 0.0% (0/3; 95% CI 0.0%–56.2%) |

## Synthetic messages

Written by language models. They show which languages the rules cover, not real-world accuracy.

| Language | Scams flagged | Genuine look-alikes flagged |
|---|---|---|
| bn_en | 65.0% (26/40; 95% CI 49.5%–77.9%) | 0.0% (0/33; 95% CI 0.0%–10.4%) |
| en | 81.4% (48/59; 95% CI 69.6%–89.3%) | 0.0% (0/66; 95% CI 0.0%–5.5%) |
| hi | 56.5% (26/46; 95% CI 42.2%–69.8%) | 0.0% (0/39; 95% CI 0.0%–9.0%) |
| hinglish | 70.8% (114/161; 95% CI 63.4%–77.3%) | 2.0% (3/150; 95% CI 0.7%–5.7%) |
| mr_en | 60.0% (18/30; 95% CI 42.3%–75.4%) | 0.0% (0/31; 95% CI 0.0%–11.0%) |
| ta_en | 50.0% (13/26; 95% CI 32.1%–67.9%) | 18.5% (5/27; 95% CI 8.2%–36.7%) |
| te_en | 71.4% (30/42; 95% CI 56.4%–82.8%) | 2.7% (1/37; 95% CI 0.5%–13.8%) |
| all | 68.1% (275/404; 95% CI 63.4%–72.4%) | 2.3% (9/383; 95% CI 1.2%–4.4%) |

## Which rules fired (real messages)

- Reported scams: Says you must update KYC or PAN or lose your account 24%, Names a brand but links somewhere else 17%, Mentions account details alongside a link 10%, Promises a prize, cash or reward 8%, Asks you to call or text a number about money or an account 6%, Says your account or service is about to be stopped 5%, Threatens to cut your electricity 4%, Shortened link hides the destination 3%, Says your account or card is blocked or at risk 3%, Uses urgency or threats 3%
- Genuine bank alerts (false alarms): Asks you to call or text a number about money or an account 11%, Names a brand but links somewhere else 3%, Mentions account details alongside a link 1%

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
