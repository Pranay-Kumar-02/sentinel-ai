# Sentinel's 3D objects

`objects.js` models every object in code with three.js. `render.js` lights it with
220 single lamps, averages them for soft shadows, and returns WebP pictures with a
transparent background.

To render again: start the dev server, open `/art/index.html` in a desktop browser
and run `await renderObject("shield", 1280, [960, 640, 320], 0.86)` in the console.
It returns one data URL per width. The names are in `objectNames`. Save the files as
`src/assets/objects/<name>-<width>.webp`.

This folder is not part of the site: nothing in `src` imports it, so three.js is
never sent to visitors.

## Dusk finish

`window.renderObject(name, size, widths, quality, "dusk")` renders the graphite objects of Dashboard 2, without a plinth: brushed metal under cold soft boxes (`dusk.js`). They are kept as `src/assets/dusk/<name>.webp`, 600 px wide, rendered at 1100. Do not edit files while a render runs; the dev server reloads the page and the picture is lost.

`lock.html` shows the opening scene alone (`?go` pulls the cover away); its settled picture is `src/assets/lock.webp`. `node art/drape.mjs` drapes the sheets again and writes `src/assets/drape.bin`; run it after changing the lock, the stand or a sheet. `QUICK=1` uses fewer shadow rays, for trying things out.

`horizon.html` draws the edge of the earth at the end of Dashboard 2 (`src/assets/horizon.webp`, laid on the colour of its panel) and the fine grain (`src/assets/grain.png`).
