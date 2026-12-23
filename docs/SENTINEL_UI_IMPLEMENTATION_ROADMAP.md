# Sentinel: interface implementation roadmap

22 December 2026. **Nothing here starts until the direction is approved.** Replaces [UI_IMPLEMENTATION_ROADMAP.md](UI_IMPLEMENTATION_ROADMAP.md).

## Rules

- No change to backend routes, detection, scoring, AI or stored data.
- Every tool, field and finding stays reachable. Each step lists what was there and where it went.
- One step, one review with screenshots. No commit, push or deploy without approval.

## Steps

| # | Work | Pages | Main risk |
|---|---|---|---|
| 1 | Decide what happens to the uncommitted rejected build. Keep its hand-off, input detection and honest states; replace its look | None | Losing useful plumbing |
| 2 | Colours, type, themes, top bar, phone bar, source strip, Ctrl K | All | Every page changes at once. Check all 23 routes in both themes |
| 3 | Shared parts: lit sheet, findings, evidence lines, horizon, check list | None yet | Text matching across different result shapes |
| 4 | **Threat Scanner**, first because it proves the idea | Scanner, Is This Safe? | Long messages; findings with no exact text |
| 5 | **Command Center** | Home | Feed off or slow; graphics cost on phones |
| 6 | Email and Forensics | 2 | Text positions in files (see below) |
| 7 | OSINT, look-alikes, certificates, breaches | 4 | Many missing-key states |
| 8 | Intelligence Center and CVE Pulse | 2 | Current filters and live refresh must survive |
| 9 | QR, Command, Dependencies, Workflows, Secrets | 5 | Large results |
| 10 | Records, Score, Dashboard, Learn, Settings, About | 8 | Lower traffic, older code |

Steps 9 and 10 need their own concepts first, in the approved language.

## Technical approach

| Part | Approach |
|---|---|
| Evidence lines | Match each finding's text in the original message, then draw with SVG after layout. If there is no exact match, show the finding without a line and never guess |
| Horizon and charts | Small SVG components |
| Globe | A 2D canvas, drawn only on change. Can replace the heavier WebGL globe on these pages; measure before removing anything |
| Themes | CSS variables only. Keep both theme names and the saved choice |
| Motion | Existing tools. No new animation library |

## Dependencies

| Item | Why | Cost | Alternative |
|---|---|---|---|
| B612 and Archivo font files, served locally | Identity, and no call to Google | To be measured; subset to the weights used | Keep the current fonts and lose much of the character |
| PDF.js, loaded only in Forensics | Shows the page and finds where text sits, since the server returns text without positions | Large; must load on demand | Show extracted text on the lit sheet. No page picture |

No paid service, design tool or account is needed. Each package needs approval when its step starts.

**Open question for screenshots:** the text reader's word positions are not returned today. Without a backend change, marked findings will appear on the extracted text beside the image, not on the image.

## Tests for each step

1. Unit tests, lint and build pass.
2. Widths 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920, in both themes.
3. States: resting, running, result, nothing found, no key, failed, offline, very long input.
4. Keyboard path, focus, reduced motion, axe, and one screen-reader pass.
5. Results compared with the old screen using the same saved response, so no finding is lost.
6. Load time and frame rate compared with the current build.

## Clean-up

Unused old effects and components get deleted only after proof that nothing uses them, and separate approval.
