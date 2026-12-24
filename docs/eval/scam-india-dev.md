# Indian scam messages: with the new rules (practice half)

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **dev**. Run 2026-12-24T05:19:11+00:00 with `python -m eval.evaluate_scam_india`.

## Real messages

| Messages | Flagged | Marked DANGEROUS | Families | Flagged, each family counted once |
|---|---|---|---|---|
| Reported scams | 79.2% (2221/2805; 95% CI 77.6%–80.6%) | 64.0% (1794/2805; 95% CI 62.2%–65.7%) | 825 | 44.8% |
| Genuine bank alerts (false alarms) | 0.0% (0/177; 95% CI 0.0%–2.1%) | 0.0% (0/177; 95% CI 0.0%–2.1%) | 116 | 0.0% |
| Reported marketing spam | 52.8% (19/36; 95% CI 37.0%–68.0%) | 5.6% (2/36; 95% CI 1.5%–18.1%) | 32 | 46.9% |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

| Kind of scam (publisher's label) | Flagged |
|---|---|
| banking | 85.2% (1796/2108; 95% CI 83.6%–86.7%) |
| delivery | 18.0% (9/50; 95% CI 9.8%–30.8%) |
| government | 82.1% (69/84; 95% CI 72.6%–88.9%) |
| others | 66.8% (221/331; 95% CI 61.5%–71.6%) |
| telecom | 54.5% (126/231; 95% CI 48.1%–60.8%) |
| wrong number | 0.0% (0/1; 95% CI 0.0%–79.3%) |

## Synthetic messages

Written by language models. They show which languages the rules cover, not real-world accuracy.

| Language | Scams flagged | Genuine look-alikes flagged |
|---|---|---|
| bn_en | 55.2% (16/29; 95% CI 37.5%–71.6%) | 0.0% (0/33; 95% CI 0.0%–10.4%) |
| en | 85.1% (57/67; 95% CI 74.7%–91.7%) | 0.0% (0/70; 95% CI 0.0%–5.2%) |
| hi | 63.4% (26/41; 95% CI 48.1%–76.4%) | 0.0% (0/41; 95% CI 0.0%–8.6%) |
| hinglish | 82.8% (135/163; 95% CI 76.3%–87.8%) | 0.0% (0/165; 95% CI 0.0%–2.3%) |
| mr_en | 77.1% (27/35; 95% CI 61.0%–87.9%) | 3.2% (1/31; 95% CI 0.6%–16.2%) |
| ta_en | 73.7% (28/38; 95% CI 58.0%–85.0%) | 0.0% (0/34; 95% CI 0.0%–10.2%) |
| te_en | 75.0% (15/20; 95% CI 53.1%–88.8%) | 0.0% (0/26; 95% CI 0.0%–12.9%) |
| all | 77.4% (304/393; 95% CI 73.0%–81.2%) | 0.2% (1/400; 95% CI 0.0%–1.4%) |

## Which rules fired (real messages)

- Reported scams: Says you must update KYC or PAN or lose your account 54%, Names a brand but links somewhere else 34%, Mentions account details alongside a link 28%, Shortened link hides the destination 12%, Uses urgency or threats 11%, Threatens to cut your electricity 6%, Reward points "expiring": redeem through this link 6%, Asks you to call or text a number about money or an account 6%, Says your account or card is blocked or at risk 5%, Key words are broken up to dodge spam filters 5%
- Genuine bank alerts (false alarms): Asks you to call or text a number about money or an account 15%, Names a brand but links somewhere else 6%, Mentions account details alongside a link 3%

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
