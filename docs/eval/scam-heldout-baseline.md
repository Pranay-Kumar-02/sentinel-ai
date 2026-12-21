# Scam-message evaluation: held-out, before rule changes

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **heldout**. Run 2026-12-21T12:19:46+00:00 with `python -m eval.evaluate_scam`.

| Data | Scams flagged (recall) | Scams marked DANGEROUS | Legitimate flagged (false alarms) | Legitimate marked DANGEROUS | Marketing spam flagged |
|---|---|---|---|---|---|
| SMS | 1.7% (5/288; 95% CI 0.7%–4.0%) | 0.3% (1/288; 95% CI 0.1%–1.9%) | 0.0% (1/2412; 95% CI 0.0%–0.2%) | 0.0% (1/2412; 95% CI 0.0%–0.2%) | 0.4% (1/225; 95% CI 0.1%–2.5%) |
| EMAIL | 4.2% (32/757; 95% CI 3.0%–5.9%) | 1.8% (14/757; 95% CI 1.1%–3.1%) | 5.7% (117/2042; 95% CI 4.8%–6.8%) | 0.1% (3/2042; 95% CI 0.0%–0.4%) | 10.3% (89/863; 95% CI 8.5%–12.5%) |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Which rules fired

- SMS scam (n=288): Names a brand but links somewhere else 1%, Shortened link hides the destination 1%, Link imitates apple 0%, Link points to a bare IP address 0%
- SMS legit (n=2412): Asks you to share a secret code or password 0%
- EMAIL scam (n=757): Uses urgency or threats 6%, Mentions account details alongside a link 3%, Names a brand but links somewhere else 2%, Asks you to share a secret code or password 2%, Shortened link hides the destination 0%, Link points to a bare IP address 0%
- EMAIL legit (n=2042): Names a brand but links somewhere else 6%, Mentions account details alongside a link 2%, Shortened link hides the destination 0%, Asks you to share a secret code or password 0%, Uses urgency or threats 0%

## Data

- Mishra & Soni, SMS Phishing Dataset, Mendeley Data, doi:10.17632/f45bkkt8pr.1 (CC BY 4.0)
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): Nazario.csv
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): SpamAssasin.csv

Scam = Smishing (SMS) or Nazario phishing (email). Legitimate = ham (SMS) or SpamAssassin non-spam (email). Marketing spam is reported apart: flagging it is neither a hit nor a false alarm.

## Limits

- The SMS scams are mostly 2000s-era UK premium-rate and prize lures, with some Indian (INR) examples; modern UPI, KYC, OTP and delivery scams are under-represented.
- The email sets are older (SpamAssassin 2002; Nazario 2005 onward) and English only.
- The AI verdict path is not measured (no API key).
