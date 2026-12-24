# Scam-message evaluation with the Indian scripts (held-out half)

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **heldout**. Run 2026-12-24T05:14:54+00:00 with `python -m eval.evaluate_scam`.

| Data | Scams flagged (recall) | Scams marked DANGEROUS | Legitimate flagged (false alarms) | Legitimate marked DANGEROUS | Marketing spam flagged |
|---|---|---|---|---|---|
| SMS | 55.9% (161/288; 95% CI 50.1%–61.5%) | 11.1% (32/288; 95% CI 8.0%–15.3%) | 0.1% (2/2412; 95% CI 0.0%–0.3%) | 0.0% (1/2412; 95% CI 0.0%–0.2%) | 5.3% (12/225; 95% CI 3.1%–9.1%) |
| EMAIL | 55.2% (418/757; 95% CI 51.7%–58.7%) | 14.4% (109/757; 95% CI 12.1%–17.1%) | 1.4% (28/2042; 95% CI 1.0%–2.0%) | 0.2% (5/2042; 95% CI 0.1%–0.6%) | 13.4% (116/863; 95% CI 11.3%–15.9%) |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Which rules fired

- SMS scam (n=288): Promises a prize, cash or reward 39%, Premium-rate number or short code 35%, Asks you to call or text a number about money or an account 13%, Says money is waiting for you to claim 7%, Digits disguised as letters 4%, "Customer care" is an ordinary mobile number 4%
- SMS legit (n=2412): Asks you to share a secret code or password 0%, Asks you to send ID or bank details in a message 0%
- EMAIL scam (n=757): Says your account or card is blocked or at risk 13%, Mailbox full or messages held: a common login lure 12%, Says your account or service is about to be stopped 7%, Uses urgency or threats 6%, Sender name says Usaa, address does not 6%, Asks you to verify or update account details 6%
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
