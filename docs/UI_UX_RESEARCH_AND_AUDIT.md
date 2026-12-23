# Sentinel AI: UI/UX research and audit

Date: 22 December 2026. Code reviewed: `main` at `37d5340`. No application source was changed.
Companions: [design system](SENTINEL_DESIGN_SYSTEM.md), [implementation roadmap](UI_IMPLEMENTATION_ROADMAP.md).

## 1. Conclusions

1. **The analysis is better than its presentation.** The findings already carry severity, confidence, source, advice and limits. The screens bury them: on a phone, the scanner's verdict starts about 1,590 px down and its findings at 2,820 px.
2. **The interface sometimes says things that are not true.** A new user with no scans gets 85/100, "Great". This must be fixed before any styling.
3. **Decoration costs readability and speed.** The app is usable after 4.3 s even on localhost, and an idle page keeps the main thread 23–28% busy.
4. **The styling has no system.** 163 colours, 52 font sizes and about 1,800 inline styles mean every page solves layout again.
5. **The strongest unused idea is already in the data.** Each scanner finding returns the phrase that triggered it (`"entity": "share the OTP"`). Showing that phrase in the original message, joined to its reason, can become Sentinel's signature.

## 2. Method

| Work | How |
|---|---|
| Page sweep | All 23 routes at 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px, in Chrome, against a production build |
| Accessibility | axe-core (WCAG A/AA rules), keyboard walk-through, target sizes, contrast calculated from theme files |
| Result states | Real inputs through a local backend with **no API keys**: scanner, OSINT, email, commands, workflows, secrets, CVE list, dependencies, look-alikes, "Is this safe?" |
| Performance | Load, largest paint, layout shift, idle load, 4× CPU slowdown |
| Code | Theme files, shared components, routing, animation and claims text |
| References | Public documentation, product pages and vendor screenshots, all accessed 22 December 2026 |

### Not covered

- **AI-written results, VirusTotal and Safe Browsing results** need keys, so only their "not set up" states were seen.
- **Forensics, QR upload, breach lookup, the globe and a filled scan history** were reviewed in their empty state and in code, not with real results.
- **No user interviews or usage data.** Workflow findings are expert judgement, not observed behaviour.
- **No screen reader and no real phone** was used. Phone widths were emulated.
- **Loading figures are from localhost.** The hosted site adds network time.
- **Commercial consoles were not logged into.** See the limits in section 3.

## 3. Reference analysis

"Seen" means I looked at a screenshot or the live page. "Read" means documentation only.

### Security products

| Product | Basis | Observed | Lesson for Sentinel |
|---|---|---|---|
| [Microsoft Defender XDR](https://learn.microsoft.com/en-us/defender-xdr/investigate-incidents) | Seen (documentation marked legacy) | Severity is squares plus a word; the side panel explains the priority; tabs show counts | Never rely on colour alone; explain the score beside it |
| [Elastic Security](https://www.elastic.co/docs/solutions/security/detect-and-alert/view-detection-alert-details) | Seen | One header row for severity, status, risk; Overview, Table and JSON views; "Hide empty fields" | One fact row under each verdict; keep raw data one step away |
| [Elastic EUI severity](https://eui.elastic.co/docs/patterns/severity/) | Read | Six levels, including a separate Unknown, with separate text colours | "Unknown" is a state of its own, never green |
| [Splunk Enterprise Security](https://help.splunk.com/en/splunk-enterprise-security-8/user-guide/8.3/mission-control) | Read | Queue with side panel; outcomes include false positive and undetermined | Later: let users record what a result turned out to be |
| [Cortex XSIAM](https://cortex-docs.paloaltonetworks.com/cortex-xsiam/detect-investigate-and-respond-to-threats/investigation-and-response/investigate-issues/causality-view) | Read | Causality chain; says "Showing Partial Causality" when data is missing | State incompleteness in the main view |
| [CrowdStrike Falcon](https://www.crowdstrike.com/en-us/platform/next-gen-siem/incident-management/) | Seen (marketing images) | Nearly monochrome; colour mostly reserved for severity; dense tables | A quiet base makes one red item visible |
| [SentinelOne](https://www.sentinelone.com/blog/unify-the-analyst-experience-with-singularity-operations-center/) | Search summary only; page refused automated reading | Unified alert queue with a details drawer | Weak evidence; used only to confirm the side-panel pattern |
| [Wiz](https://wiz.io/blog/the-anatomy-of-a-toxic-combination-of-risk) | Read; no product screen seen | Severity comes from combined context, not single issues | Say how findings combine into the verdict |
| [VirusTotal](https://docs.virustotal.com/docs/results-reports) | Read | "X of Y" ratio; separates undetected, timeout and unable to process | "4 of 10 checks ran" belongs next to the verdict |
| [Cloudflare URL Scanner](https://developers.cloudflare.com/changelog/post/2026-03-26-url-scanner-improvements/) | Read | Summary first beside the screenshot; tabs by topic; exports | Put the submitted item and the summary side by side |
| [urlscan.io](https://urlscan.io) | Seen | A large input, then recent scans with age | The input can be the home page |

GreyNoise returned an access error and was not assessed.

### Product and design-system references

| Source | Observed | Lesson |
|---|---|---|
| [Linear refresh](https://linear.app/now/behind-the-latest-design-refresh) and [redesign](https://linear.app/now/how-we-redesigned-the-linear-ui) (read) | Dimmed sidebar, fewer icons and borders; themes generated from base, accent and contrast | Generate Sentinel's themes the same way so contrast cannot drift |
| [Vercel Geist colours](https://vercel.com/geist/colors) (seen) | Ten-step scales with a job for each step | Name colours by job, not by hue |
| [Stripe colour systems](https://stripe.com/blog/accessible-color-systems) (read) | Perceptual scale where distance predicts contrast | Make contrast a rule of the palette |
| [Datadog DRUIDS](https://druids.datadoghq.com/foundations/color) (seen) | Tokens say what they are for; themes switch by CSS variable | Same mechanism fits Sentinel |
| [Raycast](https://www.raycast.com) (seen) | Near-black with one restrained glow | One atmospheric element is enough |

### Research and standards

- Dashboards should start from the decision and put the answer first ([Vectra](https://www.vectra.ai/blog/how-to-design-better-security-dashboards)). This is vendor advice.
- Explanations should suit the reader's role ([SOC explainability study](https://arxiv.org/html/2503.02065v2)); see also [related work](https://arxiv.org/html/2310.13079v1).
- [WCAG 2.2](https://www.w3.org/TR/WCAG22/): not colour alone (1.4.1), 4.5:1 text (1.4.3), reflow at 320 px (1.4.10), 3:1 controls (1.4.11), pausable movement (2.2.2), visible focus (2.4.7), 24 px targets (2.5.8), announced status (4.1.3).
- [Core Web Vitals](https://web.dev/articles/vitals): largest paint within 2.5 s, interaction within 200 ms, layout shift under 0.1.
- [Animation guide](https://web.dev/articles/animations-guide): move only transform and opacity. [Motion accessibility](https://motion.dev/docs/react-accessibility): one setting makes the installed library respect reduced motion.

### Patterns shared across the category

1. Verdict, reason and coverage come before detail.
2. Severity uses a shape or word as well as colour.
3. Missing data is named.
4. Detail opens beside the list, so the reader keeps their place.
5. The base is quiet; saturated colour means something.

Where competitors leave room: they are built for trained analysts with telemetry. Few show a person the exact words in their own message that triggered a warning. Sentinel can.

## 4. Sentinel today

![Current home page in Cyber SOC and Black Nebula](ui-ux-assets/current-themes.jpg)

### What works and must stay

- Findings with severity, confidence, source, advice and limits.
- Honest engine states such as "Not configured" and "3 of 5 sources checked".
- "Is this safe?": verdict, reasons and actions fit one screen. It is the best flow in the product.
- Command Check: a direct instruction first, then what the command does.
- CVE ranking by real exploitation, and secrets checked inside the browser.
- A command palette, keyboard shortcuts and a globe that loads only when needed.

### A. Trust problems (fix first)

| Where | Problem | Evidence |
|---|---|---|
| Sentinel Score | New user gets 85/100, "Great — Strong security awareness" | Score starts at 100; `SentinelScore.jsx` `calculateScore` |
| Personal Dashboard | New user gets 80/100, "Last active 20809 day(s) ago" and "0 scans came back safe ✓" | Seen in browser |
| Home module cards | "Last scan: 2 minutes ago" and "500 scans/day" are fixed text | `ModuleCards.jsx:21,35` |
| Home status | "LLM Engine ONLINE" with no AI key: all four lights repeat one server check | `StatsRow.jsx:29` |
| Live feed | Shows "0 total threats detected" when the feed is unavailable | Intelligence page, feed down |
| Home and About | "India's First AI-Native CTI Platform", "India's CrowdStrike", "enterprise-grade" have no source | `HeroSection.jsx:480`, `About/index.jsx:75,94` |
| Look-alikes | Promises 200+ variations; `example.com` produced 99 | `TyposquatWatchdog.jsx:158` |
| QR scanner | Promises "Zero risk"; shows users `pip install pyzbar Pillow` | `Workspace/index.jsx:106`, `QRSafeScanner.jsx:287` |
| OSINT | "Domain appears legitimate" after only a spelling check | Result for `example.com` |
| Boot screen | Progress is a timer, not real loading | `LoadingSequence.jsx` |
| Settings | "Reduce Motion" and "Analyst Mode" are saved but nothing reads them | Used only in `Settings/index.jsx` |

### B. Workflow

![Current scanner result](ui-ux-assets/current-scanner-result.jpg)

- **The scanner answers late.** Ten engine tiles come before the verdict. The result page is 2,739 px tall on desktop and 5,262 px on a phone.
- **Score and verdict seem to disagree.** The sample is "DANGEROUS" with 45/100 and nothing explains the scale.
- **Missing checks look like threats.** Unavailable sources are shown in red.
- **Five places accept suspicious content**: Threat Scanner, Is This Safe, Forensics, Email and QR. The user has to know which engine they need.
- **Workspace is a second menu.** Ten tools sit one level down, apart from related pages.
- **Results are dead ends.** A suspicious domain in a message does not lead to a domain investigation.
- **Personal Dashboard and Sentinel Score** give two different scores for the same person.

### C. Visual design

- Emoji serve as icons, so they change with each operating system and ignore the theme.
- Nearly every page starts with a glowing pill, centred title and gradient button.
- A wide techno font is used 136 times, often in small capitals for information people must read.
- Three page layouts compete, leaving large empty areas beside narrow forms.
- Page titles appear twice, in the top bar and on the page.
- Black Nebula uses the same sky-blue family as the other themes, with 13 fixed stars. It reads as "darker Cyber SOC".

### D. Consistency

| Measure | Count |
|---|---:|
| Distinct colours (hex) | 163 |
| Distinct font sizes | 52 |
| Text styles below 12 px | 292 |
| Corner radii | about 20 |
| Inline style blocks | about 1,800 |
| Theme switcher components | 2 |

### E. Responsive

![Current results on a phone](ui-ux-assets/current-phone-results.jpg)

- **768 px: all 23 pages push the theme switcher, New Scan and notifications off-screen.** The fixed sidebar leaves too little room, and `overflow-x: hidden` hides the fault.
- **320 px: 20 of 23 pages** lose the notification button.
- **360 px:** cut-off controls on look-alikes and the dashboard. **1024 px:** on email, CVE and certificates.
- **390 px:** the OSINT "unavailable checks" label runs about 430 px past the screen.
- No cut-off controls were found on empty pages at 390, 430, 1280, 1440 or 1920 px.
- The assistant button covers content on phones.

### F. Accessibility

- **Contrast:** muted text is 2.62:1 and faint text 1.49:1 in Cyber SOC; the requirement is 4.5:1. No theme passes for both. axe reported contrast failures on every page, up to 41 elements (CVE).
- **Keyboard:** all 10 Workspace tool cards, 3 "coming soon" cards and 11 Learn cards are click-only.
- **Screen readers:** no page announces that a scan started or finished. Five pages lack a main heading. The current page is not marked, and the command palette is not a dialog.
- **Order:** keyboard focus goes through the page and assistant before the menu, with no skip link.
- **Pointer:** the system cursor is hidden everywhere, which overrides users' enlarged cursors.
- **Targets:** all 15 Settings controls are under 44 px at phone width; 10 of 33 on CVE are under the 24 px minimum.

### G. Motion

- 164 endless animations in code; up to ten background layers plus two cursor effects.
- With the system's reduced-motion setting on, 35 elements still move on the home page.
- Counters count up from zero, so they briefly show wrong numbers such as "91% free forever".
- Page changes blur and scale the whole screen and wait for the old page to leave.

### H. Performance (localhost, production build)

| Measure | Result | Target |
|---|---:|---:|
| Page usable | 4.3 s | under 1.5 s |
| Largest paint | 7.0 s | 2.5 s |
| Layout shift | 0.0008 | under 0.1 (met) |
| Main JavaScript | 614 KB | under 350 KB |
| Idle main thread | 23–28% busy | under 3% |
| Idle at 4× slower CPU | 95–98% busy, 11–19 fps | under 10% |

The boot screen has a fixed 2.4 s minimum and then a 0.6 s exit. The targets other than Core Web Vitals are ours, not an industry standard.

## 5. Visual references to open

| Look at | Notice |
|---|---|
| [Defender incident queue](https://learn.microsoft.com/en-us/defender-xdr/investigate-incidents) | Severity squares and the explained priority panel |
| [Elastic alert flyout](https://www.elastic.co/docs/solutions/security/detect-and-alert/view-detection-alert-details) | The single fact row under the title |
| [CrowdStrike incident view](https://www.crowdstrike.com/en-us/platform/next-gen-siem/incident-management/) | How little colour is used |
| [Geist colours](https://vercel.com/geist/colors) | One job per colour step |
| [Linear refresh](https://linear.app/now/behind-the-latest-design-refresh) | Navigation that recedes |

Vendor images are linked, not copied, because their licences do not clearly allow redistribution.

## 6. Tools and connectors

Used: web research, Chrome, a scripted browser and axe-core. Nothing else is required.

Optional: the connected **Figma** account could hold an editable component library; the free alternative is this repository's documents and prototype. **UXKIN** offers searchable real-app screens but needs a paid plan; the free alternative is the public documentation cited above.
