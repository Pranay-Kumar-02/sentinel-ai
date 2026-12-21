# Secret Scanner on CredData (dev)

Split: **dev**. 2576 files from 168 public repositories (48.6 MB, scanned in 5.7 s). Brackets: count, then 95% interval.

| | Sentinel, all findings | Sentinel, medium and high | detect-secrets 1.5.0 |
|---|---|---|---|
| **Real credentials found** | 66.3% (1215/1832; 64.1–68.5%) | 43.0% (787/1832; 40.7–45.2%) | 28.9% (530/1832; 26.9–31.1%) |
| Private keys | 94.5% (86/91; 87.8–97.6%) | 94.5% (86/91; 87.8–97.6%) | 65.9% (60/91; 55.7–74.9%) |
| Known token formats | 85.5% (177/207; 80.1–89.7%) | 44.4% (92/207; 37.8–51.2%) | 39.1% (81/207; 32.7–45.9%) |
| Authorization headers and addresses | 84.9% (140/165; 78.6–89.5%) | 70.3% (116/165; 62.9–76.8%) | 16.4% (27/165; 11.5–22.8%) |
| Passwords | 65.6% (366/558; 61.6–69.4%) | 18.1% (101/558; 15.1–21.5%) | 37.6% (210/558; 33.7–41.7%) |
| Keys, tokens and secrets | 55.0% (446/811; 51.5–58.4%) | 48.3% (392/811; 44.9–51.8%) | 18.7% (152/811; 16.2–21.6%) |
| **False alarms** (lines labelled not a credential) | 2.3% (220/9531; 2.0–2.6%) | 0.5% (48/9531; 0.4–0.7%) | 4.0% (378/9531; 3.6–4.4%) |
| **Precision** on labelled lines | 84.0% (1154/1374; 82.0–85.8%) | 94.2% (780/828; 92.4–95.6%) | 58.0% (521/899; 54.7–61.1%) |
| Other lines flagged (no label) | 163 | 54 | 455 |

- CredData counts test and sample credentials as real, so many hits here are not live secrets.
- Its candidate lines were gathered with other scanners, so credentials every tool missed are not counted, and the negatives are harder than ordinary code.
- Labels that are not credentials alone (UUID, nonce, salt, bucket and domain names) are not scored. Lines labelled uncertain are left out.
- 3 of the sampled files (both splits) were removed by Windows Defender and are not scored.
- Intervals treat lines as independent; lines cluster within repositories, so real uncertainty is larger.
