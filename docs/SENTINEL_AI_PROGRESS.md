# Sentinel AI — Progress

Updated 2026-12-21. Status of each piece of work; details are in the linked documents.

## Branches and pull requests
Each one stacks on the one before it. Merge them in this order.

| # | Branch | Scope | State |
|---|---|---|---|
| PR #1 | `chore/p0-deps-tests-ci` | Dependency advisories, test suite, CI | Open, CI passed |
| PR #2 | `fix/p1-detection-hardening` | Typosquat accuracy, request safety, rate limits, error hygiene | Open, CI passed |
| PR #3 | `perf/p2-speed-frontend-hygiene` | Parallel OSINT checks + cache, VirusTotal weak-signal fix, lazy globe, hooks fixes | Open, CI passed |
| PR #4 | `feat/evidence-findings` | Honest UI, shared feed request, evidence model, RDAP fixes, these docs | Open |
| PR #5 | `feat/eval-and-cve-priority` | Email authentication from evidence, look-alike evaluation + detector fixes, exploitation-aware CVE priority | Open |
| PR #6 | `fix/analyze-fallback` | Rule-based verdict when AI is not configured or fails; honest engine grid | Open |
| PR #7 | `feat/dependency-risk` | Dependency Risk: SBOM / lockfile / scanner report → exploited-first fix plan | Open |
| PR #8 | `feat/ct-watch` | Certificate Watch: CT look-alike search with passive ownership triage | Open |
| PR #9 | `feat/scam-eval` | Scam-message evaluation and stronger rule-based verdict | Open |
| PR #10 | `feat/command-check` | Command Check: is a pasted command a ClickFix attack? | Open |
| — | `feat/workflow-audit` | Workflow Audit: GitHub Actions security checks | Local only, not pushed |

## Roadmap status (from `SENTINEL_AI_INNOVATION_ROADMAP.md`)
| Item | Status |
|---|---|
| Remove fabricated metrics and inaccurate claims | Done (`feat/evidence-findings`) |
| Evidence model, step 1: `/osint` | Done (`feat/evidence-findings`) |
| Evidence model for `/analyze`, email, breach | Not started |
| Labelled evaluation set (phishing + legitimate URLs) | Look-alike detector and rule-based scam/phishing messages done (dev + held-out) |
| KEV + EPSS CVE view (D3) | Done (`feat/eval-and-cve-priority`) |
| Email authentication from evidence | Done (`feat/eval-and-cve-priority`) |
| Dependency Risk (SBOM / lockfile / scanner report ranking) | Done (`feat/dependency-risk`) |
| Certificate Transparency look-alike watch | Done (`feat/ct-watch`); live CT log tailing not built (R19) |
| Clear "not configured" result for `/analyze` without an LLM key | Done (`fix/analyze-fallback`) |
| Measure the rule-based text verdict on labelled messages | Done (`feat/scam-eval`): held-out recall 51% SMS / 50% email, 1.1% legitimate email flagged |
| Command Check (ClickFix / fake-CAPTCHA paste-command checker) | Done (`feat/command-check`) |
| Workflow Audit (GitHub Actions) | Done (`feat/workflow-audit`) |
| STIX 2.1 export (D4) | Not started |
| Connector interface (D5) | Not started |
| ip-api.com over HTTPS or a local database | Not started |
| Persistence and auth for saved investigations | Not started; needs a decision (see Architecture) |

## Needs a decision from the owner
- Push `feat/workflow-audit` and open a PR stacked on PR #10.
- Merge PRs #1–#10 in order; the deployed site runs `main` and has none of this work.
- Configure `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_KEY` and `URLHAUS_AUTH_KEY` on Render. Without them, those sources show as "not configured".
