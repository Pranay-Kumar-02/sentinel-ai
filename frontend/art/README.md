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

This folder is not part of the site: nothing in `src` imports it.

## Still pictures of the home page

`world.html` shows the scene of the home page with any set of values; the pictures in `src/assets/taken` come from it (`window.still("hero")`; for the opening picture `window.still("hero", { sx: 0.1, sy: -0.036, far: 5 })`). `?at=2026-12-24T02:00Z` shows the Earth of another moment.

`film.js` makes `src/assets/taken/hero.webm`, the opening picture as a loop of 9 seconds, for browsers without 3D graphics. Its first frame is `hero.webp`, so take both together. It needs the package `webm-muxer` (`npm install --no-save webm-muxer`). In the console of `world.html?at=2026-12-24T02:00Z`, with a frame of 1200 by 1000:

    const { film } = await import("/art/film.js"), webm = await import("/node_modules/webm-muxer/build/webm-muxer.mjs");
    const blob = await film(world, () => still("hero", { sx: 0.1, sy: -0.036, far: 5 }), webm);

`python art/earth.py <work folder>` makes the pictures of the Earth and the star file in `src/assets/earth` from their sources.

`horizon.html` draws the fine grain (`src/assets/grain.png`), and the edge of the earth that an earlier home page ended with.
