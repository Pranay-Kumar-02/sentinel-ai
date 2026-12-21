# Workflow auditor: agreement with zizmor

`core/wfaudit.py` against zizmor 1.33.1 (offline, default persona). Split: **dev**: 2242 workflow files from 168 public repositories. Run 2026-12-21T21:31:19+00:00.

| Check | Unit | Sentinel | zizmor | Both | zizmor's findings Sentinel also has | Sentinel's findings zizmor also has |
|---|---|---|---|---|---|---|
| Script injection | step | 164 | 363 | 135 | 37.2% (135/363; 95% CI 32.4–42.3%) | 82.3% (135/164; 95% CI 75.8–87.4%) |
| Fork-guard opt-out | step | 17 | 17 | 17 | 100.0% (17/17; 95% CI 81.6–100.0%) | 100.0% (17/17; 95% CI 81.6–100.0%) |
| Unpinned actions | step | 4716 | 4716 | 4716 | 100.0% (4716/4716; 95% CI 99.9–100.0%) | 100.0% (4716/4716; 95% CI 99.9–100.0%) |
| Privileged triggers | file | 242 | 241 | 241 | 100.0% (241/241; 95% CI 98.4–100.0%) | 99.6% (241/242; 95% CI 97.7–99.9%) |
| Token permissions | file | 403 | 324 | 324 | 100.0% (324/324; 95% CI 98.8–100.0%) | 80.4% (324/403; 95% CI 76.2–84.0%) |
| secrets: inherit | job | 154 | 154 | 154 | 100.0% (154/154; 95% CI 97.6–100.0%) | 100.0% (154/154; 95% CI 97.6–100.0%) |
| Spoofable bot checks | job | 4 | 10 | 4 | 40.0% (4/10; 95% CI 16.8–68.7%) | 100.0% (4/4; 95% CI 51.0–100.0%) |

zizmor is a reference, not ground truth: these are agreement rates, not accuracy.

- Script injection: zizmor also flags matrix.*, branch names and other values only maintainers can set. Sentinel leaves those out or rates them low; `outsider_injection` in the JSON counts the rest.
- Intervals treat findings as independent, but findings cluster within a repository, so real uncertainty is larger.
- 2 repositories were left out because zizmor could not load them; Sentinel rejected 0 files as unparsable.
- Repositories: `wfaudit-sample.json` (language and star bands, pinned commits, at most 25 files each). Popular projects are better maintained than average. Findings are not listed per repository.
