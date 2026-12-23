# Sentinel: visual direction, "Nightside"

22 December 2026. **Proposal, waiting for approval.** Working prototype: [design-concepts/index.html](design-concepts/index.html).

## The site today (23 December 2026)

One website with one fixed look: black glass, graphite and one cold light. It began as a second design at `/2`. The first design, its themes and its background effects were then removed on request, so where the sections below speak of themes, the pale sheet, the horizon or the globe page, they describe the earlier design.

`src/colors.css` holds the colours, `src/folder.css` the frame and the tool pages, `src/pages/CommandCenter/home.css` the home page. `colors.test.js` checks the contrast. The addresses `/2`, `/2/...` and `/dashboard-2` still lead to the same pages.

A tool page is an opened folder: the tools of a mode are its tabs, a steel object stands beside the form, and what explains the form runs below in one row. A verdict lights a lamp (shape and colour) and one of three slots in a steel bar. On small screens the object and the lamp stand above the headline. The objects are modelled in code (`frontend/art`) and shipped as WebP pictures; no 3D engine is sent to visitors.

The home page:

- **Frame.** The panel has its corners cut out for the logo and the tools. The menu floats as a pill.
- **Lock under a cloth.** `lockScene.js` draws a machined lock on four sheets of dark satin in plain WebGL 2, without a library. The sheets were draped onto a stand and a floor by a cloth simulation once (`art/drape.mjs` writes `assets/drape.bin`). The cover is simulated live in a worker (`cloth.js`, `clothWorker.js`), so it never holds up the page. It is pulled away on opening; a click throws it back. Typing opens the lock. Fewer pixels on a slow machine; a stored picture (`assets/lock.webp`) without WebGL 2.
- **Light.** `lockShaders.js`: the metal mirrors the draped cloth, the cloth mirrors the lit groove, one key light casts soft moving shadows, and bright parts glare before a film curve. Engraving, dial and wear are drawn in `lockMarks.js`.
- **Sources.** Ten sources, each with its last answer and a link to the tool that asks it. Sources asked only during a check say so.
- **Pointer light.** Cards and the source plate catch a light where the pointer is (`usePointerLight.js`). Only with a mouse and with motion on.
- **Readouts.** Three live numbers at the foot of the panel, each with its source and tool. A source that did not answer shows a dash, never zero.
- **Folders.** The 18 tools in four folders that pile up while scrolling. Tabs and keyboard focus bring a covered folder to the front. On screens under 1001 px wide or 740 px high they are plain lists.
- **Colours.** Near-black, graphite and one ice-blue light. Red, amber and green only for danger, urgency and safety.
- **First scroll.** An unseen copy of one folder is painted for 0.6 s while the page opens (`.d2-ahead`). Without it the first scroll stops for about a quarter of a second.
- **Motion.** The Motion switch is the site's reduced-motion setting. Off means a still scene and no scroll effects. Drawing stops when the panel is out of sight.

## The idea

An analyst on night watch. The room is dark, **the evidence is lit**, and every finding is tied by a line to the exact place it came from.

Three things make it Sentinel:

1. **The lit sheet.** The message, page, route or record sits on a pale surface. Nothing else on the page is that bright.
2. **The evidence line.** It runs from the marked words to the finding.
3. **The horizon.** The verdict is a position on a curved line, from Safe to Dangerous, always with a word and a shape.

![Threat Scanner](design-concepts/screens/scan-1440.png)

## What changed after the research

The first draft had glow, cyan and a planet edge as scenery. Dribbble showed those are the category's clichés. The horizon is now a scale, glow appears once per page and only as the verdict's colour, and the main accent is the pale sheet, not cyan.

## Colour

| Role | Cyber SOC | Black Nebula |
|---|---|---|
| Deck (page) | `#0A101A` | `#080709` |
| Deck 2 (work area) | `#101926` | `#121013` |
| Plate | `#172435` | `#1E1A1F` |
| Seam (divider) | `#2B3B51` | `#383139` |
| Edge (control border) | `#687D96` | `#85798A` |
| Text, three levels | `#EDF3F9` `#B3C1D1` `#8D9FB3` | `#F6F1EC` `#C9BFC6` `#A396A2` |
| Lit sheet, its text | `#E9EFF3`, `#0F1927` `#475970` | `#F3ECE2`, `#1B1517` `#665A5C` |
| Links and neutral data | `#9CD3F2` | `#D9B8E8` |

| Status | On dark | On the lit sheet | Shape |
|---|---|---|---|
| Dangerous, high | `#FF6F61` | `#B3261E` | Diamond |
| Suspicious, medium | `#F7B84B` | `#8A5300` | Triangle |
| Safe | `#86D3B4` | `#23735A` | Circle |
| Not run | Hatched grey | | Hatched dot |

- Red and amber are never used for branding, buttons or ordinary data.
- Measured contrast in Cyber SOC: text 6.5:1 or better on dark, 5.5:1 or better on the sheet, control borders 4.5:1.
- **How the themes differ.** Cyber SOC is cold blue-black with a wide display face. Black Nebula is true black with a warm paper sheet, mauve data, a normal-width face and square corners. Layout and status colours stay the same.

## Type

| Use | Face | Size and weight |
|---|---|---|
| Situation or verdict | Archivo, 112% width | 34 to 60 px, 620, line height 1 |
| Section | Archivo, 108% | 21 px |
| Finding | Archivo, 104% | 16.5 px |
| Evidence | B612 | 17 to 20 px, line height 1.85 |
| Text | B612 | 14 to 16 px, line height 1.55 |
| Smallest text | B612 | 12.5 px |

B612 was drawn for cockpit screens and separates 1, l and I, which matters when reading look-alike domains. Independent proof of better legibility is thin. Both fonts are open source.

## Layout

- **Navigation.** One top bar with five modes: Watch, Analyse, Recon, Exposure, Records. Each mode shows its tools as a second row. Settings, Learn, About and All tools move to a menu at the right. *That menu is not drawn in the prototype.*
- **Investigate anything.** One field in the top bar, also Ctrl K.
- **Source strip.** The bottom edge says which sources are live, how fresh, and which are not set up.
- **Spacing.** Steps of 4 px. Page margin 40 px, 18 px on phones. Sections are split by space and thin rules, not boxes.

| Screen | Layout |
|---|---|
| Phone, up to 699 px | One column. Bottom bar with five modes. Lines become matching numbers. Globe comes after the facts |
| Tablet, 700 to 1000 | One column with full-width charts |
| Laptop, 1001 to 1199 | Smaller globe, country codes, narrow feed |
| Desktop, 1200 to 1919 | Full composition |
| Ultrawide, 1920 and up | Globe stops at 860 px across. Text keeps its line length |

## The screens

| Screen | Answers | Main picture |
|---|---|---|
| Command Center | What needs attention, what is happening, what was checked, what next | Globe of reported servers, and the week's flaws by time and score |
| Threat Scanner | Is it safe, why, what do I do | The message, marked and joined to findings |
| OSINT Recon | How old is it, what does it run on, what was checked | Registration life drawn to scale |
| Forensics Lab | What in this file is a warning | The page itself, marked |
| Email | Who really sent it | The route drawn to time |
| Intelligence Center | What does the feed mean | Map, timeline and table of the same reports |
| Before a check | What will run | A modest lit sheet and the list of checks |

Components: lit sheet, finding row, evidence line, horizon, check list, source strip, mode bar, filter button, data table, lit detail card.

## Background and depth

Depth comes from three planes: dark sky, slightly lighter work area with a curved edge, and the lit sheet with one soft shadow. The verdict tints the sky behind its marker. No grid, particles, noise, blur or scan lines.

## Data pictures

- The globe is a dot map with the real day and night line. Dots mark where a server is, never "attackers", and the page says so.
- No arcs between countries, because the data has no such links.
- Every chart has direct labels, and a table or list with the same facts.

## Motion

| What | Trigger | Time and easing | Why | Reduced motion |
|---|---|---|---|---|
| Globe turns to a server | Choosing a report | 700 ms, ease-out cubic | Shows where it is | Jumps |
| Evidence lines draw | Result arrives | 420 ms each, 60 ms apart, `cubic-bezier(.2,.8,.2,1)` | Leads the eye from words to reason | Shown at once |
| Page change | Navigation | 180 ms fade | Softens the switch | None |
| Hover and focus | Pointer or keyboard | 120 ms | Feedback | Instant |
| Verdict marker travels | Verdict changes on a re-check | 600 ms, same curve | Shows what changed | Jumps |

The marker movement is specified but not in the prototype. Results are readable before any animation ends. Nothing moves when idle. A running check names its step and shows no percentage.

## What the prototype proves, and does not

- Flaws and malware reports are real responses from 22 December 2026, with addresses shortened.
- The four results are real output from a local Sentinel server given test samples. The message, email and invoice were written for testing. Wording is shortened.
- Checked in Chrome: no sideways overflow from 320 to 1920 px, no axe violations on seven screens at 390 and 1440 px in either theme, no animation at rest.
- Not checked: other browsers, real phones, screen readers, or people using it.
- QR, Command, Vulnerabilities, Records and other tools are named in the menu but not designed yet.
