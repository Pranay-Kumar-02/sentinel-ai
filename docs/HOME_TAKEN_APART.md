# Home page: "Taken apart"

## The idea

Sentinel opens things up before you do. So the home page is one object, a lock, that is opened by scrolling:

| Scroll | What the lock does | What the page says |
|---|---|---|
| Opening | Its cover is pulled away | Paste anything and check it |
| Four chapters | It comes apart along its axis, and the camera stops at one layer after another | The four real tool groups, all 18 tools as links |
| Through | The camera flies through the lit core | |
| The world | Inside is the globe, with the places from the live malware feed | The newest reports |
| Lists | (hidden, not drawn) | Flaws, recent checks, sources |
| End | The layers close and the shackle shuts | Check it now |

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

- Movement answers a scroll, the pointer or typing. What stands still is not drawn again and again for show.
- Every number, place and list is a live answer. The page works without the 3D: all text and links are plain HTML.
- With reduced motion, without WebGL 2, or without a graphics chip, the same story is told in six still pictures. The 3D engine, its light and its surfaces are then not downloaded.
- A slow machine gets fewer pixels, not fewer frames, and gets them back when it is fast again.
- What stands still is refined for about a second, then no longer drawn.

## How it is built

| Part | Files in `frontend/src` |
|---|---|
| One clock: GSAP moves the smooth scroll (Lenis), then the scroll story, then the drawing | `motion/clock.js`, `motion/scroll.js` |
| Headings letter by letter, rows one after another | `motion/useReveal.js` |
| New page opens along a lit seam; head and object of a tool page | `motion/moves.js` |
| The scene: size, camera, cloth, pointer, quality | `pages/CommandCenter/world/stage.js` |
| Parts of the lock, surfaces, floor, globe | `layers.js`, `marks.js`, `materials.js`, `ground.js`, `earth.js` |
| Lamps painted into the photographed studio, for clean reflections | `softboxes.js` |
| Glare, edges, collecting the still picture, the rush through the lock, film curve | `post.js` |
| What each part of the page looks like, and the way between them | `story.js` |

- **To change a view,** edit its values in `pictures()` in `story.js`. `art/world.html` on the dev server shows any set of values.
- **Still pictures** in `assets/taken` are taken from that scene. Take them again after a visible change.
- **Sharpness:** the canvas always has full size. Only the picture drawn while moving gets smaller on a slow machine (`detail` in `stage.js`). At rest up to 40 full-size pictures are averaged (`refine`), each from a slightly other place in the pixel, the lens and the lamps: clean edges, soft shadows, a little depth of field.
- **Holes in the lock's plates** must not touch the outline: three.js then fills other holes without a warning. `layers.test.js` checks it.
- **Light, floor and metal wear** are CC0 files from [Poly Haven](https://polyhaven.com), see `assets/polyhaven/README.md`.

## Libraries

| Library | Why | Sent (gzip) | Without it |
|---|---|---|---|
| three (MIT) | Real materials, shadows and light from a photographed room | 164 KB, home page only, together with the page | The earlier hand-written WebGL: smaller, but every surface had to be coded |
| gsap with ScrollTrigger and SplitText (free standard licence, not MIT) | One timeline tied to the scroll, split headings | 54 KB together with the next two | CSS scroll timelines: not in every browser, cannot drive a 3D scene |
| lenis (MIT) | Smooth wheel scroll | in the above | Browser scrolling, which is what reduced motion gets |
| @gsap/react | Cleans animations up when a page closes | in the above | Doing it by hand |

The scene also loads about 930 KB of files (light, floor, cloth), home page only. With reduced motion the 54 KB are still sent.

### First visit

Building the shaders takes longer than the download, so it runs beside it: `stage.js` starts it with empty textures and fills them in when the files arrive. A stand-in shape needs the same attributes as the real one, or three.js builds the shader twice (`standIn` in `materials.js`). `studioLight` uses internals of three.js 0.185; check it after an update.

Measured with an empty cache in Chrome on one laptop, three visits each, until the scene is live:

| Line | Before | After |
|---|---|---|
| 8 Mbit/s | 8.3 to 8.5 s | 4.2 to 4.7 s |
| 50 Mbit/s (fewer visits) | 6.9 s | 3.9 to 4.2 s |

With the more detailed lock of 24 December: 4.7 and 4.8 s at 8 Mbit/s (two visits).

On the slow line the headline comes about 0.2 s later, because the engine now travels with the page.

## Measured on 24 December 2026

Production build, Chrome, a laptop with Intel UHD graphics, scrolling the whole page with the wheel:

| Window | Frames per second by part |
|---|---|
| 1440 × 810 | 55 to 60 |
| 1920 × 950 | 53 to 60 |
| 390 × 844, phone size on the laptop | 60 (opening to records; one step earlier in the work) |

One frame of 80 to 150 ms remains as the globe arrives, only on the first run after the browser starts.

Not checked: real phones, Safari, Firefox, screen readers.
