# Sentinel AI — Implementation Report

What each branch changed, how it was checked, and what was not checked. Newest first.

## `fix/globe-without-webgl`

Live threats shows its turning globe in a browser without 3D graphics too. Chrome turns 3D off until its next start after the graphics driver has failed a few times. Until now such a browser got a flat map, which looked like an old version of the site.

### 1. Changes
- **A second globe that needs no graphics chip** (`hall/plain.js`, `paint.js`, `ring.js`): the same Earth with the real day and night, the same steel ring and the same live attacks, drawn on a 2D canvas. It takes the same calls as the 3D one, so dragging, zoom, names, filters and still mode work alike. No new package, 9 KB, loaded only when needed.
- **It takes over by itself**, at the start or when the 3D globe loses its graphics while running. The page says why and how to get the full one back. The flat map stays as the last resort.
- **Flat map:** country names no longer run over the list of attacks.
- **Zoomed in**, the text beside the globe stays readable over white clouds, in both versions.

### 2. Verification

| Check | Result |
|---|---|
| Frontend tests, together with `fix/motion-without-webgl` | 417 passed; build works; lint has the 2 known older errors |
| Chrome without graphics, 1536 x 695 at 1.25 | Globe on screen in 1.5 to 4.1 s, 48 to 60 pictures a second, fewer when the computer is busy; at 1920 x 1080 between 22 and 46; about 255 MB of memory at 1920 x 1080 |
| Nine sizes, 320 to 1920 px | Nothing wider than the screen, no script errors |
| Processor slowed down by a test setting | At half speed about 9 pictures a second, at a quarter about 10 (3 before the rays were drawn as whole lines). It works, but is not smooth |
| Dragging, zoom, filter, stop and turn, reduced motion | Work |
| 3D globe loses its graphics while running | The plain one stands there after 3.6 s |
| Points of the plain globe against the three.js camera | Same place (`paint.test.js`) |

### 3. Not checked
- A real phone, Safari and Firefox.
- While loading, the page is busy in short steps of up to 0.2 s.

## `feat/phone-app`

Sentinel as a phone app, the legal files, encrypted location lookups, and a clean-up. Split into six branches: `feat/https-location`, `fix/breach-address-in-body`, `fix/words-around-qr`, `chore/package-cleanup`, `feat/licence-and-privacy` and `feat/phone-app`. The checks below ran on all of them together.

### 1. Changes
- **Phone app.** The website installs like an app, without an app store. On Android it appears in the share menu for text, links, pictures, PDF, Word and Android app files. On an iPhone people copy and tap *Paste*. `frontend/pwa/` holds the worker and the build step, `/app` the instructions. No new package.
- **Safe sharing.** A share is checked by itself only in the installed app. In a browser tab it only fills the box, because any website could send that form. An Android app file is answered on the phone and never uploaded. What was shared is deleted once the page has read it.
- **Without a connection** the app opens, says that it cannot check now, and starts the check again by itself when the server answers (three times at most).
- **Legal.** `LICENSE` (MIT), `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CONTRIBUTING.md`, `THIRD_PARTY_NOTICES.md`, forms for issues and pull requests, the page `/privacy`, and Google's required notice beside every Safe Browsing warning. The licences of the packages in the website are served as `/licenses.md`.
- **Location over HTTPS.** `core/geo.py` asks ipwho.is, then ipapi.is, and the Tor Project's exit list. ip-api.com (plain HTTP) is gone. Commercial VPNs are no longer recognised, only Tor.
- **Breach check** sends the email address in the body of the request, so it no longer appears in access logs. The old address still works.
- **Words around a QR code** in a picture are read too, not only the code.
- **Clean-up.** Tailwind was installed but unused: removed with 58 packages under it. OpenCV 5.1. PyMuPDF 1.28.2 instead of the proposed 2.3 (R50).

### 2. Verification

| Check | Result |
|---|---|
| Backend tests with the new OpenCV and PyMuPDF | 728 passed, 1 skipped (Tesseract not installed) |
| Frontend tests; build | 410 passed; build works; lint has the 2 known older errors |
| Chrome, normal profile | Installable without errors, install button offered |
| Chrome at phone size, against a local server with a local AI model | Shared text, picture and APK answered; nothing sent for the APK; opened without a connection; check started again by itself after 5.5 s |
| Nine widths, 320 to 1920 px: `/easy`, `/app`, `/privacy`, `/settings`, `/about` | Nothing wider than the screen, no script errors |
| Built styles with and without Tailwind | Byte for byte the same |
| OpenCV 4.13 and 5.1 on 120 made-up QR pictures | 112 read by each; 3.8 s and 2.8 s |
| Location of 5 public addresses, live | All right, 1.9 s together; the second source was tried too |

Kept on the phone for opening without a connection: 52 files, 855 KB.

### 3. Not checked
- A real Android phone or iPhone, Safari and Firefox. The share menu itself exists only on a phone; here the same request was sent by hand.
- The legal texts were not read by a lawyer. The name "Sentinel AI" was not checked for trademarks.

## `feat/free-ai-providers`

Roadmap number 2, free only: AI answers that do not run out, come faster and are right more often.

### 1. Changes
- **Three free providers** that take over from each other: Groq, Cloudflare Workers AI, OpenRouter. One key is enough. A used-up provider is skipped until its limit ends, so nobody waits for it. `/health` shows which are ready.
- **The same message is answered from memory** for an hour: no wait, no quota. Memory only, found by a hash.
- **Second opinion.** When the AI says SAFE but the rules found a scam sign, a different model is asked and its verdict counts. The page says so.
- **Fewer false alarms.** The AI was told "Impersonated brands detected" whenever a bank was named, and had no description of an ordinary message. It now gets clear verdict rules, neutral facts and the deciding question last. `core/notices.py` recognises bank alerts and one-time codes that ask for nothing.
- `eval/ai_accuracy.py`: 16 made-up messages against a running site, for accuracy and speed.

### 2. Verification

| Check | Result |
|---|---|
| Backend tests | 712 passed, 1 skipped (Tesseract not installed) |
| Frontend tests; build | 392 passed; build works; lint has the 2 known older errors |
| Live site before the change, 16 made-up messages, 2026-12-25 | 14 right; an OTP and a bank alert were called suspicious; middle 6.8 s, slowest 17.1 s |
| Chrome with a local model in place of Cloudflare and a Groq that is used up | Groq asked once, then skipped; second provider answered; repeated message in 0.1 s; no script errors at 1440 and 390 px |

Same small local model (`qwen3:4b-instruct`), old and new version, held-out messages (`eval/evaluate_scam_india.py`):

| Messages | Flagged before | Flagged now |
|---|---|---|
| Real bank alerts, false alarms | 77 of 80 | 29 of 80 |
| Reported messages labelled genuine, false alarms | 80 of 85 | 58 of 85 |
| Reported messages labelled scam, caught | 85 of 85 | 84 of 85 |

### 3. Not verified / limitations
- **Groq and Cloudflare were never asked.** There are no keys on the development computer; their requests and errors follow their documentation and are mocked in tests.
- The table shows the direction, not the accuracy of the live models, which are much larger. The small model still flags many adverts and alerts with a number to call.
- Speed with the new providers is unknown until `eval.ai_accuracy` runs on the live site with keys.
- Limits and saved answers are forgotten when the server restarts or sleeps.

## `feat/incident-clock`

Roadmap number 6: who has to be told about an incident, by when and with what.

### 1. Changes
- **New page Incident Clock** (`/incident`, under Records). Four questions lead to the laws that fit, each with its deadlines counted down, the test that decides whether it applies, how to report and a link to the law. Eight rules: CERT-In, Cyber Resilience Act (two), NIS2, DORA, GDPR, UK GDPR, SEC Form 8-K.
- Later reports start from the moment the earlier one was sent, a fix was available, or the company decided something. DORA replaces NIS2 for financial firms.
- **A first draft of each report** with what is known. Everything else stays a visible gap. Nothing is made up and no AI is used.
- Every result page has "Start an incident clock". It takes the findings and addresses along, not the checked text.
- A calendar file with alarms, a PDF, and an alert in the bell within a day of a deadline.
- The incident stays in the browser. The page sends nothing to a server.
- Files: `utils/incidentRules.js` (the laws and the day they were checked), `utils/incidentClock.js` (times, draft, calendar), `pages/IncidentClock/`.

### 2. Verification

| Check | Result |
|---|---|
| Frontend tests, two halves; build | 390 passed, 21 of them new; build works; lint has the 2 known older errors |
| Backend tests (no backend file changed) | 661 passed, 1 skipped |
| Chrome, whole way: check a command, start the clock, answer, classify, mark as sent, draft, calendar file, PDF, bell, reload | expected result each time, no script errors, no request sent from the page |
| Nine widths from 320 to 1920 px; less motion | nothing too wide; no movement when motion is reduced |

### 3. Not verified / limitations
- Not legal advice, and no lawyer has read it. National laws under NIS2 can ask for more. The UK legal text itself could not be opened, only the ICO's guidance.
- Times are plain hours from the minute the incident was noticed, which is never later than the law's own count. Longer limits for weekends are named, not calculated.
- US business days leave out weekends and federal holidays. Extra closing days announced by the government are not known to the page.
- The laws were read on 2026-12-25. The page warns by itself when that is more than 120 days ago. Then read them again and update `CHECKED`.
- The calendar file was checked by its content, not imported into Outlook, Google or Apple Calendar.

## `fix/ai-file-promises`

Two faults seen on the live site after `feat/file-email-findings`.

### 1. Changes
- **The AI promised safety it cannot check** ("The file can be safely opened", "No scanning required"). It reads words only. Its instructions now forbid this, and `backend/core/aiwords.py` takes such sentences out of every answer. The page says how many were left out.
- A PDF or Word file with a calm result always gets the advice to open it only if it was expected, and the line "This is not a virus scan".
- **An ordinary UPI payment code was called suspicious.** A picture that holds only payment codes is no longer sent to the AI, because there is no message to judge. The built-in rules decide, and the page says so.
- New finding: the note of a payment promises a refund, prize or money to receive, although scanning can only send money. Only the note counts, not the shop's name.

### 2. Verification

| Check | Result |
|---|---|
| Backend tests, two halves | 661 passed, 1 skipped (Tesseract is not installed here) |
| Frontend tests, two halves; build | 369 passed; build works; lint has the 2 known older errors |
| Filter on five real AI answers from the live site (made-up input) | the promises in all three file answers removed; the scam warning and the answer to a personal message unchanged |
| Chrome, local backend, one of these real answers replayed; plain PDF, shop code, code with a refund note | expected result each time, no script errors, nothing too wide at 320 to 1440 px |

### 3. Not verified / limitations
- The new instructions have not been tried with the real AI model; there is no key on the test computer.
- The filter knows English phrases. An unusual wording can slip through. It can also remove a harmless sentence, which is why the page gives the number.
- The words around a payment code in a picture are not read, only the code. Who owns the account is not known.

## `feat/file-email-findings`

### 1. Changes
- **What a file can do** (`backend/core/fileparts.py`). Nothing in the file is run and no address in it is opened by this step.
  - PDF: starts a program, runs a script, sends a form, contacts another computer, has files attached, is locked, or has a link that shows one address and opens another.
  - Word: macros, a template or other content loaded from the internet, fields that start a program, packed programs, misleading links.
  - Any file: a name that hides its real ending or does not match the content. A payment QR code is explained, not raised as an alarm.
- **Emails**: attachment names (programs, disk images, macro files, web pages, archives) and misleading links.
- **Verdict**: a finding with high severity and high confidence makes a file DANGEROUS, a medium pair SUSPICIOUS. "Nothing found" never makes it SAFE. The AI model gets only the titles of these findings, never text from the file.
- **Pages and exports**: the findings, their places, a row "Inside of the file", attached files and limits. Advice about the file comes before the AI's advice, because the AI reads only the words. The picker accepts `.docm`, `.dotx` and `.dotm`.
- **Repaired on the way**: the end of a paragraph was glued to the next link in HTML emails, which produced an address that does not exist; macro files could not be read; a picture with several QR codes gave only the first; codes in capital letters were not seen as links.

### 2. Verification

| Check | Result |
|---|---|
| Backend tests, two halves | 630 passed, 1 skipped (Tesseract is not installed here) |
| Frontend tests, two halves; build | 366 passed; build works; lint has the 2 known older errors |
| False alarms on 48 honest documents that came with installed software (5 PDF, 43 Word) | none. The first run raised 2 PDFs, because an address was cut at the end of a line; repaired |
| Time | under 0.1 s for a Word file, up to 1.8 s for a 169-page PDF |
| Six made-up files in Chrome with a local backend without keys (dangerous PDF, macro file, email, locked PDF, plain PDF, payment code) | expected result each time, no script errors, nothing too wide at 320, 390, 768, 1024 and 1440 px |
| STIX files of these six | 6 of 6 valid for the official checker, read by MISP's converter |

### 3. Not verified / limitations
- **No real malicious files were used**, only harmless ones made for the tests. How many real ones are caught is not measured.
- The honest set is small and has few PDFs, and none of its files is a real letter or invoice.
- Not a virus scan: the code of a macro or script is not judged. Attachments of an email are judged by name only.
- Not read: `.doc`, `.xls`, `.ppt`, QR codes printed inside a PDF, links on PDF pages after the 50th.
- Not tried with the real AI model; only the tests cover how its verdict is combined with these findings.

## `feat/export-reports`

### 1. Changes
- **One report form** (`utils/caseReport.js`) for eight pages and nine kinds of result: message, email, file, domain, command, repository, workflows, dependencies, look-alike names; certificates use the same form.
- **PDF**: the browser's print window with a page made for paper. Addresses are written with `[.]` and are not links. A text over 6,000 characters is shortened, and the report says so.
- **STIX 2.1** (`utils/stix.js`): a report with everything found. An address is an indicator only when VirusTotal (strong result) or Safe Browsing lists it. Marked TLP:AMBER. Without the checked text and without the person who received an email. Techniques suggested by the AI model say so and carry the lowest confidence.
- "Not listed" is written only about a source that really answered; otherwise it says that the reputation was not checked.
- The older panel's functions stay: copy summary, JSON, copy raw data. No new package.

### 2. Verification

| Check | Result |
|---|---|
| Frontend tests, two halves | 362 passed |
| Nine kinds of result in Chrome, answers from a local backend without keys (made-up input; the warning in the domain case was added by the test) | PDF and STIX file made, no script errors, page title and page restored after printing |
| Official `stix2-validator` 3.3.2 | 9 of 9 valid; notes that some links between objects are allowed but not among the suggested ones |
| IDs of addresses, files and packages | equal to those of the reference library `stix2` 3.0.2 |
| MISP's converter `misp-stix` 2026.12.10 | 9 of 9 read without errors; only the listed address is marked for detection |
| Panel at 320, 390, 768 and 1920 px | nothing cut off |
| Seven exports on the two published sites after the merge (real AI, VirusTotal, Safe Browsing; certificates too) | no script errors, 7 of 7 STIX files valid. The PDFs showed two faults, repaired on `fix/report-columns`: short labels broken in narrow columns, and "0 valid certificates found" when the certificate search had not answered |
| Hindi text, and a text without spaces | readable, nothing cut off |
| Normal Ctrl+P | still prints the page itself; its text is pale grey, so use *Save as PDF* |

### 3. Not verified / limitations
- Import into a running OpenCTI or MISP server. Only the validator and MISP's converter were run.
- Print windows of Safari, Firefox and phones.
- Text read from a picture can contain wrong letters, so an address in it can be wrong too. The report says so.

## `feat/repo-check-action`

**Repo Check for pull requests**: a GitHub Action (`repo-check/`) with the rules of the Repo Check page (R39, R40). It fails when a change adds something that would start an attack, a hijacked package version, hidden text for AI agents, or a settings file it cannot read.

- Files are read through GitHub's API at one commit. Nothing is checked out, installed or run, and it needs no secret. Only what is new compared with the target branch counts.
- What a pull request contains is treated as hostile in the log and the report.
- Rules, for page and action: capital letters (`.VSCode`), detours (`x/../.claude`) and `cd folder && node script` no longer hide a script. The action also follows links; the page names links that it does not follow.
- The page shows the workflow file, fixed to the newest commit. The browser asks GitHub for that commit only on a click.

| Check (2026-12-25) | Result |
|---|---|
| 33 tests with a made-up GitHub, and nine protections removed one at a time | Each removal made a test fail. A tenth (log lines) did not at first; a test was added |
| 8 real pull requests of next.js, VS Code, Vite and uv, and this repository | None flagged, 5 to 10 s, 5 to 11 requests each. Requests went through the `gh` program |
| Install and start steps in a folder with planted `json.py`, `httpx.py`, `pip` and others | None of them ran |
| Settings files that cannot be read, in 521 honest repositories | 4 of 8,107 files. A change to such a file fails the check |
| The five measured sets, before and after the rule change | Same results: [eval/repocheck.md](eval/repocheck.md) |
| Page section at nine widths, with copying | Pass, in headless Chrome |
| Not checked | A run on GitHub's own computers (the new CI job does that first), macOS and Windows runners, a real infected pull request |

## Live threats globe (on `feat/repo-check`)

The Live threats page opens with a 3D globe. Each ray is one real attack on a decoy server, drawn 45 seconds after it happened.

- **Source**: [OffSeq Mirage](https://mirage.offseq.com), a public honeypot network, no key, CC BY 4.0, credited on the page. `engines/live_attacks.py` keeps one copy for all visitors, asks at most every 10 seconds and only while somebody watches. `GET /attacks/live`, `GET /attacks/day`.
- **Kept out**: captured text, tried passwords and paths. Addresses arrive masked.
- **Honest limits, said on the page**: decoys, not victims; country centres, not exact places; an address does not say who is behind it; one network's view.
- **No data, no rays**: a failed or stopped stream says so. Without 3D the same attacks are on the flat map. With reduced motion the rays stand still.
- **Kept**: the malware links from URLhaus, with map, timeline, filters and table, below the globe.
- **Also fixed**: each visit to the home page left about 22 MB behind (already so on the published site). three.js keeps a shared texture that held every old scene; `release` in `world/load.js` lets go of it.

| Check (2026-12-25) | Result |
|---|---|
| 419 attacks on our page against the source's raw records | All found; route, type, severity, service, address and place equal. The time shown is the start of the visit |
| Day totals against the source | Equal |
| 1920 x 1080 for 30 s, one computer, Chrome | 58 frames a second, 95% of frames under 17 ms |
| Memory after five visits | 29 MB, steady (home before: 142 MB) |
| Widths 320 to 1920, touch, keys, filters, outage, stream stopping midway, no WebGL, reduced motion | Pass, in headless Chrome |
| Not checked | A real phone, Safari, Firefox, the source under many visitors |

## `feat/repo-check`

**Repo Check** (page `/repo`, `POST /repo/check`) shows what a repository, a pull request or a downloaded folder would start on a computer when it is opened, installed or given to a coding agent, before anyone opens it (R34–R37).

- The browser reads settings, lock files and the list of paths at one fixed commit. Scripts are never downloaded or run. The server gets those files and stores nothing.
- It lists every command that starts by itself, with file and line, and separately what looks like an attack. For a dangerous result it gives the recovery steps in the safe order, with sources.
- Locked package versions are compared with the malware records of OSV.dev.
- Accuracy, with the first passes and their false alarms: [eval/repocheck.md](eval/repocheck.md).

**Dependency Risk** ranked hijacked package versions as "track", because malware records have no CVE and no score. They now come first, with "remove it" and not an upgrade. It also reads the lock files of yarn, pnpm, poetry, uv and Cargo.

Checked: all backend and frontend tests; in Chrome with a local server: a clean repository, a pull request, three very large repositories, one really infected public repository (flagged; only six settings and lock files were fetched), a local folder with a hijacked version, and the start and result pages at nine widths. Not checked: Safari, Firefox, real phones.

Limits: code that does harm only when it is run on purpose is not covered. GitHub allows 60 requests an hour without an account, and each check uses two.

## `fix/copilot-invented-numbers`

The live run after `fix/copilot-facts` (2026-12-24) gave 6 of 8 answers without a known mistake. One answer did not mention `.bank.in`. The other invented "3 to 5 business days" for an ATM refund, against its instructions.

- `remove_unchecked` in `backend/core/scamfacts.py` now removes sentences with a time limit, amount, percentage or phone number found neither in the facts nor in the conversation, and says that a figure was left out. Replayed on 23 real answers, it removed the two invented sentences and nothing else.
- New facts: RBI's time limits for failed ATM and UPI payments, and the emergency number 112.
- It does not check other statements, and it also removes correct figures that are not in the list. The AI verdicts on messages, emails and files do not pass through it.

## `fix/copilot-facts`

Asked how to recognise a bank SMS, the live Copilot named a "6-digit code", sent people to `bankname.com`, and invented a "24 to 48 hours" refund limit (2026-12-24). `backend/core/scamfacts.py` now gives the model facts read in TRAI, RBI, CBI, PIB, Department of Telecommunications and bank pages, each with its source and one date of checking. For anything not in the list it must say it is not sure.

RBI's refund rules change for transactions from 1 January 2027. Both versions are in the list, and the model gets today's date in India.

`python -m eval.copilot_facts <server>` asks 8 common questions and looks for known mistakes. Tried on 2026-12-24 by sending the facts to the live model as conversation (`--preview`): 6 of 8 were free of known mistakes at first, and the other 2 after a correction. The final setup, with the facts in the server's instructions, still needs a run after deployment. The patterns catch known mistakes only, and an AI answer can still be wrong.

The built-in answer about bank messages, shown when the AI is unavailable, uses the same facts.

## `fix/every-feature-works` (contains PRs #30 and #33)

Every feature was run on the live site on 2026-12-24 with made-up input. What did not work, and the fix:

| Feature | On the live site | Fix |
|---|---|---|
| AI verdict | No answer for an email, a PDF and a Word file; 48–77 s | Fixed free models, reasoning off, a second model after 9 s, 28 s limit |
| All requests | One picture being read held up every other visitor | File, QR and picture reading run in threads |
| Copilot | No AI endpoint, only built-in answers | `POST /chat` |
| VirusTotal | "Pending" even for wikipedia.org | The existing report is read first |
| QR scanner | "Clean" while VirusTotal was unfinished; "malicious" on one engine | Unfinished is "not checked"; same thresholds as the link check |
| Breach Monitor | Details missing for 157 of 217 breaches; 15 s | The two published breach lists, cached for a day |
| Certificate Watch | Error whenever crt.sh is down | DNS look-up of likely names, labelled as such |
| Look-alike Domains | 15.7 s | Asynchronous DNS |
| Links | Listed twice, kept closing punctuation, missed `sbi-kyc.top/login`, missed links in HTML-only email | One link finder (`core/urls.py`) |
| Vulnerability search | The first visitor after a restart waited for the exploit lists | Lists load at start-up |
| Domain check | An address that does not exist was "safe" | "Unknown" |

New rule: a payment link or number together with a legal threat.

Rules on the held-out sets, before and after: phishing email flagged 55.2% → 57.7% (437/757), genuine email flagged 1.4% → 1.5% (30/2,042), SMS unchanged, Indian hand-checked sample unchanged (79.4%), synthetic Indian scams 68.1% → 68.3% ([older sets](eval/scam-heldout-links.md), [Indian set](eval/scam-india-heldout-links.md)).

Checks: backend 493 passed / 1 skipped, frontend 299 passed, build, and every tool used in a browser against a local server. Real breach, DNS and RDAP services: 217 breaches with no details missing in 3.4 s, 99 look-alike names in 8.9 s, Certificate Watch in 15–22 s with crt.sh down.

**Live after the merge (2026-12-24):** every tool answered in a browser on the Vercel address, and all but the home box, Threat Scanner, email and PDF on the Render address; both use the same backend. Pictures were checked by a direct request. Scam message 12–18 s, email 21–25 s, PDF and picture 16–17 s, all with an AI verdict; Copilot 3–5 s; breach 0.7–6 s; link check 1–7 s; look-alikes 9 s; Certificate Watch 15.5 s with crt.sh still down. Five requests at once no longer block each other.

Found in that run and fixed in `fix/after-live-check`: the first AI model never answered (order swapped), Markdown marks in Copilot answers, a map mark over the text on Live threats, and "The other 1 sit".

The free AI account allows about 50 requests a day; after that the rules decide.

## `fix/threat-feed` (builds on `main`)

- **Cause**: `_geo_lookup` called the async `extract_ip` without `await`, so every item with a domain name held a coroutine that could not be turned into JSON. No test covered the endpoint with data; `tests/test_threat_feed.py` now does, with URLhaus, DNS and ip-api faked.
- **Pages**: the feed, map, home panel and Intelligence totals share one status (`feedStatus`) and show "unavailable" or "offline" when the request fails. They recover without a reload.
- **Checks**: backend 383 passed / 1 skipped, frontend 136 passed, browser check of the down, recovered and dropped-out states at desktop width and the down state at 375 px.
- **Not verified**: the real URLhaus and ip-api services; no key is configured here.

## `feat/attack-ids` (builds on `main`; PR #19)

### 1. Changes
- **ATT&CK IDs are checked** against MITRE's v20.1 release (`core/attack.py`). An ID the AI invented is left out, and the page says so. Real ones show the official name, tactic and a link.
- **Panels that never appeared now do.** The ATT&CK panels, and the Email and Forensics pages' AI explanation and extracted links, read fields the backend never sent. The AI's recommended actions were not shown on any page. The copied text summary had no confidence or analysis. All now use one helper, `utils/reportView.js`.
- **Removed made-up content**: the "Attack Chain" graphic showed the same five hardcoded stages for every scan, including safe ones. Its component is deleted.
- The results column no longer runs off the screen on the scanner, email and forensics pages, at desktop or phone width.
- **Secret Scanner freeze fixed**: a file with thousands of private-key headers could hang the browser tab. A 2 MB worst case now takes about 1 s. Findings are identical on the 137 dataset files that mention private keys.
- CI's dependency check skips one advisory, CVE-2026-137940 (Pillow `ImageMath` crash). The app and its dependencies do not use `ImageMath`, and no fixed release exists yet. Remove the exception when Pillow 13.1.0 is out.

### 2. Verification
| Check | Result |
|---|---|
| Backend tests | 380 passed, 1 skipped (16 new) |
| Frontend tests | 134 passed (6 new) |
| Browser, **with a canned AI answer** containing one invented ID | Invented ID left out and named; two real ones shown and linked; advice shown on the scanner and email pages; 375 px width |
| Browser, no AI | Email page: no AI heading, technique or advice shown |

### 3. Not verified / limitations
- No live AI model was used: no key is configured here. How often real models invent IDs is not measured.
- An ID can be real and still be the wrong technique. Only existence is checked.
- The Forensics page shares the fixed component but was not opened with a file.
- Only Enterprise ATT&CK is included, not Mobile or ICS.

## `feat/secret-scanner` (builds on `main`; PR #18)

### 1. Changes
- **Secret Scanner** page (`/secrets`): finds passwords, API keys, tokens and private keys in pasted text, files, a folder or a public GitHub repository, says how to revoke each one, and offers a copy of pasted text with the secrets removed.
- Runs entirely in the browser. There is no backend endpoint; public repositories are read from GitHub by the browser.
- `utils/secretRules.js`: 50 known token formats with the provider's revocation page. `utils/secretScan.js`: these plus private keys, JWTs (role and expiry decoded), passwords in addresses, authorization headers, SQL commands and `name = value` secrets. `utils/secretSources.js`: files and repositories.
- GitHub and npm tokens carry a checksum. A mismatch lowers the rating but never hides the finding.
- Results hold a masked preview only: at most a quarter of a key, nothing of a password.

### 2. Verification
| Check | Result |
|---|---|
| Held-out half of Samsung/CredData, scored once ([secretscan-heldout](eval/secretscan-heldout.md)) | 2,525 files, 168 repositories. Found 64.8% of 1,795 labelled credentials (detect-secrets 1.5.0: 30.4%), flagged 3.1% of lines labelled "not a credential" (5.0%), precision on labelled lines 83.0% (58.7%) |
| Medium and high findings only, same run | Found 42.9%, flagged 0.8%, precision 92.7% |
| No data leaves the browser | With fetch, XHR, beacon and WebSocket recorded, scanning pasted text and files made no request; no secret in the results, storage or address |
| Hostile input | Eight texts built to slow the patterns each finish in under 3 seconds |
| Frontend tests | 128 passed (47 new) |
| Browser | Example, files, image only, invalid name, this project's repository (274 files in about 4 s), 375 px width |

### 3. Not verified / limitations
- **About one in three labelled credentials is missed**, mostly simple passwords in source code, short keys and values with no telling name.
- CredData counts test and sample credentials as real, and its candidates came from other scanners. The figures compare tools; they are not the share of live leaks found.
- detect-secrets ran with its default settings. At medium and high only, it finds slightly more plain passwords than Sentinel (36.3% against 30.6%).
- Some provider formats are too rare in the data to measure; unit tests cover ten of them with made-up tokens.
- Git history, private repositories (choose the folder instead) and files over 2 MB are not scanned. At most 400 files are read from a repository.
- Sentinel never tests whether a secret still works.
- The masking cap and file limit changed after held-out scoring. Neither affects detection; the dev score was identical before and after.

## `feat/workflow-audit` (builds on PR #10; PR #11)

### 1. Changes
- **Workflow Audit** page (`/workflows`, `POST /workflow/audit`): checks GitHub Actions workflows from a public repository, uploaded files or pasted text. The browser reads public repositories directly from GitHub, so the server fetches nothing. Files are parsed, never run or stored.
- `core/wfaudit.py`: script injection, fork code checked out in privileged runs, checkout's fork guard switched off, unpinned actions and containers, token permissions, `secrets: inherit`, spoofable bot checks, insecure commands, self-hosted runners on pull requests, tokens uploaded in artifacts. Each finding gives file, line, reason and fix.
- Severity follows who can exploit the problem. Text an outsider writes is high on events that run with secrets (`issue_comment`, `pull_request_target`), medium on `pull_request`, and `inputs.*` is low because only people with write access set it. An `if:` guard or a job with no secrets and a read-only token lowers it one level each.
- Knows the 2026 platform changes: which `actions/checkout` releases refuse fork code (read from each release tag), and the `$/` same-repository syntax.
- New runtime dependency: `PyYAML`.

### 2. Verification
| Check | Result |
|---|---|
| Agreement with zizmor 1.33.1 on held-out repositories, scored once ([wfaudit-heldout](eval/wfaudit-heldout.md)) | 1,878 files, 169 repositories. Sentinel also had every zizmor finding for unpinned actions (5,193), token permissions (310), privileged triggers (271), `secrets: inherit` (74) and the fork-guard opt-out (10), and 5 of 6 bot checks |
| Script injection, same run | 96 of zizmor's 332 (28.9%). On dev, the rest that were inspected were values only maintainers can set (`matrix.*`, branch names); zizmor rates these high, Sentinel leaves them out |
| False positives found on dev and fixed before the held-out run | 244 `$/` references reported as unpinned; comparisons with a quoted string reported as injection |
| Hostile input | Four files built to slow the parser each finish in about 2 seconds or less |
| Backend tests | 364 passed, 1 skipped (62 new) |
| Frontend tests | 81 passed (14 new) |
| Browser | Example, live public repository, upload with one broken file, wrong file type, unknown repository, 375 px width |

### 3. Not verified / limitations
- zizmor is a reference, not ground truth: these are agreement rates, not accuracy.
- **The most serious rule has little real evidence.** Only 2 outsider-controlled injections turned up in 4,120 workflows from popular projects (1 per split), so its real-world detection rate is not measured; unit tests cover it.
- Values passed between steps through outputs or `GITHUB_ENV` are not traced, nor are scripts and composite actions the workflow calls.
- Repository settings (default token permissions, fork approval, event policies) are not visible in the files.
- No known-vulnerable-action lookup and no check that a pinned SHA belongs to the action's repository.
- GitHub allows 60 anonymous requests an hour per address; after that the page asks for pasted or uploaded files.

## `feat/command-check` (builds on PR #9; PR #10)

### 1. Changes
- **Command Check** page (`/cmdcheck`, `POST /cmd/check`): paste a command a web page, pop-up, call or message asked you to run (the ClickFix / fake-CAPTCHA attack) and see what it would do. Text only: the command is never run and nothing it names is fetched.
- `core/cmdcheck.py` peels off encoding layers (PowerShell `-EncodedCommand`, `FromBase64String`, base64 piped to a decoder, character codes; up to 6 nested layers) and cosmetic obfuscation (caret and backtick escapes, mixed case, split strings, invisible characters). Each behaviour becomes an evidence Finding: download-and-run, system tools fetching code (mshta, msiexec, regsvr32, rundll32, finger, DNS TXT, WebDAV), hidden windows, bare public IPs, payloads disguised as .txt or images, fake "I am not a robot" comments, temp-folder drops, Defender/Gatekeeper tampering, persistence, quarantine removal, fake password dialogs, history wiping.
- Admin commands (crontab, `Clear-History`, `csrutil`) count as serious only next to a download or hidden run.
- Optional "Where did it come from?" answer: when a page told the user to run it, any download-and-run is DANGEROUS, following the guidance that no legitimate page asks this. The page defaults to that answer.
- Addresses are shown defanged; an "If you already ran it" checklist appears for risky results.

### 2. Verification
| Check | Result |
|---|---|
| Dev ([cmdcheck-dev](eval/cmdcheck-dev.md)) | 11/11 ClickFix commands DANGEROUS; 0 of 16,032 everyday commands DANGEROUS (2 flagged); 0 of 32 official installers DANGEROUS (31 SUSPICIOUS, as intended) |
| Held-out, first and only independent score ([cmdcheck-heldout-first](eval/cmdcheck-heldout-first.md)) | 6/16 DANGEROUS, 11/16 flagged; 5 of the 16 turned out to be prose lines from write-ups, not commands |
| Held-out after fixes it informed, **not independent** ([cmdcheck-heldout-after-fixes](eval/cmdcheck-heldout-after-fixes.md)) | 8/11 DANGEROUS text-only, 11/11 flagged, 11/11 DANGEROUS when the user says a page told them to run it; 0 of 16,532 everyday commands DANGEROUS |
| Fresh test set | Not possible: the 19 unused ClickGrab nightly reports held no command family not already seen |
| Backend tests | 302 passed, 1 skipped (36 new; test commands use reserved `.invalid` / TEST-NET addresses only) |
| Frontend tests | 67 passed (4 new); new files lint clean |
| Browser | Example, encoded command (decoded layer shown defanged), harmless command (UNKNOWN wording, no checklist), Workspace card |

### 3. Not verified / limitations
- **Small malicious set**: 39 distinct real ClickFix commands (ClickGrab + Unit 42), because live ClickFix sites reuse a few kits. Confidence intervals are wide; the only independent score is the weak first held-out one.
- A plain `iwr <url> | iex` looks exactly like an official installer as text; without the "a page told me" answer it is rated SUSPICIOUS, not DANGEROUS.
- Text only: what a downloaded file does is not known. Commands assembled by JavaScript at copy time are judged as pasted.
- Windows Defender quarantined a raw ClickGrab report on download. The evaluation therefore reads reports in memory and caches only the extracted commands, base64-encoded, under the git-ignored `backend/eval/.cache/`. Defender settings were not changed.

## `feat/indian-scam-detection` (local, not pushed)

- **New rules** (`backend/core/scamscripts.py`): 19 scam scripts, plus checks for words broken up to dodge filters and for personal mobile numbers posing as customer care. Each finding quotes the words that triggered it, says why it could be wrong and what to do (1930 helpline where money or codes are involved).
- **Fair test** (`backend/eval/evaluate_scam_india.py`): similar messages form families that never cross from the practice half to the held-out half. Rules were frozen by checksum before the held-out half was scored once; afterwards only the quoted words changed, with identical scores.
- **Labels are noisy**: people also report genuine messages. 320 held-out messages, one per family, were labelled from the text before any verdict was seen: 141 scams, 135 genuine, 44 unclear. The reader was an AI assistant, not an independent expert.
- Links under `.bank.in` are no longer called look-alikes.

| Never-seen messages | Before | After |
|---|---|---|
| Hand-checked scams flagged | 48.2% (68/141) | **79.4%** (112/141; 95% CI 72.0–85.3%) |
| Hand-checked scams marked DANGEROUS | 13.5% | 51.8% |
| Hand-checked genuine reports flagged | 5.9% (8/135) | 5.9% (8/135) |
| Genuine bank alerts flagged | 0.8% (2/257) | 0% (0/257; up to 1.5%) |
| Synthetic scams / genuine look-alikes flagged | 24.0% / 0.8% | 68.1% / 2.3% |
| Older SMS set: scams / genuine flagged | 51.4% / 1 of 2412 | 55.9% / 2 of 2412 |
| Older email set: phishing / genuine flagged | 50.3% / 1.1% | 55.2% / 1.4% |

Details: [before](eval/scam-india-heldout-baseline.md), [after](eval/scam-india-heldout.md), [older sets](eval/scam-heldout-scripts.md).

**Limits:** about one in five hand-checked scams is still missed. The real messages are from 2017–2023, so "digital arrest", parcel-in-your-name and app-file scams have tests but no measured rate. Genuine Tamil-English look-alikes were flagged in 5 of 27 synthetic cases, and Hindi is weaker (57% of synthetic scams). For the older email set, a first held-out run showed 2.2% false alarms; the fix was made on the dev half only and the set was scored again. The AI verdict is not measured; when the AI answers, it decides the verdict and the rules are shown as findings.

## `feat/scam-eval` (builds on PR #8; local, not pushed)

### 1. Changes
- **Scam-message evaluation** (`backend/eval/evaluate_scam.py`): measures the rule-based verdict (used when no AI provider is configured or it fails) on real labelled SMS and email, with checksum-pinned downloads, a fixed hash split into dev and held-out halves, and Wilson 95% intervals. Message texts are never written to the repository.
- **The baseline was very weak**: before this branch the rules caught 1.7% of held-out SMS scams and 4.2% of phishing emails, and flagged 5.7% of legitimate email ([baseline](eval/scam-heldout-baseline.md)).
- **New rules in `core/textrules.py`**, each a separate explained finding: prize or cash lures; "your account or card is blocked"; requests to verify or update account details through a link or number; call-this-number about money or an account; premium-rate numbers and short codes; failed-delivery notices with a link or number; mailbox-full and held-messages lures; digits disguised as letters (BL0CKED); and an email sender name that names a brand the address does not belong to.
- **Fewer false alarms**: "names a brand but links somewhere else" is now a weak sign unless the message also demands an account action; "enter … password" no longer counts as a request for a secret (only OTP, CVV and PIN); list and unsubscribe footers are ignored for account-action wording.
- **Verdict combining**: two medium signs of *different kinds* (say, a spoofed sender plus an account threat) now give DANGEROUS; three weak signs are needed for SUSPICIOUS (was two).

### 2. Verification
| Check | Result |
|---|---|
| Held-out, scored once after tuning on dev only ([scam-heldout](eval/scam-heldout.md)) | SMS scams flagged 1.7% → **51.4%** (45.6–57.1%); phishing email flagged 4.2% → **50.3%** (46.8–53.9%); legitimate email flagged 5.7% → **1.1%** (0.8–1.7%); legitimate rated DANGEROUS 0.1% email, 1 of 2,412 SMS |
| Dev ([scam-dev](eval/scam-dev.md)) | SMS 60.0%, email 51.2% flagged; legitimate email 1.1% flagged |
| Backend tests | 266 passed, 1 skipped (13 new rule tests; 3 expectations changed from SUSPICIOUS to DANGEROUS for clear phish) |

### 3. Not verified / limitations
- SMS recall is 9 points lower on held-out than on dev, so part of the tuning fits the dev messages rather than scams in general.
- About half of real scams are still not flagged; the rules are a fallback, not a replacement for the AI path, which is **not measured** here (no API key).
- The data is old and English-only: SMS scams are mostly 2000s UK premium-rate lures plus some Indian examples; the email sets date from 2002 (SpamAssassin) to about 2020 (Nazario). Modern UPI, KYC and OTP scams are under-represented, so results on Indian messages today may differ.
- Marketing spam is reported separately and not counted as an error either way.

## `feat/ct-watch` (builds on PR #7; local, not pushed)

### 1. Changes
- **Certificate Watch** page (`/ctwatch`, `GET /ct/watch?target=paypal.com`): finds unexpired certificates whose names contain the brand (crt.sh), groups them by site, and separates the brand's own domains from those to investigate, using passive DNS and registry (RDAP) evidence. Look-alike names are shown defanged (`paypal-login[.]com`) and never linked.
- **Watchlist** kept in the browser, with "new since your last check". Incomplete searches are not saved.
- **Honest about the source**: every result shows its newest certificate date (crt.sh lagged about 2 months in testing). A search that does not return the official domain's own certificates is reported as incomplete, not as "no look-alikes", and is not cached.
- `/deps/analyze` and `/ct/watch` moved to the expensive rate-limit tier.

### 2. Verification
| Check | Result |
|---|---|
| Ownership triage ([docs/eval/ct_triage.md](eval/ct_triage.md)) | Phishing domains marked brand-owned: 1 of 536, 0.2% (95% CI 0.0–1.0%); the one is `microsoft.design`, registered through CSC. Brand-owned domains recognised: 91.6% (84.3–95.7%), allowlist off; 41.1% from DNS alone. |
| Backend tests | 253 passed, 1 skipped (17 new; crt.sh, DNS and RDAP mocked) |
| Frontend tests | 63 passed (3 new); new files lint clean; project-wide 80 problems (unchanged) |
| Live | paypal.com: 1,397 certificates, 124 sites, 121–122 likely PayPal's, 2–3 to review, about 25 s cold; icicibank.com: crt.sh returned `[]`, page shows "Search incomplete" |
| Browser | Search, review list, watchlist, "new since last check", incomplete-search warning |

### 3. Not verified / limitations
- crt.sh is slow, often down, and its index lags. No free source offers fresher keyword search; live log tailing was not built because of bandwidth cost (Research Register R19).
- Only exact brand substrings are searched; typo variants are left to Typosquat Watchdog.
- RDAP availability varies between runs, so a site can move between "investigate" and "likely brand-owned" (seen: 3 then 2 to review for PayPal).
- Certificate subject organisation (OV/EV) is not in crt.sh's JSON, so it is not used as ownership evidence.

## `feat/dependency-risk` (builds on PR #6; local, not pushed)

### 1. Changes
- **Dependency Risk page** (`/deps`, `POST /deps/analyze`): upload or paste a CycloneDX/SPDX SBOM, `requirements.txt`, `package-lock.json`, or a Trivy/Grype JSON report. Known vulnerabilities come from OSV.dev (or from the scanner report), ranked by CISA KEV, FIRST EPSS and CVSS with the CVE Pulse tiers.
- **"Fix first" plan** per package: the smallest upgrade that fixes the urgent issues and the one that fixes all. Example: log4j-core 2.14.1 → 2.17.1 fixes the 4 urgent issues (2 in CISA KEV); 2.25.4 fixes all 8.
- `core/cvss.py`: CVSS 3.0/3.1 base scores from vectors (OSV gives vectors only); v4 vectors are not scored.
- Fixed alongside: five command-palette tool entries pointed to routes that do not exist.

### 2. Verification
| Check | Result |
|---|---|
| Backend tests | 236 passed, 1 skipped (22 new: CVSS reference scores, six input formats, bad input, version order, fix-version selection, ranking, duplicate merging, route errors) |
| Frontend tests | 60 passed (3 new); new files lint clean; project-wide 80 problems (unchanged) |
| Agreement with pip-audit | Test file (jinja2 2.10, requests 2.19.0, urllib3 1.26.4): both find the same 22 CVEs, none missed either way. Sentinel's own `requirements.txt`: both find none |
| Live OSV | CycloneDX example (log4j, django, lodash): 57 vulnerabilities; Log4Shell and CVE-2021-45046 "Act now"; 9.4 s cold, 1.2 s with advisories cached |
| Browser | Example loaded, results, fix plan, expandable details with dated reasons |

### 3. Not verified / limitations
- Only Python and npm lockfiles are parsed directly; other ecosystems need an SBOM or scanner report.
- Version ordering is generic, not each ecosystem's exact rules; the page says to confirm fix versions.
- Trivy/Grype OS-package results are used as the scanner reports them and were tested with synthetic reports, not real scanner output.
- OSV data comes under per-source licences (Research Register R15); not reviewed for commercial use.

## `fix/analyze-fallback` (builds on PR #5; local, not pushed)

### 1. Changes
- **No key, no doomed requests.** Without `OPENROUTER_API_KEY`, every scan sent two requests that could only fail and reported UNKNOWN with "Internal error". Now no request is made, and the result says "AI analysis is not configured" (`ai_status: not_configured`; provider failures are `unavailable`).
- **Rule-based verdict** (`core/textrules.py`): findings with severity, confidence and reason for look-alike or bare-IP links, shorteners, a brand named but linked elsewhere, requests to share an OTP/PIN/password, urgency, and text aimed at an AI. Used for the verdict only when the AI gave none; always shown. Never SAFE.
- **UI:** Threat Scanner shows a "Rule-based result" notice, the rule findings, "Rule-based verdict" in place of a confidence ring, and a plain message instead of AI reasoning. "Is This Safe?" uses the findings as its reasons.
- **Fixed alongside:** the Engine Results grid showed "0/10 complete" for every scan (it read fields the backend never sends); confidence was read from a missing field (always 0% or hidden).

### 2. Verification
| Check | Result |
|---|---|
| Backend tests | 214 passed, 1 skipped (13 new: scam patterns, ordinary messages incl. "never share your OTP", no network call without a key, AI verdict wins when the AI answers, provider failure falls back) |
| Frontend tests | 57 passed (7 new for mode, confidence and engine status) |
| Lint | Changed files clean; project-wide eslint 80 problems (was 83) |
| Live API, no key | SBI "share the OTP" scam → DANGEROUS in 18 ms; genuine "never share your OTP" message → no warning signs, UNKNOWN; look-alike PayPal link via `/fullscan` → DANGEROUS |
| Browser, no key | Threat Scanner: notice, 3 findings, DANGEROUS, engine grid 4/10 complete with "Not configured" / "Unavailable"; Is This Safe?: plain reasons from findings, notice in details |

### 3. Not verified / limitations
- The rules are not yet measured on a labelled message set; the cases above are hand-written. They are a fallback, not a replacement for the AI.
- With a key configured, behaviour is unchanged except that findings and `analysis_mode` are added; not re-tested against the live AI here (no key locally).
- AIReasoning still sets state inside an effect (existing lint error).

## `feat/eval-and-cve-priority` (builds on PR #4; local, not pushed)

### 1. Changes

**Email authentication from evidence** (`core/emailauth.py`, commit 41946a2)
- The old checker looked up DKIM keys under three guessed selectors. Live DNS showed none of them exist for gmail.com, amazon.com, sbi.co.in, hdfcbank.com or paypal.com, so ordinary mail scored "DKIM failed" and SUSPICIOUS.
- Now: (1) the receiving server's topmost `Authentication-Results` header; (2) local verification of the message's own DKIM signatures with dkimpy (a tampered body is "fail"; DNS errors are "temperror", not failures); (3) the sender domain's SPF and DMARC records, shown as published policy. SPF is "not checked" without receiver evidence.
- Scoring is a list of signals with weights and confidence; Reply-To and display-name checks compare organisational domains (`paypal.com.evil.ru` is no longer PayPal). Results carry findings.
- UI never says "failed" for something that was not checked (PASS / FAIL / WEAK / ERROR / NOT CHECKED, with the source).

**Look-alike detector, measured** (`core/domain.py`, `eval/evaluate_lookalike.py`)
- Evaluation on public data (Tranco + Phishing.Database; see Research Register R10–R11). Development: Tranco top 100k + phishing sample seed 7. Held out (never used while changing rules): Tranco ranks 100,001–200,000 + phishing sample seed 1234.
- Rules added after reading dev misses: brand directly followed or preceded by a lure word (`appleid-support`), brand followed by digits, brands of 8+ letters anywhere in a label. Brands that are common words (`axis`, `uber`, `ola`) are excluded from the lure rule.
- 84 domains flagged in the dev set are held by brand-protection registrars per RDAP and are now treated as brand-owned (`core/data/brand_owned_domains.txt`, each with registrar and date; generated by `eval/build_brand_allowlist.py`). GoDaddy Corporate Domains and RegistrarSEC (Meta) were added to the brand-protection registrar list.

| Set | Detector | False positives (legitimate) | Brand-naming phishing flagged | All phishing flagged |
|---|---|---|---|---|
| Dev | before | 164 / 100,000 (0.16%) | 803 / 1,114 (72.1%) | 4.35% |
| Dev | after | 71 / 100,000 (0.07%) | 1,044 / 1,114 (93.7%) | 5.57% |
| **Held out** | before | 91 / 100,000 (0.09%; CI 0.07–0.11%) | 830 / 1,111 (74.7%; CI 72.1–77.2%) | 4.43% |
| **Held out** | after | 92 / 100,000 (0.09%; CI 0.08–0.11%) | 1,041 / 1,111 (93.7%; CI 92.1–95.0%) | 5.50% |

Reading: on unseen data, recall on brand-naming phishing rose by 19 points with no measurable change in false positives. The dev false-positive drop came from the RDAP allowlist, which was built from dev domains and does not carry over to new ones. "All phishing" stays low because most phishing domains name no brand; this detector is one signal, not a phishing classifier. Some "false positives" are real squats (`mlcrosoft.vip`, `intagram.com`), so the true rate is at most what is shown.

**Exploitation-aware CVE priority** (`core/vulnintel.py`, `routers/cve.py`, CVE Pulse)
- Tiers from CISA KEV, FIRST EPSS, CISA SSVC and CVSS (rule in Architecture §1). Every reason shows source and date; the KEV due date and required action are shown.
- CVSS 4.0 parsed (15 of 200 recent CVEs had only v4 and showed as 0 / NONE).
- Search covers all years by default and ranks the newest 2,000 NVD matches; KEV-only matches are merged in. NVD calls are cached 10 min; `NVD_API_KEY` is optional.
- New `POST /cve/prioritize`: paste scanner output, get the CVEs ranked. New `GET /cve/feeds` shows feed freshness. Both appear in the UI.
- CVE cards are keyboard-operable; "recent CVEs" shows an error instead of going blank.

**Does the ranking help? (`docs/eval/cve_priority.md`)** 145 CVEs CISA added to KEV between 2026-09-21 and 2026-12-18; each rule judged on data from the day before it was added. Workload is the share of all CVEs the rule flags (EPSS: all 429,432 scored CVEs; others: a random 1,000).

| Rule | KEV additions flagged a day early | Share of all CVEs flagged |
|---|---|---|
| Sentinel "Attend" or above, without KEV | 60.7% (CI 52.6–68.3%) | 12.8% (CI 10.9–15.0%) |
| CVSS ≥ 9.0 | 47.6% (CI 39.6–55.7%) | 10.6% (CI 8.3–13.3%) |
| CVSS ≥ 7.0 | 82.8% (CI 75.8–88.0%) | 52.6% (CI 48.5–56.6%) |
| EPSS ≥ 0.10 (95 CVEs scored the day before) | 15.8% (CI 9.8–24.4%) | 4.2% |

Reading: before KEV lists a CVE, Sentinel's rule catches more than CVSS ≥ 9 for slightly more work, but the confidence intervals overlap, so this is not a proven improvement. EPSS alone was a weak early warning in this window. The main gain is after a CVE enters KEV, when it moves to "Act now" with CISA's due date, whatever its CVSS. CVSS values may include scores added after the KEV date, which flatters the CVSS-based rows.

**Other fixes**: `/threat-feed/live` returns 503 "not configured" instead of 500 without a key; top bar showed "Command Center" on 9 pages.

### 2. Verification

| Check | Result |
|---|---|
| Backend tests (`pytest -q`) | 201 passed, 1 skipped (Tesseract not installed) |
| Frontend tests (`npx vitest run`) | 50 passed |
| Frontend build | OK |
| Lint | Changed files clean; project-wide eslint 83 problems (was 85; the rest predate this work); ruff F/E9 clean on changed files |
| DKIM | Real signatures created with an openssl key and verified; tampered body → fail |
| Live DNS policy | github.com DMARC quarantine, sbi.co.in reject, nonexistent domain → missing |
| Live CVE API | "log4j": CVE-2021-44228 first, "Act now" (KEV + ransomware, SSVC active, EPSS 99.9%) |
| Browser (local production build) | CVE Pulse: search, tier badges, feed line, expanded reasons, keyboard expand, paste-to-rank with 5 CVEs; top bar title |

### 3. Not verified / limitations
- No LLM key locally: `/analyze` and `/fullscan` return UNKNOWN with "Internal error". Not fixed on this branch.
- Email: tested with synthetic signed messages and live DNS, not with a corpus of real mail.
- Look-alike: one phishing source; labels contain some errors. `mynetflixaccount.com` is a known miss (7-letter brand mid-label).
- CVE tiers: thresholds are judgement calls. EPSS and KEV are fetched from third parties at run time; if both are unreachable, tiers fall back to CVSS and SSVC and the UI says so.
- `/cve/recent` uses NVD's v3 severity filter, so v4-only CVEs are missing from that list.

## `feat/evidence-findings` (PR #4)

### 1. Changes

#### Honest UI (commit 703dac0)
| Before | After |
|---|---|
| Top bar showed `Math.random()` "live" metrics | "Your Scans Today" from local scan history; "Feed URLs" and "Critical" from the real URLhaus feed, or "—" when the feed is unavailable |
| Claims of "20+ free APIs", "GPT-4o", "24/7 always online", "500 scans/day" | Counts and descriptions that match the code: 9 data sources, free open-weight models |
| Copilot's offline fallback looked like an AI answer | Prefixed "Offline — built-in guidance, not an AI answer" |
| Every feed widget polled on its own (~60 requests/min on /intelligence, the full rate limit) | One shared request at most every 15 s |

#### Evidence model (commit eb40d53 + follow-up)
- `backend/core/findings.py`: a `Finding` has a category, entity, severity and confidence (kept separate), a written reason for the confidence, the source and its link, `retrieved_at`, an explanation, a recommendation, limitations and false-positive notes. IDs are stable hashes.
- Confidence is a level (`low`/`medium`/`high`) with a reason, not a percentage. No labelled data exists yet to calibrate numbers against.
- `run_osint` adds `findings`, `sources` (per-source status: ok / pending / not_configured / unavailable), `retrieved_at` and `cached`. Existing fields (`risk_score`, `risk_flags`, `overall_verdict`) are unchanged.
- Findings come only from deterministic rules over source data. The LLM does not create findings.
- The OSINT Recon page shows a Findings panel. It is sorted by severity, only links to `https://` sources, and says that a result with missing sources is not proof of safety.

#### Bugs found while building it
1. **Domain age never worked.** rdap.org answers with a redirect to the registry; the client did not follow it, so every lookup failed. The date parser also rejected RFC 3339 timestamps. Both are fixed. Redirects are capped at 3 and must stay on HTTPS.
2. **OSINT page crash.** The registrar field was the vCard's version entry (an array). Once lookups worked, React crashed on it. The backend now extracts the `fn` property; the frontend formatter returns "Unknown" for anything that is not a string.
3. **Empty hosting card.** The frontend read `geolocation`; the backend sends `ip_geolocation`.
4. **Defensive registrations.** paypa1.com has been held by MarkMonitor since 2000 (very likely PayPal's own). A look-alike held by a brand-protection registrar for over a year now gets **low confidence** (severity stays high) and adds 10 to the score instead of 30. Both conditions are required, and tests cover each one alone.

### 2. Verification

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

### 3. Not verified / limitations
- **VirusTotal and Safe Browsing findings** were tested only with stubbed responses. No API keys were configured locally, so live scans showed these sources as "not configured".
- The brand-protection registrar list is short (5 names) and hand-picked. It will miss others.
- Confidence levels are rule-based judgements, not calibrated probabilities. A labelled evaluation set is still needed (roadmap P1).
- The evidence model covers `/osint` only. `/analyze`, email and breach results still use the old format.
- ip-api.com is still called over plain HTTP (free tier). Fixed later on `feat/https-location`.
- The deployed site runs `main`, which has none of PRs #1–#3 or this branch.
