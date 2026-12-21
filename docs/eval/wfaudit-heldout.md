# Workflow auditor: agreement with zizmor (held-out, scored once)

`core/wfaudit.py` against zizmor 1.33.1 (offline, default persona). Split: **heldout**: 1878 workflow files from 169 public repositories. Run 2026-12-21T21:31:20+00:00.

| Check | Unit | Sentinel | zizmor | Both | zizmor's findings Sentinel also has | Sentinel's findings zizmor also has |
|---|---|---|---|---|---|---|
| Script injection | step | 119 | 332 | 96 | 28.9% (96/332; 95% CI 24.3–34.0%) | 80.7% (96/119; 95% CI 72.7–86.8%) |
| Fork-guard opt-out | step | 10 | 10 | 10 | 100.0% (10/10; 95% CI 72.2–100.0%) | 100.0% (10/10; 95% CI 72.2–100.0%) |
| Unpinned actions | step | 5193 | 5193 | 5193 | 100.0% (5193/5193; 95% CI 99.9–100.0%) | 100.0% (5193/5193; 95% CI 99.9–100.0%) |
| Privileged triggers | file | 277 | 271 | 271 | 100.0% (271/271; 95% CI 98.6–100.0%) | 97.8% (271/277; 95% CI 95.4–99.0%) |
| Token permissions | file | 330 | 310 | 310 | 100.0% (310/310; 95% CI 98.8–100.0%) | 93.9% (310/330; 95% CI 90.8–96.0%) |
| secrets: inherit | job | 74 | 74 | 74 | 100.0% (74/74; 95% CI 95.1–100.0%) | 100.0% (74/74; 95% CI 95.1–100.0%) |
| Spoofable bot checks | job | 5 | 6 | 5 | 83.3% (5/6; 95% CI 43.6–97.0%) | 100.0% (5/5; 95% CI 56.5–100.0%) |

zizmor is a reference, not ground truth: these are agreement rates, not accuracy.

- Script injection: zizmor also flags matrix.*, branch names and other values only maintainers can set. Sentinel leaves those out or rates them low; `outsider_injection` in the JSON counts the rest.
- Intervals treat findings as independent, but findings cluster within a repository, so real uncertainty is larger.
- 0 repositories were left out because zizmor could not load them; Sentinel rejected 1 files as unparsable.
- Repositories: `wfaudit-sample.json` (language and star bands, pinned commits, at most 25 files each). Popular projects are better maintained than average. Findings are not listed per repository.
