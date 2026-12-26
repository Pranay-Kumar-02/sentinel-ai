// The hall for a browser without 3D graphics: the same Earth, ring and rays as stage.js, drawn by the
// processor. It answers to the same calls, so the page does not care which of the two it has.

import lineFile from "../../../assets/earth/lines.bin?url";
import { sceneFiles } from "../../CommandCenter/world/files";
import { sunAt } from "../../../utils/watch";
import { aimDisc, camera, createDisc, drawDisc, H, lightRows, onGlobe, pack, W } from "./paint";
import { createRing } from "./ring";

const RAD = Math.PI / 180, VIEW = 25, MOST = 2.4e6, SPIN = 2.6, ZOOM = [0.62, 1.2], TRACE = 5, STEPS = 30, RAYS = 320, SLICE = 3;
const MAPS = ["day", "night", "clouds", "east", "north", "water"];
/** Low, medium, high: the site's cold light, amber and red. */
const TONES = ["118, 224, 255", "255, 186, 92", "255, 92, 104"], COLD = "150, 232, 255";
const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const wrap = (d) => ((d + 540) % 360) - 180;
const breath = () => new Promise((r) => { setTimeout(r); });
const sheet = (w, h, more) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d", more); if (!g) throw new Error("This browser cannot draw."); return [c, g]; };

/** One colour of a grey map, or all of a coloured one. */
async function pixels(blob, g, grey) {
    const picture = await createImageBitmap(blob);
    g.drawImage(picture, 0, 0, W, H); picture.close();
    const data = g.getImageData(0, 0, W, H).data;
    return grey ? Uint8Array.from({ length: W * H }, (_, i) => data[i * 4]) : data;
}

/** Borders and coasts on the map, as in ground.js. Disputed borders are dotted. */
function lineMap(buffer, g) {
    const raw = new Int16Array(buffer);
    g.clearRect(0, 0, W, H); g.lineWidth = 1.15; g.lineJoin = "round";
    for (let i = 0; i < raw.length;) {
        const kind = raw[i], n = raw[i + 1]; i += 2;
        g.strokeStyle = `rgba(255, 255, 255, ${kind === 2 ? 0.62 : kind === 1 ? 0.7 : 1})`; g.setLineDash(kind === 1 ? [2, 2] : []); g.beginPath();
        for (let k = 0; k < n; k++) { const x = (raw[i + k * 2] / 36000 + 0.5) * W, y = (0.5 - raw[i + k * 2 + 1] / 18000) * H; if (k && Math.abs(x - ((raw[i + k * 2 - 2] / 36000 + 0.5) * W)) < W / 2) g.lineTo(x, y); else g.moveTo(x, y); }
        g.stroke(); i += n * 2;
    }
    const data = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H);
    for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3];
    return out;
}

/** A soft light, drawn once and then only copied. */
function glow(tone, stops) {
    const [c, g] = sheet(64, 64), light = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, strength] of stops) light.addColorStop(at, `rgba(${tone}, ${strength})`);
    g.fillStyle = light; g.fillRect(0, 0, 64, 64);
    return c;
}

export async function createPlainHall(canvas, { signal, still = false } = {}) {
    let gone = false;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("This browser cannot draw.");
    const stop = () => { if (signal?.aborted) { gone = true; throw new DOMException("Closed", "AbortError"); } };
    signal?.addEventListener("abort", () => { gone = true; canvas.width = canvas.height = 0; }, { once: true });
    const files = sceneFiles(["stars", ...MAPS]), lineBytes = fetch(lineFile).then((r) => { if (!r.ok) throw new Error(`lines: ${r.status}`); return r.arrayBuffer(); });
    lineBytes.catch(() => {});
    const parts = {}, [desk, pen] = sheet(W, H, { willReadFrequently: true });
    for (const name of MAPS) { parts[name] = await pixels(await files[name], pen, name !== "day"); stop(); await breath(); }
    const packed = pack(parts), lines = lineMap(await lineBytes, pen), map = new Uint32Array(W * H);
    for (const name of MAPS) delete parts[name];
    desk.width = desk.height = 0;
    let sunNow = sunAt(Date.now());
    for (let y = 0; y < H; y += 32) { lightRows(map, packed, lines, sunNow, y, y + 32); await breath(); stop(); }
    // Right ascension, declination, brightness and warmth of each star, in hundredths (as in sky.js).
    const rawStars = new Int16Array(await (await files.stars).arrayBuffer()), stars = [];
    for (let i = 0; i < rawStars.length; i += 4) { const light = Math.pow(10, -0.4 * (rawStars[i + 2] / 100 - 1.2) * 0.62); if (light > 0.035) stars.push([...onGlobe((rawStars[i] & 0xffff) / 100, rawStars[i + 1] / 100), light]); }
    await document.fonts?.load("600 14px 'Archivo Variable'", "24").catch(() => {});
    stop();

    const heads = TONES.map((t) => glow(t, [[0, 1], [0.12, 0.85], [0.3, 0.26], [0.6, 0.07], [1, 0]])), white = glow("255, 255, 255", [[0, 1], [0.35, 0.8], [1, 0]]), lamp = glow(COLD, [[0, 0.95], [0.1, 0.75], [0.24, 0.2], [0.6, 0.07], [1, 0]]), sunLight = glow("255, 240, 220", [[0, 1], [0.05, 1], [0.12, 0.35], [0.4, 0.08], [1, 0]]);
    const ring = createRing(sheet);
    const view = { lon: 12, lat: 24, zoom: 1, far: 6.6, pitch: 0.17, aim: -0.15, sx: 0, see: still ? 1 : 0, grow: still ? 1 : 0 };
    const speed = { lon: 0, lat: 0 }, fired = [];
    let w = 0, h = 0, ratio = 1, detail = 1, cam = null, disc = null, globe = null, dirty = true, held = false, spin = !still, turning = 1, time = 1, minute = 0, slice = H, next = 0, cost = 0, coarse = false, calm = false, skip = false, owed = 0, settle = 0, pace = 0.0167, since = 0, wait = 4, sources = [], stations = [];

    const world = () => {
        const tilt = view.lat * RAD, c = Math.cos(tilt), s = Math.sin(tilt), a = view.lon * RAD, ca = Math.cos(a), sa = Math.sin(a);
        return ([x, y, z]) => { const X = x * ca - z * sa, Z = x * sa + z * ca; return [X, y * c - Z * s, y * s + Z * c]; };
    };
    /** Is a point, as camera.see gives it, in front of the Earth or beside it? */
    const free = ([, , z, x, y]) => {
        const [, my, mz] = cam.middle, dx = x, dy = y - my, dz = z - mz, ex = 0, ey = -my, ez = cam.dist - mz, vx = dx - ex, vy = dy - ey, vz = dz - ez, l2 = vx * vx + vy * vy + vz * vz;
        const t = -(ex * vx + ey * vy + ez * vz) / l2;
        if (t >= 1) return true;
        const nx = ex + vx * t, ny = ey + vy * t, nz = ez + vz * t;
        return nx * nx + ny * ny + nz * nz > 0.9985;
    };
    const lens = () => (h / 2) / Math.tan((VIEW / 2) * RAD);

    /** The dark room with one lamp behind the globe. */
    function drawRoom(p) {
        const x = cam.cx, light = p.createRadialGradient(x, h * 0.46, 0, x, h * 0.46, h * 1.15);
        light.addColorStop(0, "rgb(15, 27, 32)"); light.addColorStop(0.38, "rgb(9, 17, 20)"); light.addColorStop(1, "rgb(5, 8, 9)");
        p.globalAlpha = 1; p.fillStyle = light; p.fillRect(0, 0, w, h);
    }
    function fit() {
        ratio = coarse ? 1 : Math.min(Math.max(window.devicePixelRatio || 1, 1), 2, Math.max(1, Math.sqrt(MOST / (w * h))));
        const cw = Math.max(1, Math.round(w * ratio)), ch = Math.max(1, Math.round(h * ratio));
        if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
        disc = null; ring.changed(); dirty = true;
    }
    function drawStars(p) {
        // They stand still while the Earth turns under them, so they are given in its frame of this moment.
        const turn = ((280.46062 + 360.98564737 * (Date.now() / 86400000 - 10957.5)) % 360) * RAD, c = Math.cos(turn), s = Math.sin(turn), to = world(), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        const spot = (v) => { const [x, y, z] = to([v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c]), Y = y * cp - z * sp, Z = y * sp + z * cp; return Z < -0.2 ? [cam.cx - (x / Z) * cam.f, h / 2 + (Y / Z) * cam.f] : null; };
        // None shines through the ring or the Earth.
        const [rx, ry] = cam.see(0, -1.02, 0), wide = cam.see(1.5, -1.02, 0)[0] - rx, tall = cam.see(0, -1.02, 1.5)[1] - ry, my = cam.cy - (cam.f * cam.middle[1]) / (cam.dist - cam.middle[2]);
        const hidden = (x, y) => ((x - rx) / wide) ** 2 + ((y - ry) / tall) ** 2 < 1 || Math.hypot(x - cam.cx, y - my) < cam.f / cam.dist;
        p.fillStyle = "rgb(205, 226, 236)";
        for (const star of stars) { const at = spot(star); if (!at || at[0] < 0 || at[1] < 0 || at[0] > w || at[1] > h || hidden(at[0], at[1])) continue; const size = star[3] > 0.4 ? 2 : star[3] > 0.12 ? 1.4 : 1; p.globalAlpha = Math.min(0.95, 0.16 + star[3] * 1.1) * view.see; p.fillRect(at[0], at[1], size, size); }
        p.globalAlpha = view.see;
        const [x, y, z] = to(onGlobe(...sunNow)), Y = y * cp - z * sp, Z = y * sp + z * cp;
        if (Z < -0.2) { const at = [cam.cx - (x / Z) * cam.f, h / 2 + (Y / Z) * cam.f], size = h * 0.9; p.drawImage(sunLight, at[0] - size / 2, at[1] - size / 2, size, size); }
        p.globalAlpha = 1;
    }
    function drawGlobe(p) {
        const scale = ratio * detail, want = (cam.f * scale) / Math.sqrt(Math.hypot(cam.middle[1], cam.dist - cam.middle[2]) ** 2 - 1);
        // While it comes closer the last picture is only enlarged; the exact one follows when it rests.
        if (!disc || disc.scale !== scale || (Math.abs(disc.R * scale - want) > 0.4 && settle <= 0)) {
            disc = createDisc(cam, scale);
            const [c, q] = sheet(disc.size, disc.size), data = q.createImageData(disc.size, disc.size);
            globe = { c, q, data, out: new Uint32Array(data.data.buffer) };
        }
        aimDisc(disc, view.lat * RAD + cam.pitch);
        const [x, y, z] = world()(onGlobe(...sunNow)), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
        drawDisc(globe.out, disc, map, view.lon, [x, y * cp - z * sp, y * sp + z * cp]);
        globe.q.putImageData(globe.data, 0, 0);
        const k = want / scale / disc.R, half = (disc.half / scale) * k, cy = cam.cy - (cam.f * cam.middle[1]) / (cam.dist - cam.middle[2]);
        p.globalAlpha = view.see; p.drawImage(globe.c, cam.cx - half, cy - half, half * 2, half * 2); p.globalAlpha = 1;
    }
    /** A round mark lying on the ground: n points of a circle of that size. */
    function flat(p, to, at, size, n, turn = 0) {
        const l = Math.hypot(at[0], at[2]) || 1, side = [at[2] / l, 0, -at[0] / l], top = [at[1] * side[2], at[2] * side[0] - at[0] * side[2], -at[1] * side[0]];
        for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 + turn, c = Math.cos(a) * size, s = Math.sin(a) * size, [x, y] = cam.see(...to([at[0] * 1.004 + side[0] * c + top[0] * s, at[1] * 1.004 + top[1] * s, at[2] * 1.004 + side[2] * c + top[2] * s])); if (i) p.lineTo(x, y); else p.moveTo(x, y); }
    }
    function drawPlaces(p, to) {
        const most = Math.max(1, ...sources.map((s) => s.count), ...stations.map((s) => s.count)), unit = disc.R;
        p.globalCompositeOperation = "lighter";
        for (const s of sources) { const at = cam.see(...to(s.at)); if (!free(at)) continue; const busy = Math.sqrt(s.count / most), size = Math.max(9, (0.05 + 0.1 * busy) * unit * 1.7); p.globalAlpha = view.see * (0.4 + 0.6 * busy); p.drawImage(lamp, at[0] - size / 2, at[1] - size / 2, size, size); }
        p.globalAlpha = view.see; p.lineWidth = 1.1; p.strokeStyle = `rgba(${COLD}, 0.95)`; p.beginPath();
        const shown = stations.filter((s) => free(cam.see(...to(s.at))));
        for (const s of shown) flat(p, to, s.at, 0.026, 6, Math.PI / 6);
        p.stroke(); p.strokeStyle = `rgba(${COLD}, 0.5)`; p.beginPath();
        for (const s of shown) flat(p, to, s.at, 0.053, 24);
        p.stroke();
        for (const s of shown) { const [x, y] = cam.see(...to(s.at)); p.drawImage(lamp, x - 9, y - 9, 18, 18); }
        p.globalAlpha = 1;
    }
    /** Every ray in the air or just landed. Pieces of one colour and strength are drawn in one go. */
    function drawRays(p, to) {
        const lots = new Map(), tips = [], rings = [], lit = new Set();
        for (const r of fired) {
            const age = time - r.start;
            if (age < 0 || age > r.fly + TRACE) continue;
            const head = age / r.fly, after = Math.max(0, 1 - (age - r.fly) / TRACE), end = Math.min(1, head), hit = (age - r.fly * 0.985) / 1.7;
            if (r.way && after > 0.02) {
                let last = null, lastFree = false;
                // A fading trace needs fewer points than a ray in flight.
                const by = head > 1.25 ? 2 : 1;
                for (let i = 0; i <= STEPS; i += by) {
                    const s = i / STEPS;
                    if (s > end + by / STEPS) break;
                    // The last piece ends exactly at the head.
                    const v = s <= end ? r.way[i] : r.path(end), at = cam.see(...to(v)), here = free(at);
                    if (last && here && lastFree) {
                        const back = Math.exp(-(head - Math.min(s, end)) * 5.2), k = Math.min(9, Math.round((back * 0.9 + 0.13 * after * after) * 9));
                        if (k > 0) { const key = r.band * 10 + k; let lot = lots.get(key); if (!lot) lots.set(key, lot = []); lot.push(last[0], last[1], at[0], at[1]); }
                    }
                    last = at; lastFree = here;
                }
                if (head <= 1.02 && last && lastFree) tips.push([last, r.band]);
            }
            // In the still picture nothing fades, so each place gets one ring, not one for every attack.
            if (still) { if (!lit.has(r.to.join())) { lit.add(r.to.join()); if (free(cam.see(...to(r.to)))) rings.push([r, 0.45]); } }
            else if (hit > 0 && hit < 1 && free(cam.see(...to(r.to)))) rings.push([r, hit]);
            else if (age < 1.1) { const at = cam.see(...to(r.from)); if (free(at)) { p.globalAlpha = Math.sin(Math.PI * Math.pow(age / 1.1, 0.45)) * 0.6 * view.see; p.drawImage(heads[r.band], at[0] - 9, at[1] - 9, 18, 18); } }
        }
        const wide = Math.min(1.25, Math.max(0.85, h / 760));
        p.lineCap = "butt"; p.lineJoin = "bevel"; p.globalAlpha = view.see;
        // Dozens of rays meet over the same decoys: of overlapping light only the brightest counts.
        p.globalCompositeOperation = "lighten";
        for (const [key, lot] of [...lots].sort((a, b) => (a[0] % 10) - (b[0] % 10))) {
            const band = (key / 10) | 0, k = (key % 10) / 9;
            p.beginPath();
            for (let i = 0; i < lot.length; i += 4) { if (!i || lot[i] !== lot[i - 2] || lot[i + 1] !== lot[i - 1]) p.moveTo(lot[i], lot[i + 1]); p.lineTo(lot[i + 2], lot[i + 3]); }
            if (k > 0.4) { p.lineWidth = 5.5 * wide; p.strokeStyle = `rgba(${TONES[band]}, ${(k * 0.2).toFixed(3)})`; p.stroke(); }
            p.lineWidth = (0.9 + 1.1 * k + (band === 2 ? 0.35 : 0)) * wide; p.strokeStyle = `rgba(${TONES[band]}, ${Math.min(1, 0.12 + k).toFixed(3)})`; p.stroke();
        }
        p.globalCompositeOperation = "lighter";
        for (const [r, age] of rings) {
            const open = 1 - Math.pow(1 - age, 3), left = Math.pow(1 - age, 1.6), size = r.band === 2 ? 0.115 : r.band === 1 ? 0.085 : 0.068;
            p.lineWidth = 1.3 * wide; p.strokeStyle = `rgba(${TONES[r.band]}, ${(left * 0.85).toFixed(3)})`; p.beginPath(); flat(p, to, r.to, size * open * 0.96, 26); p.stroke();
            p.strokeStyle = `rgba(${TONES[r.band]}, ${(left * 0.45).toFixed(3)})`; p.beginPath(); flat(p, to, r.to, size * open * 0.55, 18); p.stroke();
            const flash = Math.pow(1 - age, 5);
            if (flash > 0.03) { const [x, y] = cam.see(...to(r.to)), big = size * disc.R * 1.5; p.globalAlpha = flash * view.see; p.drawImage(heads[r.band], x - big / 2, y - big / 2, big, big); p.globalAlpha = view.see; }
        }
        for (const [[x, y], band] of tips) { const big = (band === 2 ? 26 : 21) * wide, core = 5 * wide; p.drawImage(heads[band], x - big / 2, y - big / 2, big, big); p.drawImage(white, x - core / 2, y - core / 2, core, core); }
        p.globalAlpha = 1; p.globalCompositeOperation = "source-over";
    }
    function pose(dt) {
        time += dt; settle -= dt;
        if (!held) {
            // After a throw the globe runs out, then takes up its own slow turn again.
            view.lon = wrap(view.lon + speed.lon * dt); view.lat = Math.max(-68, Math.min(68, view.lat + speed.lat * dt));
            const drag = Math.exp(-dt * 3.2); speed.lon *= drag; speed.lat = Math.abs(speed.lat) < 0.05 ? 0 : speed.lat * drag;
            turning += ((spin ? 1 : 0) - turning) * Math.min(1, dt * 1.6);
            view.lon = wrap(view.lon - SPIN * turning * dt * ease(view.see));
        }
        // The sun moves on: a slice of the map is lit anew with each frame.
        if (time > minute) { minute = time + 60; if (time > 30) { sunNow = sunAt(Date.now()); slice = 0; } }
        if (slice < H) { const to = still ? H : slice + SLICE; lightRows(map, packed, lines, sunNow, slice, to); slice = to; }
    }
    function draw() {
        cam = camera(view, w, h, lens());
        g.globalAlpha = 1; g.globalCompositeOperation = "copy";
        ring.behind(g, cam, w, h, ratio, view, drawRoom);
        g.globalCompositeOperation = "source-over";
        drawStars(g); drawGlobe(g);
        ring.before(g, cam, ratio, view);
        const to = world();
        drawPlaces(g, to); drawRays(g, to);
        // Top and bottom melt into the page. As a CSS mask this alone would cost several pictures a second.
        g.globalCompositeOperation = "destination-out";
        for (const [from, long] of [[0, h * 0.09], [h, -h * 0.12]]) { const fade = g.createLinearGradient(0, from, 0, from + long); fade.addColorStop(0, "#000"); fade.addColorStop(1, "transparent"); g.fillStyle = fade; g.fillRect(0, Math.min(from, from + long), w, Math.abs(long)); }
    }

    const all = {
        view, camera: null, renderer: null, plain: true,
        size(width, height, place = {}) { if (!width || !height) return; Object.assign(view, place); if (width === w && height === h) { dirty = true; return; } w = width; h = height; fit(); cam = camera(view, w, h, lens()); },
        /** Starts one attack. origin, target: [lon, lat]. Returns the seconds until it lands. */
        fire(origin, target, band, { delay = 0 } = {}) {
            const from = onGlobe(...origin), to = onGlobe(...target), angle = Math.acos(Math.max(-1, Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]))), here = angle < 0.01, k = Math.sin(angle);
            const chance = (n) => { const x = Math.sin(++next * n) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
            // Far ways take longer, but not in proportion. Heights and bends are those of rays.js.
            const fly = here ? 0.35 : 1.05 + Math.pow(angle / Math.PI, 0.7) * 1.9, high = (0.04 + 0.35 * Math.pow(angle / Math.PI, 1.05)) * (1 + chance(12.9898) * 0.16), bend = chance(78.233) * 0.09 * k;
            const across = k < 1e-3 ? [0, 0, 0] : [(from[1] * to[2] - from[2] * to[1]) / k, (from[2] * to[0] - from[0] * to[2]) / k, (from[0] * to[1] - from[1] * to[0]) / k];
            const path = (s) => { const a = k < 1e-3 ? 1 - s : Math.sin((1 - s) * angle) / k, b = k < 1e-3 ? s : Math.sin(s * angle) / k, up = Math.sin(Math.PI * s), v = [0, 1, 2].map((i) => a * from[i] + b * to[i] + across[i] * bend * up), l = (1.002 + high * Math.pow(Math.max(0, up), 0.86)) / Math.hypot(...v); return v.map((x) => x * l); };
            // Without motion the ray is shown at once as a whole, already landed.
            fired.push({ from, to, band, fly, start: still ? time - fly * 1.2 : time + delay, path, way: here ? null : Array.from({ length: STEPS + 1 }, (_, i) => path(i / STEPS)) });
            if (fired.length > RAYS) fired.shift();
            dirty = true;
            return fly;
        },
        clear() { fired.length = 0; dirty = true; },
        places(from, to) { const put = (list) => list.map((p) => ({ count: p.count, at: onGlobe(p.lon, p.lat) })); sources = put(from); stations = put(to); dirty = true; },
        hours(list) { ring.hours(list); dirty = true; },
        clock(t) { ring.turn(t); dirty = true; },
        spot(lon, lat) { if (!cam) return [0, 0, 0]; const [, my, mz] = cam.middle, [x, y, z, a, b] = cam.see(...world()(onGlobe(lon, lat))), vx = -a, vy = -b, vz = cam.dist - z; return [x, y, (a * vx + (b - my) * vy + (z - mz) * vz) / Math.hypot(vx, vy, vz)]; },
        drag(lon, lat) { view.lon = wrap(view.lon + lon); view.lat = Math.max(-68, Math.min(68, view.lat + lat)); dirty = true; },
        hold() { held = true; speed.lon = speed.lat = 0; },
        release(lon = 0, lat = 0) { held = false; speed.lon = still ? 0 : lon; speed.lat = still ? 0 : lat; turning = 0; dirty = true; },
        spin(on) { spin = on && !still; dirty = true; },
        zoom(k) { view.zoom = Math.max(ZOOM[0], Math.min(ZOOM[1], k)); settle = still ? 0 : 0.15; dirty = true; return view.zoom; },
        ZOOM,
        touch() { dirty = true; },
        detail: () => detail,
        /** Milliseconds one picture takes. */
        cost: () => cost,
        async finer() {},
        /** One step. When the Earth itself takes too long it gets coarser. When the browser cannot follow,
            it first gets fewer pixels, then every second picture is left out: an even rhythm looks smoother than an uneven faster one.
            After a while it tries the full rhythm again, each time a little later. */
        frame(seconds, watch = true) {
            if (gone || !w) return;
            if (still) { if (dirty) { dirty = false; pose(0); draw(); } return; }
            owed += seconds;
            // How often the browser asks for a picture, on average over about a second.
            pace += (Math.min(seconds, 0.1) - pace) * 0.03; since += seconds;
            if (calm) { if (since > wait && pace < 0.019) { calm = false; since = 0; wait = Math.min(60, wait * 2); } skip = calm && !skip; if (skip) return; }
            const begun = performance.now();
            pose(Math.min(owed, 0.1)); owed = 0; draw();
            const ms = performance.now() - begun;
            cost += (ms - cost) * 0.08;
            if (!watch) return;
            if (cost > 12 && detail > 0.6) { detail *= 0.8; cost = 6; } else if (!calm && since > 2 && pace > 0.026) { since = 0; if (ratio > 1.05) { coarse = true; pace = 0.02; fit(); } else calm = true; }
        },
        dispose() { gone = true; canvas.width = canvas.height = 0; },
    };
    return all;
}
