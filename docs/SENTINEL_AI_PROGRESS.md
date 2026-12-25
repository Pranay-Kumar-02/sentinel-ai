# Sentinel AI — Progress

Updated 2026-12-22. Status of each piece of work; details are in the linked documents.

## Branches and pull requests
PRs #1–#11 were merged into `main` in order on 2026-12-22, and CI passed on the result.

| # | Branch | Scope | State |
|---|---|---|---|
| PR #1 | `chore/p0-deps-tests-ci` | Dependency advisories, test suite, CI | Merged |
| PR #2 | `fix/p1-detection-hardening` | Typosquat accuracy, request safety, rate limits, error hygiene | Merged |
| PR #3 | `perf/p2-speed-frontend-hygiene` | Parallel OSINT checks + cache, VirusTotal weak-signal fix, lazy globe, hooks fixes | Merged |
| PR #4 | `feat/evidence-findings` | Honest UI, shared feed request, evidence model, RDAP fixes, these docs | Merged |
| PR #5 | `feat/eval-and-cve-priority` | Email authentication from evidence, look-alike evaluation + detector fixes, exploitation-aware CVE priority | Merged |
| PR #6 | `fix/analyze-fallback` | Rule-based verdict when AI is not configured or fails; honest engine grid | Merged |
| PR #7 | `feat/dependency-risk` | Dependency Risk: SBOM / lockfile / scanner report → exploited-first fix plan | Merged |
| PR #8 | `feat/ct-watch` | Certificate Watch: CT look-alike search with passive ownership triage | Merged |
| PR #9 | `feat/scam-eval` | Scam-message evaluation and stronger rule-based verdict | Merged |
| PR #10 | `feat/command-check` | Command Check: is a pasted command a ClickFix attack? | Merged |
| PR #11 | `feat/workflow-audit` | Workflow Audit: GitHub Actions security checks | Merged |
| PR #18 | `feat/secret-scanner` | Secret Scanner: find and revoke leaked credentials, in the browser | Merged |
| PR #19 | `feat/attack-ids` | Checked ATT&CK technique IDs; result panels fixed | Merged |
| PR #20 | `fix/threat-feed` | Threat feed crash; honest outage state; totals stuck at 0 | Merged; confirmed on the live site |
| PR #21 | `feat/live-smoke-test` | Smoke test of the deployed site after each deploy | Merged |
| — | `feat/indian-scam-detection` | Indian scam scripts in English, Hindi and Hinglish, measured on real messages | Local branch |

## Roadmap status (from `SENTINEL_AI_INNOVATION_ROADMAP.md`)
| Item | Status |
|---|---|
| Remove fabricated metrics and inaccurate claims | Done (`feat/evidence-findings`) |
| Evidence model, step 1: `/osint` | Done (`feat/evidence-findings`) |
| Evidence model for email and files | Done (`feat/file-email-findings`) |
| Labelled evaluation set (phishing + legitimate URLs) | Look-alike detector and rule-based scam/phishing messages done (dev + held-out) |
| KEV + EPSS CVE view (D3) | Done (`feat/eval-and-cve-priority`) |
| Email authentication from evidence | Done (`feat/eval-and-cve-priority`) |
| Dependency Risk (SBOM / lockfile / scanner report ranking) | Done (`feat/dependency-risk`) |
| Certificate Transparency look-alike watch | Done (`feat/ct-watch`); live CT log tailing not built (R19) |
| Clear "not configured" result for `/analyze` without an LLM key | Done (`fix/analyze-fallback`) |
| Measure the rule-based text verdict on labelled messages | Done (`feat/scam-eval`): held-out recall 51% SMS / 50% email, 1.1% legitimate email flagged |
| Scam scripts aimed at people in India (D2) | Done (`feat/indian-scam-detection`): hand-checked never-seen scams caught 48% → 79%; 0 of 257 genuine bank alerts flagged; "digital arrest" and app-file scams tested, not measured |
| Command Check (ClickFix / fake-CAPTCHA paste-command checker) | Done (`feat/command-check`) |
| Workflow Audit (GitHub Actions) | Done (`feat/workflow-audit`) |
| Validate ATT&CK technique IDs from the AI | Done (`feat/attack-ids`) |
| Secret Scanner (leaked keys and passwords) | Done (`feat/secret-scanner`); Git history not scanned |
| Export: PDF and STIX 2.1 (D4) | Done (`feat/export-reports`); import into a running OpenCTI not tested |
| Phone app with share menu | Built (`feat/phone-app`); not tried on a real phone |
| Licence, code of conduct, security policy, privacy page | Written (`feat/licence-and-privacy`); not reviewed by a lawyer |
| Connector interface (D5) | Not started |
| ip-api.com over HTTPS or a local database | Not started |
| Persistence and auth for saved investigations | Not started; needs a decision (see Architecture) |

## Needs a decision from the owner
- When Pillow 13.1.0 is released, update it and remove the CVE-2026-137940 exception from `.github/workflows/ci.yml`.
- Confirm on Render that the site and backend were redeployed from `main`; this has not been checked.
- Configure `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_KEY` and `URLHAUS_AUTH_KEY` on Render. Without them, those sources show as "not configured".
