# Sentinel design system (proposal)

Status: proposed on 22 December 2026, not implemented. Evidence is in the [research and audit](UI_UX_RESEARCH_AND_AUDIT.md).
Working prototype: [direction-prototype.html](ui-ux-assets/direction-prototype.html). It uses values captured that day and is not connected to Sentinel.

## 1. Identity: the evidence desk

Sentinel puts the thing you submitted on the desk, marks the exact words that matter, and joins each mark to its reason.

![Result view in Cyber SOC and Black Nebula](ui-ux-assets/direction-result.jpg)

Five rules:

1. **Answer, reason, evidence, next step**, in that order.
2. **Colour is evidence.** Red, orange, amber and green appear only for a result. Each theme has one accent for actions.
3. **Say what was not checked** beside the verdict, in neutral grey.
4. **The evidence line is the one memorable element.** Everything around it stays quiet.
5. **Nothing moves unless something happened.**

Basis: Elastic's fact row, Defender's non-colour severity, VirusTotal's coverage ratio and Linear's receding navigation. The evidence line is Sentinel's own.

## 2. Colour tokens

Components use only these names, never raw colours. Values were calculated against all three surfaces of each theme; the ratio is the **lowest** of the three.

| Token | Use | Cyber SOC | Black Nebula | Phantom White |
|---|---|---|---|---|
| `surface-primary` | Page | `#0b1c22` | `#08060c` | `#f1f5f6` |
| `surface-secondary` | Inputs, evidence, selected row | `#12272f` | `#14101b` | `#ffffff` |
| `surface-elevated` | Menus, dialogs, current item | `#1a333c` | `#1e1828` | `#ffffff` |
| `border-subtle` | Dividers (decorative) | `#274550` | `#342c43` | `#d0dade` |
| `border-control` | Inputs, buttons (3:1) | `#66899a` 3.54 | `#7f7397` 3.95 | `#6d8088` 3.76 |
| `text-primary` | Main text | `#e9f3f5` 11.75 | `#f3f0f8` 15.31 | `#14252b` 14.39 |
| `text-secondary` | Explanations | `#b0c6cd` 7.46 | `#c2b9d1` 9.17 | `#435860` 6.82 |
| `text-metadata` | Time, source, IDs | `#93adb6` 5.62 | `#a298b4` 6.32 | `#53676e` 5.42 |
| `accent`, `focus` | Actions, links, focus | `#5ccde6` 7.16 | `#d2c8ff` 11.05 | `#0b5f75` 6.58 |
| `on-accent` | Text on accent | `#06222a` 8.92 | `#1a1230` 11.46 | `#ffffff` 7.22 |

| Status | Colour: dark / light | Always shown with |
|---|---|---|
| `critical` | White on `#c22a42` (5.67) / `#b3203a` (6.59) | Four bars or filled label, "Critical" or "Act now" |
| `dangerous` | `#ff8f73` / `#a83618` | Three bars, "High" or "Dangerous" |
| `suspicious` | `#f0c25a` / `#7a5400` | Two bars, "Medium" or "Suspicious" |
| `low` | `#a4c3e8` / `#2f5b8c` | One bar, "Low" |
| `safe` | `#74d3a3` / `#1a6b45` | Tick, "No warning signs found" |
| `pending` | `text-secondary` | Name of the running check |
| `unknown` | `text-secondary` | Empty bars, "Not enough evidence" |
| `unavailable` | `text-metadata` | "Not set up", "Could not finish" or "Rate limited" |

Every status colour measures at least 5.9:1 on every surface. **Unavailable is never red and unknown is never green.**

States: hover raises one surface; pressed raises two; selected uses the elevated surface plus weight; disabled keeps readable text and explains why; focus is a 2 px accent outline with a 2 px gap.

## 3. Themes

![Overview in both themes](ui-ux-assets/direction-overview.jpg)

**Cyber SOC (default).** An operations room at night: deep petrol instead of near-black, cyan only for actions. It keeps today's dark, cyan character. Grid, particles, radar and purple gradient go, because they compete with results.

**Black Nebula.** Violet-black space with one still, asymmetrical cloud of rose and teal dust and sparse stars in the upper right. Its action colour is pale starlight. It shares no blue with Cyber SOC.
- The sky is one static layer, at full strength on the overview and 35% on work screens.
- Stars must not sit behind text. Text over dust measured at least 4.9:1 against 98% of the pixels behind it; single star pixels fall lower, so implementation must mask stars there.

**Phantom White.** The existing light theme, corrected for contrast. It suits bright rooms and printing.

![Light theme](ui-ux-assets/direction-light.jpg)

**The other six themes stay available.** Each is regenerated from three inputs (base, accent, contrast) so it meets the same ratios. They get no special backgrounds. Removing any of them would be a separate decision.

Charts, the map, tables, dialogs and printed reports read the same tokens. No component may contain a theme-specific colour.

## 4. Typography

| Role | Font | Size / line | Weight |
|---|---|---|---|
| Display (verdict, page question) | Atkinson Hyperlegible Next | 28–40 / 1.12 | 600 |
| Page heading | same | 28 / 1.2 | 600 |
| Section heading | same | 18 / 1.35 | 600 |
| Card or finding heading | same | 16 / 1.5 | 600 |
| Body | same | 16 / 1.5 | 400 |
| Labels, metadata | same | 14 / 1.45 | 400 |
| Phone tab label (smallest allowed) | same | 12 / 1.3 | 400 |
| Technical data | JetBrains Mono | 14–15.5 / 1.6–1.95 | 400–500 |
| Numbers | Atkinson, tabular figures | as context | 600 |

**Why this font.** It was designed for legibility, with clearly different `I l 1` and `O 0`. That matters when a scam domain depends on one swapped character. It includes ₹ and tabular figures, both checked in the browser. JetBrains Mono is already used and stays for domains, hashes, headers and code only.

Rules: sentence case; no wide capitals; no gradient text; body lines up to 64 characters; mono is not used for ordinary labels. The techno font is removed from information and may remain in the logo if you prefer.

## 5. Spacing, shape and layout

- Spacing: 4, 8, 12, 16, 24, 32, 48, 72.
- Radius: 2 evidence, 4 labels, 6 controls, 10 main input and dialogs. No other values.
- Shadows only on things that float: menus, dialogs, drawers.
- Lists and tables use dividers. A box means "this can be selected" or "this is your evidence", not "this is a section".
- Text is left aligned. Content is at most 1,360 px wide.

| Width | Navigation | Content |
|---|---|---|
| 320–640 | Bottom bar, five items | One column; actions full width |
| 641–860 | 72 px icon rail | One column |
| 861–1100 | 72 px icon rail | Evidence beside reasons |
| 1101+ | 232 px sidebar | Evidence beside reasons |

Components respond to their own width with [container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_containment/Container_queries). Hiding overflow at page level is not allowed, because that is what concealed the current 768 px fault.

![Phone layouts](ui-ux-assets/direction-phone.jpg)

## 6. Navigation

| Group | Contains (every current page is kept) |
|---|---|
| Overview | Command Center |
| Check | Threat Scanner, Is This Safe?, Email Analyzer, Forensics Lab, QR, Command Check |
| Investigate | OSINT Recon, look-alike domains, certificate watch, Breach Monitor |
| Vulnerabilities | CVE Pulse, Dependency Risk, Workflow Audit, Secret Scanner |
| Live threats | Intelligence Center |
| Records | Scan History, Personal Dashboard, Sentinel Score |
| Footer / More | Workspace (all tools), Learn, Settings, About |

All existing addresses and shortcuts continue to work. The prototype shows only part of this menu.

## 7. Components

| Component | Standard |
|---|---|
| Button | One primary per view; 44 px high; label says the result ("Check message"); keeps its width while working |
| Input | Visible label; error below the field, linked to it; submitted content survives an error |
| Dropdown | Native select where possible; otherwise full arrow-key support |
| Card | Only for selectable or comparable items; the whole card is a real link or button |
| Table | Real table; sticky header; sortable; stacked rows on phones; address and ID columns in mono |
| Badge | One line, word always present; at most two per row |
| Severity | Four bars plus a word |
| Score | Number, scale, what raises it, and how complete it is. No gauge. No score without enough data |
| Chart | Direct labels, no 3D; a text summary and table alternative. The globe gets an equivalent country list |
| Tabs | Only for peers; show counts; state kept in the address |
| Dialog | Traps and returns focus; Escape closes; used for decisions, not reading |
| Drawer | Detail beside a list; full screen on phones |
| Notification | Only for things the user did or must act on; announced; errors stay until dismissed |
| Tooltip | Definitions only; never the sole place for information; works on focus |
| Loading | Names the running check and shows completed checks. No percentage unless it is real |
| Empty | One sentence, one action, one example |
| Error | What failed, what still works, what to try |
| Result panel | See below |

### Result panel, shared by every tool

1. Verdict and instruction: "Dangerous. Do not share the OTP."
2. Two-line reason.
3. Fact row: confidence, basis, checks run, risk score.
4. Submitted item beside the reasons, joined by the evidence line.
5. Each reason opens to advice, confidence, when it could be wrong, and source.
6. Next steps, including a link into the next tool with the value filled in.
7. Every check and its state, including those that did not run.
8. Export and raw data.

If a phrase cannot be matched exactly in the original text, no highlight is drawn. A wrong mark would be false evidence. Below 860 px the line is replaced by the same highlight colour on both sides.

## 8. Motion

| Event | Motion | Time |
|---|---|---|
| Control pressed | Colour change | 100 ms |
| Reason selected | Evidence line draws from phrase to reason | 280 ms |
| Check finishes | Its row changes state in place | 160 ms |
| Drawer or dialog | Slide or fade | 200 ms |
| Page change | None, or a 120 ms fade that never delays the new page | 120 ms |

- Only opacity and transform move, plus the evidence line's stroke.
- No endless animation, custom cursor, count-up number or timed boot screen.
- Reduced motion removes all travel. The system setting and the Settings switch both apply, through one `MotionConfig` at the root.
- If the live map keeps moving, it needs a visible pause button.

## 9. Words

Use plain verbs and sentence case. Say "message", "link" and "sender" before "indicator" and "IOC"; give the technical term in the detail.

| Instead of | Write |
|---|---|
| Run investigation | Check message |
| Awaiting investigation | Paste something to see what Sentinel finds |
| Domain appears legitimate | No look-alike spelling found |
| Unavailable signals | Not checked: VirusTotal is not set up |

## 10. What has been checked

The prototype was tested in all three themes, on three screens, at nine widths: no sideways overflow, no target under 24 px, and no axe violations at 390 and 1440 px. It is a sketch. It was not tested with a screen reader, on a real phone, or by users.
