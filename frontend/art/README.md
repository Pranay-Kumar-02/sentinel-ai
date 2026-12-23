# Sentinel's 3D objects

`objects.js` models every object in code with three.js. `render.js` lights it with
220 single lamps, averages them for soft shadows, and returns WebP pictures with a
transparent background.

To render again: start the dev server, open `/art/index.html` in a desktop browser
and run `await renderObject("shield", 1100, [600], 0.86, "dusk")` in the console. It
returns a data URL. The names are in `objectNames`. Save the file as
`src/assets/objects/<name>.webp`. "dusk" (`dusk.js`) is the finish on the site: brushed
metal under cold soft boxes. Do not edit files while a render runs; the dev server
reloads the page and the picture is lost.

This folder is not part of the site: nothing in `src` imports it, so three.js is
never sent to visitors.

## Still pictures of the home page

`lock.html` shows the opening scene alone (`?go` pulls the cover away); its settled picture is `src/assets/lock.webp`. `node art/drape.mjs` drapes the sheets again and writes `src/assets/drape.bin`; run it after changing the lock, the stand or a sheet. `QUICK=1` uses fewer shadow rays, for trying things out.

`horizon.html` draws the edge of the earth at the end of the home page (`src/assets/horizon.webp`, laid on the colour of its panel) and the fine grain (`src/assets/grain.png`).
