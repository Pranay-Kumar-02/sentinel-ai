# UI implementation roadmap

Prepared 22 December 2026. Phase 1 is built and checked on a branch, not yet merged; phases 2 to 6 have not started. Reasons are in the [audit](UI_UX_RESEARCH_AND_AUDIT.md); standards are in the [design system](SENTINEL_DESIGN_SYSTEM.md).

## 1. Ground rules

- Backend endpoints, detection, scoring of threats, saved data and routes do not change.
- One pull request per phase, or per page in phases 3 to 5. Each can be reverted alone.
- Commits, pushes, merges and deployment each wait for approval.
- Old and new pages share the same theme source, so the app stays usable throughout.
- Nothing is deleted until its replacement passes, and removals are listed for approval.

## 2. Phases

| Phase | Priority | Work | Done when |
|---|---|---|---|
| **1. Honest and reachable** | Must | Fix the trust problems in audit section 4A; fix the top bar at 320, 768 and 1024 px; restore the system cursor; make both dead settings work; honour reduced motion; remove the fixed boot delay | No invented value remains; every control is reachable at nine widths |
| **2. Foundation** | Must | Tokens, all nine themes, fonts, icons, spacing; Button, Field, Severity, Status, Panel, Table, Dialog, Drawer, Empty, Error, Loading; new shell and navigation | All theme pairs meet contrast; shell passes keyboard tests; every route opens |
| **3. Core result** | Must | Shared result panel and evidence line; Threat Scanner; Is This Safe?; Overview | Verdict visible without scrolling at 390 and 1440 px; same API data as before |
| **4. Investigation** | Should | OSINT, Email, Forensics, QR, Command Check, Intelligence Center | Each uses the result panel and links to the next step |
| **5. Remaining tools** | Should | CVE, Dependencies, Workflows, Secrets, look-alikes, certificates, breach; History, Dashboard, Score; Learn, Settings, About, Workspace | No page uses the old styles |
| **6. Clean-up and hardening** | Should | Remove replaced styles and layers after approval; bundle work; screen-reader and device tests; print and export | Targets in section 7 met |

Phase 1 is useful on its own even if the new look is rejected.

## 3. Page plan

| Page | Main change | Keep |
|---|---|---|
| Command Center `/` | Input first, then urgent CVEs, live threats and what can run; claims removed; globe moves below or to Intelligence | Feed, map, module access |
| Threat Scanner | Verdict first; message and reasons joined; engine tiles become a check list; score explained | All six input types, engines, ATT&CK, export |
| Is This Safe? | Keep the flow; adopt tokens; add a link to full detail | Read aloud, technical details |
| OSINT Recon | Subject and coverage first; missing sources neutral, wrapped and shown once | All five sources, cached state |
| Forensics Lab | File beside extracted text and findings; clear size and type limits | OCR, QR, PDF, DOCX |
| Email Analyzer | Answer first; group findings; SPF, DKIM and DMARC as one table; hops as a list | Sample, all checks, confidence reasons |
| QR scanner | Show the decoded address before anything opens; remove developer text and "Zero risk" | Decode and link checks |
| Command Check | Mark risky parts inside the command | Advice for people who already ran it |
| Intelligence Center | Feed table with source and age; map as a second view with a country list; true unavailable state | Filters, pause, clear |
| CVE Pulse | List first with filters above; reason for rank on each row | Search, KEV, EPSS, SSVC, pasted lists |
| Dependency Risk | Upgrade actions first, vulnerabilities grouped below | All formats, sources |
| Workflow Audit | Mark the risky line, with its fix beside it | Repository, paste and upload |
| Secret Scanner | Revoke steps first; values stay masked | In-browser checking |
| Look-alike domains | True variation count; group by whether mail or web is active | All checks |
| Certificate watch | Table with first-seen date and issuer | Current detection |
| Breach Monitor | Clear privacy note; timeline of breaches | Email and password checks |
| Scan History | Searchable table with detail drawer | Saved scans |
| Personal Dashboard, Sentinel Score | "Not enough activity yet" until there is data; one explained score shared by both | Both pages, all inputs |
| Learn | Real buttons; progress kept | All topics and quizzes |
| Settings | Every switch works; live theme previews | All preferences |
| Workspace | Plain directory of all tools | Every tool |
| About | Sourced facts and limits | Project information |

## 4. Shared changes

| Area | Change |
|---|---|
| `themes/*.js` | Keep the `colors` object so existing pages work; publish the same values as CSS variables |
| `Background/` | Replace the layer stack with one static background per theme |
| `Cursor/` | Stop hiding the system cursor; propose removing both effects |
| `LoadingSequence` | Show the app as soon as it is ready |
| `App.jsx` | Simple page change; root-level motion setting; load Workspace tools on demand; skip link; page title for `/score` |
| `Sidebar`, `TopBar` | Grouped menu, icon rail, phone bar; one theme switcher |
| `Common/` | Extend existing components instead of adding a second set |

## 5. Dependencies

No interface library is needed.

| Package | Decision | Why | Cost | Alternative |
|---|---|---|---|---|
| `@fontsource-variable/atkinson-hyperlegible-next` 5.3.1 (OFL-1.1) | Propose | Self-hosted legible font, no request to Google | Font files only; measure in phase 2 | Keep Inter, already used |
| `@fontsource-variable/jetbrains-mono` 5.3.1 (OFL-1.1) | Propose | Self-host the current mono font | Replaces a remote download | Keep the remote font |
| `@playwright/test` 1.66.1 (Apache-2.0), `@axe-core/playwright` 4.14.1 (MPL-2.0) | Propose, development only | Repeat this audit on every change | None for users | Keep a manual script |
| `lucide-react` | Use the installed copy | Consistent icons instead of emoji | Small, per icon | Hand-drawn SVG |
| `framer-motion` | Keep | Already installed; [lighter loading mode](https://motion.dev/docs/react-reduce-bundle-size) available | Expected to fall | CSS only |
| `gsap` | Propose removal in phase 6 | One component uses it | Expected to fall | Keep |

React's `ViewTransition` is not planned: its [documentation](https://react.dev/reference/react/ViewTransition) still pointed to pre-release builds when checked.

## 6. Risks

| Risk | Response |
|---|---|
| About 1,800 inline styles make changes uneven | Page-by-page migration; count old styles in each pull request |
| A redesign breaks a working tool | Record current behaviour first; keep API contract tests; compare the same input before and after |
| Verdict wording overstates certainty | Text is built only from returned findings; coverage always shown |
| Evidence marks the wrong words | Exact match only; otherwise no mark. Test Unicode, repeats, overlaps and hostile HTML |
| Users miss the old atmosphere | Cyber SOC and Black Nebula remain; compare screenshots before each merge |
| New menu confuses regular users | Addresses, page names and shortcuts stay; Workspace lists everything |
| Correcting scores surprises users | Explain the change on the page |
| Results needing paid keys are untested | Use recorded test data, label it as mocked, and ask before any live check |

## 7. Testing for every phase

- Existing frontend and backend tests, lint and production build.
- Nine widths: 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px.
- States: empty, working, partial, complete, unavailable, error, very long text.
- Every theme's contrast, calculated in a unit test.
- axe, keyboard only, 200% zoom, reduced motion, forced colours.
- NVDA with Chrome, and one real Android phone, before phase 3 is called done.
- Screenshots before and after for review.

| Target | Now | Goal |
|---|---:|---:|
| Usable (localhost) | 4.3 s | under 1.5 s |
| Largest paint (localhost) | 7.0 s | under 2.5 s |
| Idle main thread | 23–28% | under 3% |
| Main JavaScript | 614 KB | under 350 KB |
| Controls cut off at the nine widths | 23 of 23 pages at 768 px | 0 |
| axe contrast failures | every page | 0 |

Goals are targets, not promises. Each phase reports what it measured.

## 8. Decisions for the owner

1. Approve the evidence-desk direction and the two theme designs.
2. Cyber SOC's background becomes lighter and greener (`#020810` to `#0b1c22`). Say so if you want it to stay nearly black.
3. Choose whether the six other themes stay (planned) or are retired.
4. Approve the four packages marked "Propose" before phase 2.

Recommended start: phase 1 only, then a review.
