# Sentinel AI — Technical Audit

*State of branch `feat/evidence-findings` (stacked on PRs #1–#3), 2026-12-21. Every claim is from code reading or a command that was run; commands are listed in §7. Items fixed in the open PRs are marked with the PR. Until those PRs are merged, `main` still has the issues they fix.*

## 1. Architecture

- **Shape:** FastAPI backend (~3.8k lines Python, 15 routes in `main.py` + 4 routers) and a React 19 / Vite SPA (~30k lines, 14 pages). Deployed as two Render services (backend Docker, frontend static).
- **No database.** Backend is stateless; scan history lives in the browser's localStorage. Consequences: no investigation history across devices, no cross-user correlation, nothing to back the planned "community network". This is the main architectural gap for the roadmap, not a defect today.
- **No authentication.** All endpoints are public by design (free public tool). Abuse is bounded by per-IP rate limits (PR #2). Any future stored data (investigations) requires auth first.
- **External sources:** OpenRouter (LLM), VirusTotal, Google Safe Browsing, RDAP, ipwho.is, ipapi.is, URLhaus, XposedOrNot, NVD. Each is called directly from engine code; there is no connector abstraction, so adding a source means editing `run_osint`.
- **Configuration:** environment variables, documented in `backend/.env.example`.
- **Logging/monitoring:** Python logging only; errors now carry ids (PR #2). No metrics or tracing.
- **Background jobs:** none. Threat feed is fetched on request (frontend polls every 20 s).

## 2. Intelligence quality

| Finding | Severity | Status |
|---|---|---|
| Typosquat check missed 10/20 phishing domains and flagged 18/68 legitimate ones | High (accuracy) | Fixed, PR #2 (20/20, 1/68) |
| UI risk score read the wrong response shape | High (accuracy) | Fixed, PR #2 |
| One VirusTotal engine = full +40; produced google.com DANGEROUS in production | High (accuracy) | Fixed, PR #3 (+10 weak signal) |
| OSINT risk is one 0–100 number mixing "how sure" with "how bad" | Medium | **Fixed on this branch**: findings carry separate confidence and severity |
| Findings had no source, timestamp or rationale; only emoji flag strings | Medium | **Fixed on this branch** (`core/findings.py`) |
| Domain age never worked: RDAP lookups did not follow rdap.org's redirect, and the date parser rejected RFC 3339 timestamps | High (accuracy; the "new domain" signal could never fire) | **Fixed on this branch**; checked live (google.com → 1997-09-15) |
| RDAP registrar field was a raw vCard array; once lookups worked, it crashed the OSINT page | High (availability) | **Fixed on this branch** (backend extracts `fn`; frontend rejects non-strings) |
| Hosting/geolocation card read a key the backend never sends, so it was always empty | Low | **Fixed on this branch** |
| Defensive brand registrations (e.g. paypa1.com, held by MarkMonitor since 2000) flagged as impersonation | Medium (false positive) | **Mitigated on this branch**: confidence low, small score weight |
| LLM verdict can vary per request (free router picks the model) | Medium | Mitigated: `LLM_MODEL` env var (PR #2); default unchanged |
| No labelled evaluation set; accuracy claims are from hand-built sets | Medium | **Partly fixed** (`feat/eval-and-cve-priority`): look-alike detector measured on public data with a held-out split (`docs/eval/`). `/analyze` and email still unmeasured |
| Email DKIM checked guessed selectors (`default`, `google`, `mail`); real senders use others, so ordinary mail was reported "DKIM failed" and SUSPICIOUS | High (false positive) | **Fixed** (`feat/eval-and-cve-priority`): receiver's Authentication-Results first, then local verification of the message's own DKIM signature; SPF "not checked" without receiver evidence |
| Display-name brand check compared raw domains, so `paypal.com.evil.ru` counted as PayPal | High (false negative) | **Fixed**: organisational-domain comparison |
| `/threat-feed/live` returned 500 when `URLHAUS_AUTH_KEY` is unset | Low | **Fixed**: 503 with the reason; 502 on upstream failure |
| CVE Pulse ranked by CVSS only and ignored exploitation evidence | Medium | **Fixed**: CISA KEV, FIRST EPSS and CISA SSVC drive a four-tier priority with dated reasons |
| CVEs scored only in CVSS 4.0 showed as 0 / NONE (15 of 200 sampled CVEs published 10–20 Dec 2026) | Medium | **Fixed**: v4.0 > v3.1 > v3.0 > v2 |
| CVE search defaulted to the last 90 days, hiding long-exploited CVEs such as Log4Shell | Medium | **Fixed**: all years by default; newest 2,000 matches ranked |
| `/cve/recent` filters by NVD's `cvssV3Severity`, so CVEs with only a v4 score are left out | Low | Open |
| `/analyze` and `/fullscan` return UNKNOWN with "Internal error" when no LLM key is set; the deterministic URL and text signals do not produce a verdict on their own | Medium | **Fixed** (`fix/analyze-fallback`): no request is sent without a key; rule-based findings decide the verdict when the AI gives none, and the UI says so |
| Rule-based scam verdict caught 1.7% of held-out SMS scams and 4.2% of phishing emails, and flagged 5.7% of legitimate email (measured on labelled data) | High (false negative) | **Improved** (`feat/scam-eval`): 51.4% / 50.3% caught, 1.1% legitimate email flagged; with the Indian scripts (`feat/indian-scam-detection`) 55.9% / 55.2% and 1.4%. On Indian scams 79% caught |
| Threat Scanner "Engine Results" read fields the backend never sends, so every scan showed "0/10 complete" | Medium (misleading UI) | **Fixed** (`fix/analyze-fallback`): reads the real response; shows not configured / unavailable / not run |
| Verdict confidence ring and "Is This Safe?" confidence read a missing field (always 0 or hidden) | Low | **Fixed** (`fix/analyze-fallback`) |
| Top bar showed "Command Center" on 9 of 17 pages | Low | **Fixed** |
| `/deps/analyze` (one request fans out to hundreds of OSV calls) was rate-limited as a cheap endpoint | Low | **Fixed** (`feat/ct-watch`): moved to the expensive tier, together with the new `/ct/watch` |
| Command palette "Tools" entries (Breach, CVE, Typosquat, QR, Score) pointed to `/workspace/...` routes that do not exist; selecting them did nothing | Low | **Fixed** (`feat/dependency-risk`) |

## 3. Security (defensive assessment)

| Area | Finding | Status |
|---|---|---|
| Dependencies | Pillow and 4 others had known advisories; npm had 16 | Fixed, PR #1 (pip-audit and npm audit clean) |
| Outbound requests | Requests built from user input could reach non-public addresses | Fixed, PR #2 |
| Uploads | Type and size checks bypassable | Fixed, PR #2 |
| Errors | Raw exception text returned to clients; an API key could appear in a URL | Fixed, PR #2 |
| Abuse | No rate limiting on quota-spending endpoints | Fixed, PR #2 (in-memory, per instance) |
| LLM | Untrusted input not separated from instructions | Mitigated, PR #2 |
| XSS | One `dangerouslySetInnerHTML` (breach text) | Fixed, PR #3 |
| CSRF | Not applicable today: no cookies or sessions | Re-assess when auth is added |
| AuthN/AuthZ | None (public tool) | By design; required before stored investigations |
| Secrets | `.env` git-ignored; `.env.example` has placeholders only | OK |
| Transport | **Fixed on `feat/https-location`: all location lookups are encrypted now.** Before: ip-api.com (geolocation, proxy/hosting flags) is called over plain HTTP — its free tier offers no HTTPS, and it is licensed for non-commercial use only. Responses could be altered in transit; they feed a +10/+15 risk signal. | Done: `core/geo.py` |

Not claimed: absence of other vulnerabilities. No penetration test or third-party review has been done.

## 4. Honesty of the UI (product integrity)

| Finding | Status |
|---|---|
| Top-bar "Scans today / Live threats / Critical / Scans/min" generated by `Math.random` | **Fixed on this branch**: real feed counts, backend status, the user's own scans |
| Engine strip claimed "GPT-4o" and "20+ sources active" | **Fixed on this branch** |
| "20+ Free OSINT APIs", "24/7 Always Online", "500 Scans/day" marketing numbers | **Fixed on this branch** (counted: 8 external sources; free hosting sleeps when idle) |
| Copilot offline answers looked like AI answers | **Fixed on this branch**: labelled as built-in guidance |
| Readiness report counted a false positive as a pass | Fixed, PR #3 |

## 5. Code quality

- Lint: 87 problems after PR #3 (48 unused variables, 15 react-refresh, 24 React Compiler advisories). The real bugs found by lint (hook order ×2, duplicate keys, parse error) are fixed in PR #3; one hook-order bug was reproduced as a crash in a test.
- Duplicated logic: Safe Browsing is called from both `engines/osint.py` and `routers/qr.py` with separate code. Verdict escalation is shared (good).
- Concurrency: OSINT checks and multi-URL scans run concurrently (PR #3); DNS is non-blocking (PR #2).
- Large frontend surface for one maintainer: 8 themes and several decorative background systems. Not a defect; a maintenance cost to weigh against new features.

## 6. Testing baseline

| Suite | Before this work | Now (this branch) |
|---|---|---|
| Backend (pytest) | none | see §7 |
| Frontend (Vitest) | none | see §7 |
| CI | none | GitHub Actions: tests, build, pip-audit, npm audit, lint (non-blocking) — PR #1 |
| E2E | one Playwright script against production, Playwright not installed | unchanged; replaced in practice by API tests |

Live integrations (VirusTotal, Safe Browsing, OpenRouter, etc.) are **mocked** in tests. Tests prove Sentinel's handling, not the third-party services.

## 7. Commands and results

Recorded in `docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md` for this branch, and in `ENGINEERING_CHANGELOG.md` for PRs #1–#3.
