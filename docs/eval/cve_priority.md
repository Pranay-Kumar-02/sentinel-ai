# CVE prioritisation evaluation

Generated 2026-12-21T10:35:37+00:00 by `backend/eval/evaluate_cve_priority.py`.
Ground truth: 145 CVEs added to CISA KEV between 2026-09-21 and 2026-12-18 (catalog 2026.12.18).

## Would each rule have flagged them the day before CISA added them?

| Rule | Flagged before KEV addition |
|---|---|
| EPSS ≥ 0.10 (Sentinel "Attend") | 15.8% (15/95; 95% CI 9.8–24.4%) |
| EPSS percentile ≥ 0.90 (Sentinel "Track closely") | 21.1% (20/95; 95% CI 14.1–30.3%) |
| CVSS ≥ 9.0 | 47.6% (69/145; 95% CI 39.6–55.7%) |
| CVSS ≥ 7.0 | 82.8% (120/145; 95% CI 75.8–88.0%) |
| EPSS ≥ 0.10 or CVSS ≥ 9.0, over all KEV additions | 51.7% (75/145; 95% CI 43.6–59.7%) |
| **Sentinel "Attend" rule without KEV** (EPSS ≥ 0.10, CISA SSVC active or PoC+automatable before the KEV date, CVSS ≥ 9 network/no-auth), over all KEV additions | 60.7% (88/145; 95% CI 52.6–68.3%) |

50 of the CVEs had no EPSS score the day before (usually published that week); EPSS rows exclude them. CVSS rows use the 145 CVEs with a CVSS score in their CVE record.

## How much work each rule creates

Share of all CVEs each rule flags. EPSS rows: all 429,432 EPSS-scored CVEs on 2026-12-17. Other rows: a random sample of 1000 of them (seed 11); 586 have a CVSS score in their CVE record.

| Rule | Share of all CVEs flagged |
|---|---|
| EPSS ≥ 0.10 | 4.2% (17946/429432; 95% CI 4.1–4.2%) |
| EPSS percentile ≥ 0.90 | 10.0% (42948/429432; 95% CI 9.9–10.1%) |
| CVSS ≥ 9.0 | 10.6% (62/586; 95% CI 8.3–13.3%) |
| CVSS ≥ 7.0 | 52.6% (308/586; 95% CI 48.5–56.6%) |
| Sentinel "Attend" rule without KEV | 12.8% (128/1000; 95% CI 10.9–15.0%) |

## Caveats

- KEV addition is when CISA confirmed exploitation, not when it began.
- EPSS is trained on exploitation activity; some of the same signals may have led CISA to add the CVE. This measures timeliness against KEV, not independent prediction.
- CVSS comes from current CVE List V5 records (CNA and CISA-ADP; highest base score of v4.0/v3.x), which can differ from NVD's own score. Some scores may have been added after the KEV date, which favours the CVSS rows and the CVSS part of the Sentinel rule; SSVC assessments dated on or after the KEV date are ignored.
- The rule rows answer "how many would have been flagged early"; the population rows answer "at what cost in work". Read them together: a rule that flags everything catches everything.
