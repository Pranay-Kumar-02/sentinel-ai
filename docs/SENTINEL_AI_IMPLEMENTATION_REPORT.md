# Sentinel AI — Implementation Report (`feat/evidence-findings`)

What this branch changed, how it was checked, and what was not checked.
The branch builds on PR #3 (`perf/p2-speed-frontend-hygiene`) and has not been pushed.

## 1. Changes

### Honest UI (commit 703dac0)
| Before | After |
|---|---|
| Top bar showed `Math.random()` "live" metrics | "Your Scans Today" from local scan history; "Feed URLs" and "Critical" from the real URLhaus feed, or "—" when the feed is unavailable |
| Claims of "20+ free APIs", "GPT-4o", "24/7 always online", "500 scans/day" | Counts and descriptions that match the code: 9 data sources, free open-weight models |
| Copilot's offline fallback looked like an AI answer | Prefixed "Offline — built-in guidance, not an AI answer" |
| Every feed widget polled on its own (~60 requests/min on /intelligence, the full rate limit) | One shared request at most every 15 s |

### Evidence model (commit eb40d53 + follow-up)
- `backend/core/findings.py`: a `Finding` has a category, entity, severity and confidence (kept separate), a written reason for the confidence, the source and its link, `retrieved_at`, an explanation, a recommendation, limitations and false-positive notes. IDs are stable hashes.
- Confidence is a level (`low`/`medium`/`high`) with a reason, not a percentage. No labelled data exists yet to calibrate numbers against.
- `run_osint` adds `findings`, `sources` (per-source status: ok / pending / not_configured / unavailable), `retrieved_at` and `cached`. Existing fields (`risk_score`, `risk_flags`, `overall_verdict`) are unchanged.
- Findings come only from deterministic rules over source data. The LLM does not create findings.
- The OSINT Recon page shows a Findings panel. It is sorted by severity, only links to `https://` sources, and says that a result with missing sources is not proof of safety.

### Bugs found while building it
1. **Domain age never worked.** rdap.org answers with a redirect to the registry; the client did not follow it, so every lookup failed. The date parser also rejected RFC 3339 timestamps. Both are fixed. Redirects are capped at 3 and must stay on HTTPS.
2. **OSINT page crash.** The registrar field was the vCard's version entry (an array). Once lookups worked, React crashed on it. The backend now extracts the `fn` property; the frontend formatter returns "Unknown" for anything that is not a string.
3. **Empty hosting card.** The frontend read `geolocation`; the backend sends `ip_geolocation`.
4. **Defensive registrations.** paypa1.com has been held by MarkMonitor since 2000 (very likely PayPal's own). A look-alike held by a brand-protection registrar for over a year now gets **low confidence** (severity stays high) and adds 10 to the score instead of 30. Both conditions are required, and tests cover each one alone.

## 2. Verification

| Check | Command | Result |
|---|---|---|
| Backend tests | `cd backend && .venv/Scripts/python -m pytest -q` | 151 passed, 1 skipped |
| Frontend tests | `cd frontend && npx vitest run` | 44 passed |
| Frontend build | `VITE_API_URL=http://127.0.0.1:8000 npm run build` | OK |
| Lint (changed frontend files) | `npx eslint <files>` | clean; whole project 85 problems (was 87; the rest predate this work) |
| Tests catch the RDAP bugs | stash the fix, rerun `-k "rdap or registration"` | 5 failed without the fix, pass with it |
| Live RDAP | `check_whois("example.com")`, `("google.com")` | created 1995-08-14 and 1997-09-15 |
| Live API | `POST /osint {"url":"https://paypa1.com"}` | 1 finding (impersonation, high/high: this run predates the defensive rule), 3 of 5 sources checked |
| Browser | `/osint`, scan paypa1.com on a local build | Findings panel renders; impersonation finding high severity / low confidence with the MarkMonitor reason; registrar "MarkMonitor Inc."; hosting card filled; no new console errors |
| Browser | `/intelligence` for 60 s | feed requests ~60/min → 3/min |

## 3. Not verified / limitations
- **VirusTotal and Safe Browsing findings** were tested only with stubbed responses. No API keys were configured locally, so live scans showed these sources as "not configured".
- The brand-protection registrar list is short (5 names) and hand-picked. It will miss others.
- Confidence levels are rule-based judgements, not calibrated probabilities. A labelled evaluation set is still needed (roadmap P1).
- The evidence model covers `/osint` only. `/analyze`, email and breach results still use the old format.
- ip-api.com is still called over plain HTTP (free tier).
- The deployed site runs `main`, which has none of PRs #1–#3 or this branch.
