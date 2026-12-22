# Engineering Changelog

## 2026-12-22 — Live smoke test (`feat/live-smoke-test`)

**Added**
- `scripts/smoke_live.py` checks the deployed site: pages, direct links, CORS, threat feed, CVE data, Command Check and Workflow Audit. It refuses any endpoint not on its allowed list, so it cannot use AI or other paid quota.
- `.github/workflows/smoke.yml` runs it after each push to `main`, after waiting up to 20 minutes for the deploy.
- `/health` and the page's HTML report the deployed commit (from Render's `RENDER_GIT_COMMIT`).

**Known failure**: direct links such as `/scanner` return 404 until the Render rewrite rule `/*` → `/index.html` is added.

**Correction**: the threat feed crash below happened only when the latest entries included a domain name, not on every request.

**Verified**: 6 of 7 live checks pass, all but direct links; backend 405 passed / 1 skipped; frontend 136 passed. Waiting for a deploy is tested only against a fake site until this is merged.

## 2026-12-22 — Threat feed crash (`fix/threat-feed`)

**Fixed**
- `/threat-feed/live` returned 500 when the latest entries included a domain name. `extract_ip` became async in `769e559`, and the feed still called it without `await`. A host whose DNS does not answer within 5 seconds is now listed without a location.
- When the feed is down, the pages say so instead of showing zeros and "STREAMING".
- The Intelligence page's totals stayed at 0 after the feed loaded: `Counter` ignored value changes.
- Page text claimed honeypots and an intelligence network. It now names the only source, URLhaus.

**Verified**: backend 383 passed / 1 skipped; frontend 136 passed; browser check against a fake URLhaus (no key here, so not against the real one).

## 2026-12-22 — Checked ATT&CK IDs and result panels (`feat/attack-ids`)

**Added**: technique IDs from the AI are checked against MITRE ATT&CK v20.1; unknown ones are left out and named.

**Fixed**: the AI's recommended actions and the ATT&CK panels were never shown; the Email and Forensics pages lacked the AI explanation and extracted links; the results column overflowed the screen; a file full of private-key headers could freeze the Secret Scanner.

**CI**: the dependency check skips CVE-2026-137940 (Pillow `ImageMath`, not used here) until Pillow 13.1.0 is released.

**Removed**: the "Attack Chain" graphic, which showed the same hardcoded stages for every scan.

**Verified**: backend 380 passed / 1 skipped; frontend 134 passed; browser check with a canned AI answer (no live model).

## 2026-12-22 — Secret Scanner (`feat/secret-scanner`)

**Added**
- Secret Scanner page: find passwords, API keys and private keys in text, files, a folder or a public repository, with revocation steps and a copy that is safe to share. Runs entirely in the browser.
- Comparison with detect-secrets on labelled public code: `frontend/eval/secretScan.eval.mjs` → `docs/eval/secretscan-*.md`.

**Verified**: on held-out repositories it found 64.8% of labelled credentials (detect-secrets 30.4%) and flagged 3.1% of non-credentials (5.0%). Frontend 128 passed; browser check, including that scanning sends no request.

## 2026-12-22 — Workflow Audit (`feat/workflow-audit`)

**Added**
- Workflow Audit page: check a public repository's GitHub Actions workflows, or uploaded and pasted files, for script injection, unsafe use of fork code, unpinned actions, excess permissions and more, ranked by who can exploit them.
- Comparison with zizmor on 339 public repositories: `backend/eval/evaluate_wfaudit.py` → `docs/eval/wfaudit-*.md`.
- Dependency: `PyYAML`.

**Verified**: on held-out repositories Sentinel had all of zizmor's pinning, permission, trigger and secrets findings, and 28.9% of its script-injection findings (Sentinel leaves out values only maintainers can set). Backend 364 passed / 1 skipped; frontend 81 passed; browser check.

## 2026-12-21 — Command Check (`feat/command-check`)

**Added**
- Command Check page: paste a command a web page asked you to run (ClickFix, fake CAPTCHA) and see what it would do: hidden downloads, decoded payloads, system tools abused to fetch code, fake verification messages. Text only; nothing is run or fetched; addresses are defanged. Includes an "If you already ran it" checklist.
- Evaluation on real ClickFix commands (ClickGrab, Unit 42) and everyday commands (tldr-pages): `backend/eval/evaluate_cmdcheck.py` → `docs/eval/cmdcheck-*.md`.

**Verified**: no everyday command (0 of 16,532 held-out) or official installer rated DANGEROUS; real ClickFix commands 6/16 DANGEROUS on the first held-out score, 8/11 text-only and 11/11 with "a page told me" after fixes (not independent). Backend 302 passed / 1 skipped; frontend 67 passed; browser check.

## 2026-12-21 — Scam-message evaluation (`feat/scam-eval`)

**Added**
- Evaluation of the rule-based scam verdict on real labelled SMS and email (`backend/eval/evaluate_scam.py` → `docs/eval/scam-*.md`), with a baseline measured before any rule change.
- Rules for prize lures, account threats, verify-your-account requests, callback numbers, premium-rate numbers, failed-delivery notices, mailbox-full lures, digit-for-letter spelling and sender names that do not match the address.

**Changed**
- A brand named alongside an unrelated link is a weak sign unless the message also demands an account action. Two medium signs of different kinds give DANGEROUS.

**Verified**: held-out, SMS scams flagged 1.7% → 51.4%, phishing email 4.2% → 50.3%, legitimate email flagged 5.7% → 1.1%; backend 266 passed / 1 skipped. About half of scams are still missed without AI.

## 2026-12-21 — Certificate Watch (`feat/ct-watch`)

**Added**
- Certificate Watch page: search Certificate Transparency for certificates issued to names containing your brand. Your own domains are separated from the ones to investigate using DNS and registry evidence, and the rest are ranked by lure words, brand-as-subdomain, hosting platform, CA and recency. Watchlist with "new since your last check", stored in your browser.
- Evaluation: `backend/eval/evaluate_ct_triage.py` → `docs/eval/ct_triage.md`.

**Changed**
- Dependency Risk and Certificate Watch requests count toward the stricter rate limit.

**Verified**: 0.2% of 536 phishing domains marked brand-owned; 91.6% of 95 brand-owned domains recognised; backend 253 passed / 1 skipped; frontend 63 passed; browser check. crt.sh's lag and outages are reported in the page, not hidden.

## 2026-12-21 — Dependency Risk (`feat/dependency-risk`)

**Added**
- Dependency Risk page: upload an SBOM (CycloneDX, SPDX), `requirements.txt`, `package-lock.json`, or a Trivy/Grype report, and get known vulnerabilities ranked by real-world exploitation (CISA KEV, FIRST EPSS, CVSS), with the upgrade that fixes the urgent ones and the one that fixes all. Vulnerability data from OSV.dev.
- CVSS 3.x base-score calculator for advisories that publish only a vector.

**Fixed**
- Command palette entries for Breach Monitor, CVE Pulse, Typosquat Watchdog, QR Scanner and Sentinel Score did nothing (wrong routes).

**Verified**: backend 236 passed / 1 skipped; frontend 60 passed; same 22 CVEs as pip-audit on a test file; browser check. See `docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md`.

## 2026-12-21 — Scanner works without an AI key (`fix/analyze-fallback`)

**Fixed**
- Without an AI key, Threat Scanner, `/analyze` and `/fullscan` returned UNKNOWN with "Internal error" after two failed network calls. They now skip the call, say AI analysis is not configured, and give a verdict from rule-based checks (look-alike links, OTP/password requests, a brand named but linked elsewhere, and others), each shown as a finding. Rule verdicts are never SAFE. When the AI answers, its verdict is used as before.
- The Engine Results grid showed "0/10 complete" on every scan; it now reads the real response and shows "Not configured" or "Unavailable" where that is the case.
- Confidence was read from a field that does not exist (always 0% or hidden).

**Verified**: backend 214 passed / 1 skipped; frontend 57 passed; live API and browser check without a key. Rules not yet measured on labelled messages.

## 2026-12-21 — Measured detection and exploitation-aware CVE priority (`feat/eval-and-cve-priority`)

**Added**
- CVE Pulse ranks by exploitation evidence: CISA KEV, FIRST EPSS and CISA SSVC, then CVSS, in four tiers (Act now / Attend / Track closely / Track). Each reason shows its source and date; KEV entries show the due date and required action.
- "Prioritise a CVE list": paste scanner output and get every CVE ID in it ranked (`POST /cve/prioritize`). `GET /cve/feeds` reports feed freshness.
- `backend/eval/`: reproducible evaluations on public data, with results in `docs/eval/`. The look-alike detector is measured on a development set and a held-out set; CVE tiers are measured against CVEs CISA added to KEV.

**Fixed**
- Email: DKIM was checked under guessed selectors that real senders don't use, so ordinary mail was called "DKIM failed" and SUSPICIOUS. Authentication now comes from the receiving server's results and the message's own DKIM signature. Unchecked results show as "not checked", never "failed".
- Email: `paypal.com.evil.ru` in a display name or Reply-To was accepted as PayPal.
- Look-alike detector: on held-out data, brand-naming phishing domains caught rose from 74.7% to 93.7%, with false positives unchanged at 0.09%. Brand-owned domains verified through RDAP are no longer flagged.
- CVEs scored only in CVSS 4.0 showed as 0 / NONE. CVE search no longer hides CVEs older than 90 days.
- `/threat-feed/live` returns 503 "not configured" instead of 500 when no key is set.
- The top bar said "Command Center" on 9 pages. CVE cards can now be opened with the keyboard.

**Verified**: backend 201 passed / 1 skipped; frontend 50 passed; build OK; browser check of CVE Pulse. Not fixed: `/analyze` without an LLM key still returns UNKNOWN with "Internal error". See `docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md`.

## 2026-12-21 — Evidence findings and honest UI (`feat/evidence-findings`)

**Added**
- `backend/core/findings.py`: each OSINT conclusion is a finding with source, link, time checked, and separate severity and confidence (with a written reason). `/osint` responses add `findings`, `sources`, `retrieved_at` and `cached`; existing fields are unchanged.
- Findings panel on the OSINT Recon page.
- `docs/`: vision, technical audit, research register, architecture, roadmap, implementation report, progress.

**Fixed**
- Domain age never worked: RDAP lookups now follow rdap.org's redirect (HTTPS only, at most 3), and RFC 3339 dates parse.
- OSINT page crash from the raw RDAP vCard registrar value.
- Hosting/geolocation card was always empty (wrong response key).
- Look-alike domains held for over a year by brand-protection registrars (e.g. paypa1.com via MarkMonitor) are now low confidence and add 10, not 30, to the score.
- Top bar showed random numbers as live metrics; it now shows real counts or "—".
- Overstated claims (source counts, model names, uptime) corrected; Copilot's offline fallback is labelled.
- Threat-feed widgets share one request (≤ 1 per 15 s) instead of using the whole rate limit.

**Verified**: backend 151 passed / 1 skipped; frontend 44 passed; build OK; browser check of `/osint` and `/intelligence`. VirusTotal and Safe Browsing findings are tested with stubs only (no keys locally). See `docs/SENTINEL_AI_IMPLEMENTATION_REPORT.md`.

## 2026-12-21 — P2: speed, frontend fixes, repo hygiene (`perf/p2-speed-frontend-hygiene`)

**Backend**
- OSINT checks run concurrently, both inside one scan and across the URLs in `/fullscan`. With stubbed 0.2 s sources: one scan under 0.7 s (sequential ~1.0 s), three URLs under 0.5 s (sequential ~0.6 s). Real-world gains depend on the slowest third-party API.
- Finished scans are cached per URL (`OSINT_CACHE_TTL`, default 10 min); pending VirusTotal scans and transient errors are not cached.
- 1–2 VirusTotal engine flags now count as a weak signal (+10 instead of +40). Likely cause of the production google.com DANGEROUS result; not confirmed against live VirusTotal.

**Frontend**
- The 3D globe (1.87 MB of JavaScript) loads when its section nears the viewport instead of with the landing page. Checked in a production build in a browser.
- Fixed a hook-order bug in `AIReasoning` that throws when a result arrives after an empty render (reproduced by a test on the old code); same pattern fixed in `NebulaField`; duplicate style keys removed in `GlitchText`.
- Breach descriptions are rendered as text, not injected HTML.
- Component tests possible via happy-dom (dev dependency). Lint 92 → 87 problems; no hook-order, duplicate-key or parse errors remain.

**Repository**
- Readiness report corrected (google.com row was a false positive marked as a pass).
- Backend service documented in `render.yaml` as a commented block, to avoid creating a duplicate service on Blueprint sync.
- Removed the unused root `package.json` / `package-lock.json`.

**Verification**
- Clean install: frontend 31 tests, build, `npm audit --omit=dev` 0; backend 126 passed, 1 skipped; pip-audit clean.

## 2026-12-21 — P1: detection fixes and hardening (`fix/p1-detection-hardening`)

**Detection**
- Typosquat check rewritten (`core/domain.py`): Public Suffix List parsing, look-alike folding (homoglyphs, digits, punycode), subdomain and hyphen-token checks. Hand-built sets: phishing detected 10/20 → 20/20; false positives on popular legitimate domains 18/68 → 7/68, then 1/68 after listing six brand-owned domains as official. Remaining known false positive: brand names as subdomains of community sites (apple.stackexchange.com).
- UI risk score reads the real nested backend response (OSINT array, `summary`, `pre_analysis`, `is_dangerous`, `ip_geolocation`, `domain_age`).

**Security**
- Outbound requests (`core/netguard.py`): lookalike domains resolving to private/reserved addresses are not contacted; live checks connect to the validated IP and do not follow redirects; non-public IPs are never sent to ip-api; user input encoded into third-party URL paths; CVE IDs validated; DNS no longer blocks the event loop.
- Uploads (`core/uploads.py`): type detected from file bytes; Pillow restricted to PNG/JPEG/WEBP/BMP; size capped while reading.
- Errors (`core/errors.py`): clients get a category and an error id; details are logged. Safe Browsing key moved from the URL to a header.
- Rate limiting (`core/ratelimit.py`): per-client, in-memory; `TRUSTED_PROXY_HOPS` must be 1 on Render.
- LLM: untrusted content fenced with a per-request nonce; deterministic prompt-injection detection floors the verdict at SUSPICIOUS; models configurable.

**Verification**
- Backend 118 passed, 1 skipped locally; frontend 24 passed; pip-audit and npm audit clean; local uvicorn smoke test (CORS preflight, 429 with CORS headers, upload sniffing, CVE validation).
- Mutation checks: new risk-score tests fail 5/24 on the old code; the image allow-list test fails without the allow-list.
- Not verified: behaviour of a real LLM against injection attempts (tests stub the model).

## 2026-12-21 — P0: dependency security, tests, CI (`chore/p0-deps-tests-ci`)

**Security**
- Backend: pillow 12.2.0 → 13.0.0, certifi 2026.6.17 → 2026.10.18, anyio 4.14.0 → 4.14.2, urllib3 2.7.0 → 2.8.0, dnspython 2.8.0 → 2.9.2. Pillow decodes anonymous uploads and carried critical decoder advisories.
- Frontend: `npm audit fix` within existing semver ranges (16 advisories → 0). The critical Vite items only affected the dev server.

**Tooling**
- `backend/requirements.txt` re-encoded from UTF-16 to UTF-8 so Dependabot and pip-audit can read it.
- Added `backend/requirements-dev.txt`, `backend/pytest.ini` (strict xfail), frontend `npm test` (Vitest).
- Added GitHub Actions CI (backend tests + pip-audit; frontend tests, build, npm audit; lint reported but non-blocking until the existing 89 errors are fixed) and Dependabot.

**Tests**
- Backend: 41 tests. Network is blocked and API keys are blanked in every test.
- Frontend: 18 tests for the risk calculator.
- Known bugs captured as expected failures rather than fixed in this change: typosquat detection (brand in a subdomain is missed, brand substrings flag real sites; 7 cases) and the UI risk score reading the wrong response shape (2 cases).

**Decisions**
- Bumped to the first fixed version of each package instead of the latest, to keep the change small and reviewable.
- Lint is non-blocking for now: making it blocking means fixing 89 existing errors first, which is a separate change.
- No application behaviour changed in this branch.
