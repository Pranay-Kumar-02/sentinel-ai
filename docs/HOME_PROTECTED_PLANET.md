# Home page: "The protected planet"

## The idea

Sentinel looks at things before they reach you. So the home page is the Earth inside a glass shield, and scrolling tells what the shield does:

| Scroll | What the scene does | What the page says |
|---|---|---|
| Opening | Something red-hot flies in and is stopped by the shield | Paste anything and check it |
| Open the shield | The cells lift off where it was struck | 19 tools in four groups |
| Analyse | A scanning ring passes the caught object; behind it, its shell is glass and its core shows | The tools for things you were sent |
| Recon | A satellite sweeps the lit cities | The tools that find out who is behind a name |
| Exposure | Cells are missing and are put back one by one | The tools for flaws. The gaps are the new flaws already used in attacks (CISA KEV) |
| Records | A steel ring with the last 31 days stands round the Earth | The history. A day lights up when something was checked in this browser |
| Through | The shield bursts open and the camera passes it | |
| The world | The bare Earth, with needles where the live malware feed reports servers | The newest reports |
| Lists | (hidden, not drawn) | Flaws, recent checks, sources |
| End | The shield closes and the sun rises behind it | Check it now |

A click on the scene sends a wave through the shield, and typing makes it ripple.

## What is real, and what is not

| Real | Not real |
|---|---|
| Day, night and season at this minute | The clouds: one fixed NASA composite, not today's weather |
| The place and brightness of the stars (naked-eye catalogue) | City lights are those of 2012 |
| Number of gaps, from CISA KEV; seven at most are drawn, and the text then says so | Where on the shield the gaps are |
| Lit days on the ring, from this browser's own history | The object, the satellite and the shield: invented for the story, and the page does not claim otherwise |
| Needles: places from URLhaus | |

The view turns with the hour so that lit cities face the reader. North stays up and the sun stays over the right place; `world.test.js` checks it for every hour of a day and every month. When CISA KEV did not answer, three gaps are drawn and the text calls them an example.

## What was studied, and what was taken from it

| Site | Seen how | Lesson |
|---|---|---|
| [Neverhack](https://www.awwwards.com/sites/neverhack) | Awwwards recordings; the winning version is no longer online | One dominant dark object lit from within, very large light type over it, hairline details |
| [Igloo Inc](https://www.awwwards.com/igloo-inc-case-study.html) | Written case study; the live site did not get past its loader on this laptop | The intro runs into the page without a cut, scroll is the camera, scene changes mix colour split and displacement. Also: load fast |
| [Oryzo](https://oryzo.ai/) (Lusion) | Live | One object kept in the middle while text arrives beside it, letter by letter |
| [Terminal Industries](https://terminal-industries.com/) | Live | An object that turns into its own structure while you scroll |
| [Lusion](https://lusion.co/) | Live | Weight and inertia in every movement |
| [Emotion Agency](https://tympanus.net/codrops/2026/12/18/emotion-agency/) | Written case study | One clock, a camera made of separate parts, fewer pixels instead of fewer frames |

Nothing is copied: no code, model, picture, text or layout from these sites.

## Rules

- Movement answers a scroll, the pointer or typing. The one exception is the opening picture: with motion on, the camera sways gently round its place for as long as it is on the screen (`swayAt` in `stage.js`). The Earth, the sun and the line between day and night stay as they are at that moment. Everywhere else, what stands still is not drawn again and again for show.
- Every number, place and list is a live answer. The page works without the 3D: all text and links are plain HTML.
- With reduced motion, without WebGL 2, or without a graphics chip, the same story is told in six still pictures. If motion is on, the first of them is a film of the scene, the others drift with the scroll, and a line says why the live Earth is missing (`Film.jsx`, `FilmNote`, `useDrift`). Switching Motion off and on tries the live scene again. The 3D engine, its light and its surfaces are then not downloaded.
- A slow machine gets fewer pixels, not fewer frames, and gets them back when it is fast again.
- What stands still is refined for about a second, then no longer drawn. The opening picture never stands still, so it is not refined.

## How it is built

| Part | Files in `frontend/src` |
|---|---|
| One clock: GSAP moves the smooth scroll (Lenis), then the scroll story, then the drawing | `motion/clock.js`, `motion/scroll.js` |
| Headings letter by letter, rows one after another | `motion/useReveal.js` |
| New page opens along a lit seam; head and object of a tool page | `motion/moves.js` |
| The scene: size, camera, arrival, pointer, quality | `pages/CommandCenter/world/stage.js` |
| Earth, shield, stars and sun | `earth.js`, `shield.js`, `sky.js` |
| The caught object, the satellite, the ring of days, their surfaces | `parcel.js`, `satellite.js`, `ring.js`, `days.js`, `materials.js` |
| Which way the Earth is turned, and where the sun stands | `turn.js` |
| Words that explain the gaps, the ring and the time | `Notes.jsx` |
| Keeps the reader's place when the scene gives way to the stills (slow machine, lost graphics, Motion off) | `useKeepPlace.js` |
| Lamps painted into the photographed studio, for clean reflections | `softboxes.js` |
| Glare, edges, collecting the still picture, the rush through the shield, film curve | `post.js` |
| What each part of the page looks like, and the way between them | `story.js` |

- **To change a view,** edit its values in `pictures()` in `story.js`. `art/world.html` on the dev server shows any set of values.
- **Still pictures** in `assets/taken` are taken from that scene. Take them again after a visible change.
- **Sharpness:** the canvas always has full size. Only the picture drawn while moving gets smaller on a slow machine (`detail` in `stage.js`). At rest up to 40 full-size pictures are averaged (`refine`), each from a slightly other place in the pixel, the lens and the lamps: clean edges, soft shadows, a little depth of field.
- **The shield** is 2,252 cells, 12 of them pentagons: a sphere cannot be closed with hexagons alone. It is one mesh; the shader lifts, bursts and colours the cells.
- **Pictures and data of the Earth** come from NASA, Terrain Tiles on AWS and the Yale Bright Star Catalogue, see `assets/earth/README.md`. **Light and metal wear** are CC0 files from [Poly Haven](https://polyhaven.com), see `assets/polyhaven/README.md`.

## Libraries

| Library | Why | Sent (gzip) | Without it |
|---|---|---|---|
| three (MIT) | Real materials, shadows and light from a photographed room | 164 KB, home page only, together with the page | The earlier hand-written WebGL: smaller, but every surface had to be coded |
| gsap with ScrollTrigger and SplitText (free standard licence, not MIT) | One timeline tied to the scroll, split headings | 54 KB together with the next two | CSS scroll timelines: not in every browser, cannot drive a 3D scene |
| lenis (MIT) | Smooth wheel scroll | in the above | Browser scrolling, which is what reduced motion gets |
| @gsap/react | Cleans animations up when a page closes | in the above | Doing it by hand |

The scene also loads about 1.1 MB of files (Earth, stars, light), home page only. Large windows then fetch another 2.3 MB of sharper Earth pictures once nothing moves. With reduced motion none of this is loaded; the 54 KB still are.

### First visit

Building the shaders takes longer than the download, so it runs beside it: `stage.js` starts it with empty textures and fills them in when the files arrive. A stand-in shape needs the same attributes as the real one, or three.js builds the shader twice (`standIn` in `materials.js`). `studioLight` uses internals of three.js 0.185; check it after an update.

Measured with an empty cache in Chrome on one laptop, production build, three visits each, until the scene is live:

| Line | Taken-apart lock (before) | Protected planet |
|---|---|---|
| 8 Mbit/s | 4.2 to 4.7 s | 3.1 to 3.3 s |
| 50 Mbit/s | 3.9 to 4.2 s | 2.4 to 2.5 s |

## Measured on 24 December 2026

Production build, Chrome, a laptop with Intel UHD graphics, scrolling the whole page with the wheel:

| Window | Frames per second by part |
|---|---|
| 1440 × 810 | 51 to 60 |
| 1920 × 950 | 54 to 60 |
| 390 × 844, phone size on the laptop | 53 to 60 (opening to records; one step earlier in the work) |

One frame of about 100 ms remains as the bare Earth arrives.

- **Contrast:** text against the drawn scene, at 2, 8, 14 and 20 h UTC (1440 px) and at 2 and 14 h (1024 and 390 px): at least 4.5 to 1, large headings 3 to 1.
- **Widths:** nothing overflows at 320, 360, 390, 430, 768, 1024, 1280, 1440 and 1920 px.
- **Leaving and coming back:** six times, no canvas is left over. The heap grew by about 1 MB a visit (development build).

Not checked: real phones, Safari, Firefox, screen readers.
