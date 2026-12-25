# Sentinel AI — Architecture

*2026-12-21. Describes the current design, the direction, and why. Nothing here is a commitment to new infrastructure; each step names what would justify it.*

## 1. Current (verified)

```
Browser (React SPA, localStorage history)
   │  HTTPS, JSON
   ▼
FastAPI (stateless, one process)
   ├─ middleware: CORS, rate limit, body-size cap
   ├─ core/      analyzer (LLM), llm, domain, netguard, uploads, errors, findings,
   │             emailauth (SPF/DKIM/DMARC from evidence), vulnintel (KEV + EPSS),
   │             fileparts (what a PDF or Word file can do, attachment names),
   │             aiwords (takes promises of safety out of the AI answer),
   │             aiproviders (free AI providers and their limits), notices (plain bank alerts)
   ├─ engines/   osint, forensics, email_forensics, threat_feed
   └─ routers/   breach, chat, cve, qr, typosquat, …
        │
        ▼  outbound (guarded): Groq, Cloudflare Workers AI, OpenRouter, VirusTotal, Safe Browsing, RDAP,
           ipwho.is, ipapi.is, Tor exit list, URLhaus, OffSeq Mirage, XposedOrNot, NVD, CISA KEV, FIRST EPSS, DNS

backend/eval/  offline evaluation scripts (not shipped in the API); data is
               downloaded at run time into eval/.cache and never committed
```

### Vulnerability priority (`core/vulnintel.py`)

KEV and EPSS are held in memory, loaded lazily and refreshed every 24 h; a failed refresh keeps the last good copy and is retried after 15 min. The EPSS snapshot (≈431k CVEs) is stored as sorted arrays and looked up by binary search. Tiers follow the shape of CISA's SSVC outcomes:

| Tier | Rule (first match wins) |
|---|---|
| Act now | In CISA KEV, or CISA SSVC exploitation = active |
| Attend | EPSS ≥ 0.10, or SSVC PoC + automatable, or CVSS ≥ 9.0 over the network without privileges |
| Track closely | EPSS percentile ≥ 0.90, or CVSS ≥ 7.0 |
| Track | None of the above; says "no evidence of exploitation", not "safe" |

Every reason carries its source and date. Thresholds are judgement calls, checked against KEV additions in `docs/eval/cve_priority.md`, not tuned to them.

### Dependency risk (`core/deps.py`, `POST /deps/analyze`)

Input is detected by content: CycloneDX/SPDX JSON, `requirements.txt`, `package-lock.json` → package list → OSV `querybatch` (500 per request, paginated) → advisory details (16 concurrent, cached 24 h). Trivy/Grype reports are used as matched by the scanner. Each vulnerability is ranked by `vulnintel.prioritize` (KEV, EPSS, CVSS from `core/cvss.py`); advisories without a CVE are ranked on severity only and say so. GHSA/PYSEC duplicates of one CVE are merged. Per package, the plan gives the smallest upgrade fixing the urgent (Act now / Attend) issues and the one fixing all. Limits: 5 MB, 2,000 packages, 600 advisory details per request. Version ordering is a generic tokeniser, approximate for some ecosystems.

### Certificate Watch (`core/ctwatch.py`, `GET /ct/watch`)

crt.sh keyword search (`dNSName=%brand%`, unexpired, 3 attempts, 2 at a time, non-empty answers cached 6 h) → names grouped by site (PSL private section on, so `x.vercel.app` is its own site) → passive ownership triage: official domain → allowlist → DNS (no NS = inactive; same name-server set as the official domain, its own name servers, or ≥2 shared = likely owned; brand-protection parking NS = likely owned) → registry RDAP through IANA bootstrap for up to 30 remaining (brand-protection registrar = likely owned). The rest is "investigate", ranked by lure words, brand only as a subdomain, shared hosting platform, free automated CA, and first seen within 30 days of the newest data. A search whose results lack the official domain's own certificates is reported as incomplete and not cached. The watchlist is stored in the browser (localStorage); the server keeps no state. Brands under 4 characters are refused; brands under 6 characters must appear as a whole word or next to a lure word.

When crt.sh fails or returns nothing, about 380 likely names (brand, lure word, common ending) are looked up in DNS and go through the same ownership triage. The answer is marked `names_only`, says that names outside the list are not covered, and is not saved to the watchlist.

### AI model (`core/llm.py`, `core/aiproviders.py`, `POST /chat`)

Up to four routes, in the order Groq, Cloudflare, OpenRouter main, OpenRouter reserve; a provider without a key is left out. The next route is asked when one fails or is silent for 5 s (OpenRouter 9 s); the first good answer wins, and after 28 s the rules decide alone. A provider that reports its limit is skipped until the limit ends (Groq: `retry-after`; Cloudflare and OpenRouter: midnight UTC). `/health` lists the providers that are set up and ready. The same message is answered from memory for an hour, found by a hash. Copilot answers are kept only for a first question without a check behind it.

When the AI says SAFE and the rules found a scam sign, a different model is asked too and its verdict counts. `core/notices.py` recognises bank alerts and one-time codes that ask for nothing and tells the model so; it never decides a verdict. Reasoning is switched off, because it can use up the whole answer. Links are scanned while the model reads. `/chat` serves the Copilot with instructions kept on the server; the page falls back to built-in answers when it returns 503.

### Text analysis without AI (`core/textrules.py`)

`full_analysis` always runs deterministic rules (look-alike or bare-IP links, shorteners, a brand named but linked elsewhere, requests to share an OTP/PIN/password — ignoring "never share", urgency, text addressed to an AI) and reports them as findings. They decide the verdict only when the AI gave none (`summary.analysis_mode = "rules_only"`, `ai_status` = `not_configured` or `unavailable`), so rule false positives never override a working AI verdict. Rule verdicts are DANGEROUS, SUSPICIOUS or UNKNOWN, never SAFE, and carry no percentage confidence. Message lures (prize, account threat, verify-your-account, callback, premium rate, failed delivery, mailbox full, digit-for-letter spelling, sender name vs address) were derived from the dev half of a labelled set and checked once on the held-out half (`backend/eval/evaluate_scam.py`, `docs/eval/scam-*.md`). Scam scripts aimed at people in India (KYC, SIM and power-cut threats, UPI tricks, "digital arrest", app files, job, loan and lottery fees) are in `core/scamscripts.py`: a script counts only when its parts stand close together, in English, Hindi, Hinglish and some words of other Indian languages. Broken-up words (K'Y'C, Y0N0) are joined first. Measured with `backend/eval/evaluate_scam_india.py`. DANGEROUS needs a high finding, three medium ones, or medium ones of two different kinds.

### Workflow Audit (`core/wfaudit.py`)

Static checks on the YAML node tree, so every hit keeps its line number. Expressions are reduced to the values they can output (comparisons and `contains()` cannot carry shell syntax), matched against text outsiders write, and rated by the workflow's triggers. File size, jobs, steps and total work are capped because YAML aliases can repeat a large block cheaply. The browser fetches public repositories; the endpoint (`routers/wfaudit.py`) only receives text. Evaluation: `backend/eval/collect_workflows.py`, then `backend/eval/evaluate_wfaudit.py`.

### Repo Check (`core/repocheck.py`, `repo-check/`)

One set of rules, two ways in. On the page the browser fetches settings files, lock files and the list of paths, and `POST /repo/check` judges them. The GitHub Action `repo-check/check.py` loads the same module on GitHub's computer, reads the pull request and the point where it branched off through the API, and reports only the difference. It checks nothing out and does not contact Sentinel's server. The names of the files to read are kept twice, in `repocheck.py` and `utils/repoCheck.js`; change them together.

### Secret Scanner (`frontend/src/utils/secretScan.js`)

The only analysis that runs in the browser, because the input is the secret itself: there is no endpoint, and findings carry offsets and a masked preview, never the value. Known formats run first, then private keys, JWTs, addresses, headers and SQL, then `name = value` pairs filtered by name, placeholder and entropy. The first match on a span wins. Unquoted values count only in configuration-style files. Each regex is bounded, and at most 2,000 findings are kept per file. Evaluation: `backend/eval/collect_creddata.py`, then `node eval/secretScan.eval.mjs dev|heldout` from `frontend/`.

### ATT&CK techniques (`core/attack.py`)

The AI names techniques in free text. Only IDs in `core/data/attack_techniques.json` (706 current, 161 retired, from the official v20.1 release) reach `mitre_techniques`, with MITRE's own name, tactics and link. Retired IDs follow MITRE's replacement; unknown IDs go to `mitre_rejected`. Nothing is listed for SAFE or rule-only results. To update: `eval/build_attack_ids.py`.

Result panels read the response through `frontend/src/utils/reportView.js`, not directly, because the backend nests the AI's answer.

### Command Check (`core/cmdcheck.py`)

Pure text analysis of a pasted command: normalise cosmetic obfuscation, decode up to six nested encoding layers, then match behaviours (download-and-run, system tools fetching code, hidden windows, disguised payloads, fake verification comments, tampering, persistence). Nothing is executed or fetched, and every URL returned is defanged. DANGEROUS needs a high-severity behaviour, download-and-run plus another risky sign, or a hidden window with a policy bypass or encoded payload; when the user says a page told them to run it, any medium sign is enough. Verdicts never say SAFE. Evaluation: `backend/eval/evaluate_cmdcheck.py`.

### Email authentication (`core/emailauth.py`)

Order of trust: the receiving server's topmost `Authentication-Results` header; then local DKIM verification of the message's own signatures (key looked up at the signature's `d=`/`s=`); then the sender domain's published SPF/DMARC policy, which is shown as policy, not as a pass/fail result. SPF is "not checked" without receiver evidence, since the connecting IP is unknown.

## 2. Direction: a modular monolith with an evidence core

Sentinel is maintained by one person and runs on free hosting. Microservices, event buses or a graph database would add operational cost with no user-visible gain at this scale. The direction is a **modular monolith** with three clear layers:

```
Sources (connectors)  →  Evidence (findings)  →  Presentation (verdict, UI, exports)
```

1. **Connectors** — one module per external source with a common contract: `async fetch(entity) -> SourceResult` carrying the raw data, `retrieved_at`, the source name/URL, and an `available` flag. Today this logic is inline in `run_osint`; extracting it makes sources testable in isolation and lets contributors add one without touching the core.
2. **Evidence model** (`core/findings.py`, **implemented on this branch**) — every conclusion is a `Finding` with category, entity, evidence, source, timestamps, **confidence and severity as separate fields**, explanation, recommendation, limitations and false-positive notes. Deterministic rules create findings; the LLM may explain them but never creates evidence.
3. **Presentation** — verdict escalation, risk score (kept for backwards compatibility), UI, and the PDF and STIX 2.1 exports, all derived from findings. The exports are made in the browser: `utils/caseReport.js` brings every page's result into one form, `utils/stix.js` and `components/Export/ReportSheet.jsx` write it out.

### Why findings first

- It is the precondition for everything in the original roadmap: history, investigation workspace, community intelligence and a public API all need structured, attributable evidence.
- It fixes the accuracy problems found in the audit at their root: weak signals stay visibly weak, and "how sure" no longer hides inside "how bad".
- It is additive. The existing `risk_score`, `risk_flags` and `overall_verdict` stay, so the current UI keeps working.

## 3. Steps that need a decision (not taken)

| Step | Needed when | Trade-off |
|---|---|---|
| Persistence (SQLite → Postgres) | Investigation workspace / server-side history | Requires auth and a data-retention policy; Render free tier has no persistent disk |
| Authentication | Any stored user data | Adds account management, CSRF/session design |
| Shared cache / rate-limit store (Redis) | More than one backend instance | Extra service and cost |
| Background jobs | Scheduled feeds (KEV, EPSS daily), monitoring | Free hosting sleeps when idle; a cron provider or GitHub Actions schedule may be enough |
| Graph model | Cross-investigation correlation | Start with relational edges; a graph DB only if queries demand it |

## 4. Principles applied

- **Deterministic for security decisions**, AI for language. The LLM's verdict stays one input among others; injection attempts can't lower a verdict (PR #2).
- **Fail open on enrichment, fail visible:** a missing source is recorded as unavailable and lowers confidence; it never counts as clean.
- **Standards over invention:** STIX 2.1 for export, ATT&CK v20 IDs validated, CVSS/EPSS/KEV used as published.
