# Sentinel AI — Innovation Roadmap

*2026-12-21. Opportunities are ranked by evidence, usefulness to the project's actual users, feasibility on free infrastructure, and fit with the original vision. Research references (R1–R9) point to the research register.*

## 1. Five differentiating ideas

### D1. Evidence-first verdicts ("show your work")
- **Problem:** verdicts from free checkers, and from Sentinel until now, are single numbers. Users can't tell a weak signal from a strong one; Sentinel itself rated google.com DANGEROUS from one weak signal.
- **Users:** the public (understand why), analysts (verify before acting).
- **Existing tools:** VirusTotal shows raw engine counts without interpretation; LLM wrappers explain without evidence.
- **Approach:** every result is a list of findings with source, time, confidence and severity kept separate, plus known limitations. **Started on this branch.**
- **Evidence:** R7 (explanations help when concise and feature-based); Sentinel's own false positive.
- **Complexity:** low–medium. **Success measure:** false-positive rate on a labelled set; every finding has a source and timestamp (enforced by tests).

### D2. Scam-message triage for India-focused channels
- **Problem:** the original users receive SMS/WhatsApp/UPI scams; most tools target email and English.
- **Approach:** UPI collect-request patterns, Indian bank/brand lookalikes, Hindi/Hinglish urgency cues, phone-number reputation where a free source exists.
- **Evidence:** 4,543 different reported Indian scam texts (R30), official warnings (R32–R33).
- **Complexity:** medium. **Success:** precision/recall on a labelled Indian scam set.

### D3. Known-exploited-first vulnerability view
- **Problem:** CVE floods; CVSS alone over-prioritises.
- **Approach:** CVE Pulse enriched with CISA KEV (exploited now) and EPSS (likely soon), clearly labelled as different kinds of evidence.
- **Evidence:** R2, R3. **Complexity:** low (free, unauthenticated feeds). **Success:** each CVE shows KEV status and EPSS with retrieval date.

### D4. Interoperable by default (STIX 2.1 export)
- **Problem:** small tools are dead ends; analysts re-enter data elsewhere.
- **Approach:** export a scan's findings as a STIX 2.1 bundle, importable into OpenCTI/MISP. As built: an address becomes an indicator only when VirusTotal (strong result) or Safe Browsing lists it; every other address is only "seen".
- **Evidence:** R6. **Complexity:** medium. **Success:** bundle validates against the STIX 2.1 schema and imports into OpenCTI.

### D5. Maintained, small connector SDK
- **Problem:** SpiderFoot's upstream is dormant (R5); its breadth is hard to maintain.
- **Approach:** a documented connector contract (architecture §2) so contributors add one source with tests, instead of a large built-in module catalogue.
- **Complexity:** medium. **Success:** a new connector needs one file plus tests and no core edits.

**Deliberately not proposed:** active scanning (needs authorisation workflows Sentinel doesn't have), attribution of threat actors (OSINT can't support it reliably), graph databases (no correlation data yet to justify them).

## 2. Prioritised roadmap

| P | Item | Evidence | Acceptance criteria | Status |
|---|---|---|---|---|
| P0 | Remove fabricated UI metrics and inaccurate claims | Audit §4 | No `Math.random` in any data display; every number traced to a source | **Done on this branch** |
| P0 | Merge PRs #1–#3 (dependency, accuracy and security fixes) | Audit §2–3 | CI green on `main` | Waiting on owner |
| P1 | Evidence model for OSINT (D1, step 1) | Audit §2 | Findings with separate confidence/severity, source, timestamps; tests | **Done on this branch** for `/osint` (backend + OSINT Recon page). Not yet applied to `/analyze`, email or breach results |
| P1 | Labelled evaluation set (phishing + benign + Indian scams) and a precision/recall report | Audit §2 | Script reproduces the numbers; published in README | **Partly done**: look-alike detector (`feat/eval-and-cve-priority`) and rule-based scam/phishing messages (`feat/scam-eval`, R20–R21), dev + held-out (`docs/eval/`). Indian messages: D2. AI path not yet measured |
| P1 | Validate LLM-reported ATT&CK IDs against v20 | R1 | Unknown IDs dropped or flagged | **Done** (`feat/attack-ids`): checked against v20.1, unknown IDs left out and named |
| P1 | Secret Scanner: leaked credentials found in the browser, with revocation steps | R27–R29 | Better recall and fewer false alarms than detect-secrets on held-out labelled code; no pasted text leaves the browser | **Done** (`feat/secret-scanner`); about one in three labelled credentials missed |
| P1 | Workflow Audit: GitHub Actions checks ranked by who can exploit them | R24–R26 | Agreement with zizmor on held-out repositories reported per check | **Done** (`feat/workflow-audit`); outsider-injection rule has little real-world data (2 cases) |
| P1 | Command Check: explain pasted commands (ClickFix / fake CAPTCHA) | R22–R23 | Real ClickFix commands rated DANGEROUS; no everyday command or official installer rated DANGEROUS | **Done** (`feat/command-check`); small real sample (39 commands) |
| P2 | Certificate Watch: CT look-alike search with ownership triage | R16–R19 | 0.2% of phishing domains marked brand-owned; 91.6% of brand-owned domains recognised | **Done** (`feat/ct-watch`); live log tailing pending a hosting decision |
| P2 | Dependency Risk: SBOM / lockfile / scanner report ranked by exploitation (extends D3) | R14, R15 | Same CVEs as pip-audit on a test file; exploited-first plan with fix versions | **Done** (`feat/dependency-risk`) |
| P2 | KEV + EPSS in CVE Pulse (D3) | R2, R3 | Fields shown with retrieval date; daily cache | **Done** (`feat/eval-and-cve-priority`): KEV + EPSS + SSVC tiers, dated reasons, paste-to-rank, evaluation against KEV additions |
| P2 | Findings for email and forensics results | D1, R42–R43 | Same model across all analysers | **Done** (`feat/file-email-findings`) |
| P2 | HTTPS geolocation (provider or local database) | Audit §3 | No plain-HTTP outbound calls | Built on `feat/https-location`: ipwho.is, then ipapi.is, and the Tor Project's exit list |
| P2 | Extract connectors from `run_osint` (D5) | Architecture §2 | Each source testable alone | Open |
| P3 | STIX 2.1 export (D4) | R6, R41 | Schema-valid bundle | **Done** (`feat/export-reports`): valid for the official checker and read by MISP's converter. Import into a running OpenCTI not tested |
| P3 | India-focused scam triage (D2) | R30–R33 | Labelled-set metrics | **Done** (`feat/indian-scam-detection`): 79% of hand-checked held-out scams caught (48% before), [results](eval/scam-india-heldout.md). Phone-number reputation not built: no free source checked |
| P3 | Persistence + auth → investigation workspace | Architecture §3 | Decision needed (hosting cost) | Needs owner decision |

## 3. Next upgrades, ranked (December 2026)

Ranked by how much a security engineer gains, how rare it is, and whether free infrastructure can carry it. Items 1, 2, 3, 5, 6, 7 and 8 are built. The live attack globe, asked for by the owner, came between them.

| # | Upgrade | Why it matters | What it needs |
|---|---|---|---|
| 1 | **Repo Check** and malware first in Dependency Risk | Worms start when a folder is opened (R34–R35), before any scanner of the build runs | Built and live since 2026-12-25 |
| 2 | **AI that does not run out** | The free limit is about 50 answers a day for all visitors together. After that, Copilot has no answer and verdicts come from rules only | Built on `feat/free-ai-providers`: three free providers that take over from each other. Owner: a free Cloudflare account and its key in Render (Groq as well for speed). Free only, no credit |
| 3 | **Repo Check in the pull request**: a GitHub Action with the same rules | Stops the trap before it is merged; no one has to remember to open a page | Built on `feat/repo-check-action`: [repo-check](../repo-check/README.md). Others can use it once it is merged |
| 4 | **Saved investigations and watches**: accounts, history on the server, an alert when a watched domain, repository or package turns bad | The largest gap to commercial products: Sentinel answers once and forgets | Owner decision: database, sign-in, privacy rules |
| 5 | **Export**: PDF for people, STIX 2.1 for tools (D4) | Results can go into a ticket, OpenCTI or MISP | Built on `feat/export-reports`, on every page that gives a verdict or a list of addresses |
| 6 | **Incident clock**: what to report to whom and by when, filled from an investigation | The EU Cyber Resilience Act asks manufacturers for a first warning within 24 hours of learning of an exploited flaw, since 11 September 2026 ([Regulation 2024/2847](https://eur-lex.europa.eu/eli/reg/2024/2847/oj), Article 14) | Built on `feat/incident-clock`: eight rules of the EU, UK, India and US. The laws must be checked again when they change |
| 7 | Findings with evidence for email and forensics | Same proof on every page | Built on `feat/file-email-findings`: what a PDF or Word file can do, attachments of emails, links that show another address |
| 8 | **Phone app** with "share to Sentinel" | Scams arrive on phones. Sharing a message is easier than copying it into a website | Built on `feat/phone-app`: installs from the website, no app store. iPhones cannot share into web apps, so they paste |

Not claimed: Sentinel is not ready to replace a commercial product. It runs on free servers, keeps no history, has no accounts and no outside security review.
