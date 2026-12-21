# Scam-message evaluation: dev split, after rule changes

Rule-based verdict (`core/textrules.py`), the path used when no AI provider is configured or it fails. Split: **dev**. Run 2026-12-21T14:20:45+00:00 with `python -m eval.evaluate_scam`.

| Data | Scams flagged (recall) | Scams marked DANGEROUS | Legitimate flagged (false alarms) | Legitimate marked DANGEROUS | Marketing spam flagged |
|---|---|---|---|---|---|
| SMS | 60.0% (153/255; 95% CI 53.9%–65.8%) | 12.5% (32/255; 95% CI 9.0%–17.2%) | 0.0% (0/2422; 95% CI 0.0%–0.2%) | 0.0% (0/2422; 95% CI 0.0%–0.2%) | 3.1% (7/229; 95% CI 1.5%–6.2%) |
| EMAIL | 51.2% (410/801; 95% CI 47.7%–54.6%) | 8.0% (64/801; 95% CI 6.3%–10.1%) | 1.1% (23/2049; 95% CI 0.7%–1.7%) | 0.1% (3/2049; 95% CI 0.0%–0.4%) | 14.6% (124/851; 95% CI 12.4%–17.1%) |

Flagged = SUSPICIOUS or DANGEROUS. The rules never answer SAFE; unflagged messages are UNKNOWN.

## Which rules fired

- SMS scam (n=255): Promises a prize, cash or reward 44%, Premium-rate number or short code 33%, Asks you to call or text a number about money or an account 17%, Says your account or card is blocked or at risk 8%, Digits disguised as letters 6%, Names a brand but links somewhere else 1%
- SMS legit (n=2422): none
- EMAIL scam (n=801): Says your account or card is blocked or at risk 20%, Mailbox full or messages held: a common login lure 10%, Sender name says Usaa, address does not 7%, Uses urgency or threats 6%, Asks you to verify or update account details 3%, Mentions account details alongside a link 3%
- EMAIL legit (n=2049): Names a brand but links somewhere else 6%, Mentions account details alongside a link 3%, Mailbox full or messages held: a common login lure 0%, Promises a prize, cash or reward 0%, Asks you to call or text a number about money or an account 0%, Digits disguised as letters 0%

## Data

- Mishra & Soni, SMS Phishing Dataset, Mendeley Data, doi:10.17632/f45bkkt8pr.1 (CC BY 4.0)
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): Nazario.csv
- Champa, Phishing Email Curated Datasets, Zenodo, doi:10.5281/zenodo.8339691 (CC BY 4.0): SpamAssasin.csv

Scam = Smishing (SMS) or Nazario phishing (email). Legitimate = ham (SMS) or SpamAssassin non-spam (email). Marketing spam is reported apart: flagging it is neither a hit nor a false alarm.

## Limits

- The SMS scams are mostly 2000s-era UK premium-rate and prize lures, with some Indian (INR) examples; modern UPI, KYC, OTP and delivery scams are under-represented.
- The email sets are older (SpamAssassin 2002; Nazario 2005 onward) and English only.
- The AI verdict path is not measured (no API key).
