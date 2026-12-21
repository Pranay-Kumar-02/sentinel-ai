# Sentinel AI — Progress

Updated 2026-12-21. Status of each piece of work; details are in the linked documents.

## Branches and pull requests
Each one stacks on the one before it. Merge them in this order.

| # | Branch | Scope | State |
|---|---|---|---|
| PR #1 | `chore/p0-deps-tests-ci` | Dependency advisories, test suite, CI | Open, CI passed |
| PR #2 | `fix/p1-detection-hardening` | Typosquat accuracy, request safety, rate limits, error hygiene | Open, CI passed |
| PR #3 | `perf/p2-speed-frontend-hygiene` | Parallel OSINT checks + cache, VirusTotal weak-signal fix, lazy globe, hooks fixes | Open, CI result not yet confirmed |
| — | `feat/evidence-findings` | Honest UI, shared feed request, evidence model, RDAP fixes, these docs | Local only, not pushed |

## Roadmap status (from `SENTINEL_AI_INNOVATION_ROADMAP.md`)
| Item | Status |
|---|---|
| Remove fabricated metrics and inaccurate claims | Done (`feat/evidence-findings`) |
| Evidence model, step 1: `/osint` | Done (`feat/evidence-findings`) |
| Evidence model for `/analyze`, email, breach | Not started |
| Labelled evaluation set (phishing + legitimate URLs) | Not started |
| KEV + EPSS CVE view (D3) | Not started |
| STIX 2.1 export (D4) | Not started |
| Connector interface (D5) | Not started |
| ip-api.com over HTTPS or a local database | Not started |
| Persistence and auth for saved investigations | Not started; needs a decision (see Architecture) |

## Needs a decision from the owner
- Push `feat/evidence-findings` and open a PR. It stacks on PR #3. Its audit document describes issues on `main` that are fixed only in the unmerged PRs. Merge PRs #1–#3 first, or keep the PR private until then.
- Configure `VIRUSTOTAL_API_KEY`, `GOOGLE_SAFE_BROWSING_KEY` and `URLHAUS_AUTH_KEY` on Render. Without them, those sources show as "not configured".
