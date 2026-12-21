# Scam-message evaluation: held-out, after rule changes

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **heldout**. Run 2026-12-21T14:21:48+00:00 with `python -m eval.evaluate_scam`.

| Data | Scams flagged (recall) | Scams marked DANGEROUS | Legitimate flagged (false alarms) | Legitimate marked DANGEROUS | Marketing spam flagged |
|---|---|---|---|---|---|
| SMS | 51.4% (148/288; 95% CI 45.6%–57.1%) | 7.6% (22/288; 95% CI 5.1%–11.3%) | 0.0% (1/2412; 95% CI 0.0%–0.2%) | 0.0% (1/2412; 95% CI 0.0%–0.2%) | 5.3% (12/225; 95% CI 3.1%–9.1%) |
| EMAIL | 50.3% (381/757; 95% CI 46.8%–53.9%) | 10.0% (76/757; 95% CI 8.1%–12.4%) | 1.1% (23/2042; 95% CI 0.8%–1.7%) | 0.1% (2/2042; 95% CI 0.0%–0.4%) | 10.8% (93/863; 95% CI 8.9%–13.0%) |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Which rules fired

- SMS scam (n=288): Promises a prize, cash or reward 39%, Premium-rate number or short code 35%, Asks you to call or text a number about money or an account 13%, Digits disguised as letters 6%, Says your account or card is blocked or at risk 3%, Names a brand but links somewhere else 1%
- SMS legit (n=2412): Asks you to share a secret code or password 0%
- EMAIL scam (n=757): Says your account or card is blocked or at risk 19%, Mailbox full or messages held: a common login lure 12%, Asks you to verify or update account details 7%, Uses urgency or threats 6%, Sender name says Usaa, address does not 6%, Asks you to call or text a number about money or an account 5%
- EMAIL legit (n=2042): Names a brand but links somewhere else 6%, Mentions account details alongside a link 2%, Mailbox full or messages held: a common login lure 0%, Promises a prize, cash or reward 0%, Shortened link hides the destination 0%, Digits disguised as letters 0%

## Data

- Mishra & Soni, SMS Phishing Dataset, Mendeley Data, doi:10.17632/f45bkkt8pr.1 (CC BY 4.0)
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): Nazario.csv
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): SpamAssasin.csv

Scam = Smishing (SMS) or Nazario phishing (email). Legitimate = ham (SMS) or SpamAssassin non-spam (email). Marketing spam is reported apart: flagging it is neither a hit nor a false alarm.

## Limits

- The SMS scams are mostly 2000s-era UK premium-rate and prize lures, with some Indian (INR) examples; modern UPI, KYC, OTP and delivery scams are under-represented.
- The email sets are older (SpamAssassin 2002; Nazario 2005 onward) and English only.
- The AI verdict path is not measured (no API key).
