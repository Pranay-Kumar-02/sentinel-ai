# Sentinel: audit of the current interface

22 December 2026. Covers the rejected build on `feat/ui-phase-2-new-look`, which is uncommitted. Older measurements are in [UI_UX_RESEARCH_AND_AUDIT.md](UI_UX_RESEARCH_AND_AUDIT.md).

## Verdict

The rejected build is tidier than what is live, but has no identity. It made every tool look the same, left most of each page empty, and hid Sentinel's best asset: findings that say exactly what they matched.

## Main problems

1. **The home page asks and never tells.** A large empty box comes first. Live flaws are a text list below it.
2. **Evidence and reasons are apart.** Findings are listed in boxes; the reader must hunt for the words that triggered them.
3. **Every page has the same skeleton.** Grey-teal boxes, a centred "Awaiting…" icon, a side menu.
4. **Flat and even.** One background tone, similar text sizes, no focal point.
5. **Empty states waste the screen.** About two thirds of most tool pages is blank before use.

## Page by page

| Page | Weakness |
|---|---|
| Command Center | Text box dominates; no picture of the threat situation |
| Threat Scanner | Narrow input column beside an empty "Awaiting Investigation" area |
| Is This Safe? | Same treatment as expert tools, though meant for anyone |
| Email | Hops are a list, so a 12-minute delay looks like a 3-second one |
| Forensics | The uploaded file is never shown, only its extracted text |
| QR, Command Check | Large resting box; little hint of what will be checked |
| OSINT | One field on an empty page |
| Look-alikes, Certificates, Breaches | Identical forms; nothing says how they differ |
| CVE Pulse | Good data, shown as a long list with no sense of time |
| Dependencies, Workflows, Secrets | Large text areas dominate before and after a scan |
| Live threats | Bright blue empty globe box when the feed is off, plus four dashes |
| History, Dashboard, Score, Learn | Still the older centred headers |
| Settings, About | Generic cards |

## Workflow

- The usual path is receive, check, understand, act. The build supports "check" and leaves the rest to the reader.
- Results do not lead to a next tool in a visible way, although the hand-off code exists.
- Checks that could not run are reported, but far from the verdict they weaken.

## Measured on 23 routes

| Check | Result |
|---|---|
| Sideways overflow at 390, 768, 1440 px | None |
| Sideways overflow at 320 px | `/forensics`, `/cve`, `/dashboard` |
| Contrast failures (axe) | 6 elements at 390 px, 5 at 1440 px |
| Page errors | None beyond expected "feed not configured" replies |
| Inconsistency in the older code | 163 colours, 52 font sizes, about 1,800 inline styles |

**Motion.** Removing old effects left almost none. Nothing explains a change of state.

**Not tested:** the unit tests, build and lint were not rerun after the last edits to that branch. No user testing has been done.

## Keep

All 23 tools, the finding fields (severity, confidence, advice, false-positive note), honest "not configured" states, Ctrl K, the hand-off between tools, and both themes.
