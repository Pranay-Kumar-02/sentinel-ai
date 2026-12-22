# Secret Scanner on CredData (held-out, scored once)

Split: **heldout**. 2525 files from 168 public repositories (40.1 MB, scanned in 6.5 s). Brackets: count, then 95% interval.

| | Sentinel, all findings | Sentinel, medium and high | detect-secrets 1.5.0 |
|---|---|---|---|
| **Real credentials found** | 64.8% (1164/1795; 62.6–67.0%) | 42.9% (770/1795; 40.6–45.2%) | 30.4% (546/1795; 28.3–32.6%) |
| Private keys | 92.0% (81/88; 84.5–96.1%) | 92.0% (81/88; 84.5–96.1%) | 70.5% (62/88; 60.2–79.0%) |
| Known token formats | 78.8% (41/52; 66.0–87.8%) | 59.6% (31/52; 46.1–71.8%) | 55.8% (29/52; 42.3–68.4%) |
| Authorization headers and addresses | 59.4% (92/155; 51.5–66.8%) | 45.2% (70/155; 37.5–53.0%) | 20.6% (32/155; 15.0–27.7%) |
| Passwords | 74.3% (600/808; 71.1–77.1%) | 30.6% (247/808; 27.5–33.8%) | 36.3% (293/808; 33.0–39.6%) |
| Keys, tokens and secrets | 50.6% (350/692; 46.9–54.3%) | 49.3% (341/692; 45.6–53.0%) | 18.8% (130/692; 16.1–21.9%) |
| **False alarms** (lines labelled not a credential) | 3.1% (239/7618; 2.8–3.5%) | 0.8% (61/7618; 0.6–1.0%) | 5.0% (382/7618; 4.5–5.5%) |
| **Precision** on labelled lines | 83.0% (1163/1402; 80.9–84.8%) | 92.7% (769/830; 90.7–94.2%) | 58.7% (543/925; 55.5–61.8%) |
| Other lines flagged (no label) | 238 | 119 | 1986 |

- CredData counts test and sample credentials as real, so many hits here are not live secrets.
- Its candidate lines were gathered with other scanners, so credentials every tool missed are not counted, and the negatives are harder than ordinary code.
- Labels that are not credentials alone (UUID, nonce, salt, bucket and domain names) are not scored. Lines labelled uncertain are left out.
- 3 of the sampled files (both splits) were removed by Windows Defender and are not scored.
- Intervals treat lines as independent; lines cluster within repositories, so real uncertainty is larger.
