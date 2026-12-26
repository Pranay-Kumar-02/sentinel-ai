// The Earth without a graphics chip. The lit map of the whole Earth is worked out once a minute, in
// slices; each frame then only looks up, for every point of the disc, which place of the map is there.

const RAD = Math.PI / 180;
export const W = 2048, H = 1024;
const step = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const table = (n, f) => Float32Array.from({ length: n }, (_, i) => f(i / (n - 1)));
/** The site's film curve, from light to a screen value of 0 to 255. */
const shown = table(4096, (x) => { const c = x * 4 * 1.25; return 255 * Math.pow(Math.max(0, Math.min(1, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14))), 1 / 2.2); });
const ink = (c) => shown[c <= 0 ? 0 : c >= 4 ? 4095 : (c * 1023.75) | 0];

export const onGlobe = (lon, lat) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];

/** The maps packed into two arrays: ground colour and cloud, then lamps, slopes and water. day has four numbers a pixel, the others one. */
export function pack({ day, night, clouds, east, north, water }) {
    const n = day.length / 4, a = new Uint8Array(n * 4), b = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) { const j = i * 4; a[j] = day[j]; a[j + 1] = day[j + 1]; a[j + 2] = day[j + 2]; a[j + 3] = clouds[i]; b[j] = night[i]; b[j + 1] = east[i]; b[j + 2] = north[i]; b[j + 3] = water[i]; }
    return { a, b };
}

const linear = table(256, (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)));
const lampA = table(256, (x) => Math.pow(x, 1.25) * 1.5), lampB = table(256, (x) => Math.pow(x, 3.2) * 3.4);

/**
 * Lights the rows from `first` to `last` of the map for a sun over [lon, lat]. The formulas are those of
 * the 3D Earth (CommandCenter/world/earth.js). lines: borders and coasts, 0 to 255. out: one number a pixel.
 */
export function lightRows(out, { a, b }, lines, [sunLon, sunLat], first, last, w = W, h = H) {
    const [sx, sy, sz] = onGlobe(sunLon, sunLat);
    for (let y = first; y < last; y++) {
        const lat = (0.5 - (y + 0.5) / h) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat), wide = 0.5 / Math.max(0.2, cl);
        for (let x = 0; x < w; x++) {
            const lon = ((x + 0.5) / w - 0.5) * 2 * Math.PI, so = Math.sin(lon), co = Math.cos(lon), i = y * w + x, j = i * 4;
            const flat = so * sx + co * sz, up = cl * flat + sl * sy, se = co * sx - so * sz, sn = cl * sy - sl * flat;
            const lx = b[j + 1] / 127.5 - 1.004, ly = b[j + 2] / 127.5 - 1.004;
            const nl = (up - 0.85 * (lx * se + ly * sn)) / Math.sqrt(1 + 0.7225 * (lx * lx + ly * ly)), wet = b[j + 3] / 510;
            let r = linear[a[j]], g = linear[a[j + 1]], u = linear[a[j + 2]];
            const lum = 0.3 * r + 0.6 * g + 0.1 * u;
            r = (lum + (r - lum) * 0.86) * (1 - wet * 0.45); g = (lum + (g - lum) * 0.86) * (1 - wet * 0.28); u = (lum + (u - lum) * 0.86) * (1 - wet * 0.08);
            // The cloud, its shaded side, and its shadow on the ground.
            const cloud = (k) => { const cx = (x + Math.round((se * wide * k * w) / Math.PI) + w) % w, cy = Math.max(0, Math.min(h - 1, y - Math.round((sn * k * h) / Math.PI))); return a[(cy * w + cx) * 4 + 3] / 255; };
            const c0 = a[j + 3] / 255, puff = Math.max(0, Math.min(1, 0.5 + (c0 - cloud(0.0042)) * 1.5)), cover = step(0.04, 0.92, c0) * 0.92;
            const lit = step(-0.42, 0.55, up), dark = 1 - step(-0.16, 0.1, up), tint = step(-0.02, 0.34, up);
            let R = 0, G = 0, B = 0;
            if (up > -0.16) {
                const light = step(-0.1, 0.55, nl) * step(-0.16, 0.05, up) * 3 * (1 - cloud(0.0085) * 0.55), wool = (1.25 + 1.45 * puff) * step(-0.12, 0.5, up);
                // By day the ground is dimmed: the rays must stay readable over deserts and clouds.
                R = 0.3 * (r * light + (wool - r * light) * cover); G = 0.3 * (0.4 + 0.57 * tint) * (g * light + (wool - g * light) * cover); B = 0.3 * (0.17 + 0.75 * tint) * (u * light + (wool - u * light) * cover);
            }
            const slope = 1 + (lx * -0.8 + ly * 0.5) * 1.6, grey = (r * 0.062 + g * 0.118 + u * 0.155) * 0.33 * slope + 0.0027, dim = 0.62 * (0.4 + 0.6 * dark), haze = 0.45 + 1.1 * puff;
            const moon = (own, tone, cloudy) => { const m = grey * tone + (own * slope - grey * tone) * 0.35; return (m + (cloudy * haze - m) * cover) * dim; };
            const town = dark * (1 - cover * 0.78) * 1.15, la = lampA[b[j]] * town, lb = lampB[b[j]] * town, line = (lines ? lines[i] / 255 : 0) * (0.3 + 0.35 * step(-0.1, 0.4, up));
            R += moon(r * 0.062, 0.72, 0.015) + la + lb + 0.014 * lit + 0.09 * line;
            G += moon(g * 0.118, 1.05, 0.027) + la * 0.62 + lb * 0.9 + 0.049 * lit + 0.25 * line;
            B += moon(u * 0.155, 1.2, 0.035) + la * 0.3 + lb * 0.76 + 0.077 * lit + 0.32 * line;
            out[i] = 0xff000000 | (ink(B) << 16) | (ink(G) << 8) | ink(R);
        }
    }
}

/** The camera of the hall. A point [x, y, z] of the room becomes [across, down, how near]; f: pixels for one unit at distance one. */
export function camera(view, w, h, f) {
    const near = 1 - step(0, 1, (view.zoom - 0.62) / 0.38), dist = view.far * view.zoom * (1 + (1 - step(0, 1, view.see)) * 0.16), aim = view.aim * (1 - near), pitch = view.pitch * (1 - near * 0.75);
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cx = w / 2 + (view.sx * w) / 2;
    return { dist, aim, pitch, f, cx, cy: h / 2, middle: [0, -aim * cp, -aim * sp],
        see(x, y, z) { const Y = y - aim, yc = Y * cp - z * sp, zc = Y * sp + z * cp, k = f / (dist - zc); return [cx + x * k, h / 2 - yc * k, zc, x, yc]; } };
}

/** What the points of the disc and of the air round it look at. It holds until the globe is moved closer or resized. */
export function createDisc(cam, scale) {
    const [, my, mz] = cam.middle, f = cam.f * scale, D = cam.dist, far = Math.hypot(my, D - mz), R = f / Math.sqrt(far * far - 1), reach = Math.ceil(R * 1.17), cy = -(f * my) / (D - mz), size = reach * 2, half = reach;
    const at = [], nor = [], rim = [], air = [], airNor = [], airLook = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const px = x - half + 0.5, py = y - half + 0.5;
        if (px * px + py * py > reach * reach) continue;
        const dx = px / f, dy = -(py + cy) / f, l = Math.sqrt(dx * dx + dy * dy + 1), ux = dx / l, uy = dy / l, uz = -1 / l;
        // The line of sight: how close it comes to the middle, and where it meets the ground.
        const t = uy * my + uz * (mz - D), qx = ux * t, qy = uy * t - my, qz = D + uz * t - mz, r2 = qx * qx + qy * qy + qz * qz, r = Math.sqrt(r2), inside = (1 - r) * R;
        if (r2 < 1) {
            const s = t - Math.sqrt(1 - r2), nx = ux * s, ny = uy * s - my, nz = D + uz * s - mz, face = -(nx * ux + ny * uy + nz * uz);
            at.push(y * size + x); nor.push(nx, ny, nz); rim.push(Math.pow(1 - face, 3), Math.min(1, inside + 0.5));
        }
        if (inside < 1) { const h = Math.max(0, r - 1); air.push(y * size + x); airNor.push(qx / r, qy / r, qz / r); airLook.push(Math.exp(-h * 42) * step(0.34, 0.2, h), Math.exp(-h * 130), Math.exp(-h * 13) * step(0.165, 0.03, h), Math.exp(-h * 90)); }
    }
    const n = at.length;
    return { size, half, scale, cy: cy / scale, R: R / scale, n, at: Int32Array.from(at), nor: Float32Array.from(nor), rim: Float32Array.from(rim), air: Int32Array.from(air), airNor: Float32Array.from(airNor), airLook: Float32Array.from(airLook), u: new Float32Array(n), row: new Int32Array(n), part: new Uint8Array(n), tilt: NaN };
}

/** Which place of the map each point of the disc sees, for a globe tipped by `tilt` (radians). Only needed when it is tipped. */
export function aimDisc(disc, tilt, w = W, h = H) {
    if (disc.tilt === tilt) return;
    disc.tilt = tilt;
    const c = Math.cos(tilt), s = Math.sin(tilt), { nor, u, row, part } = disc;
    for (let i = 0; i < disc.n; i++) {
        const x = nor[i * 3], yc = nor[i * 3 + 1], zc = nor[i * 3 + 2], y = yc * c + zc * s, z = zc * c - yc * s;
        u[i] = (Math.atan2(x, z) / (2 * Math.PI) + 0.5) * w - 0.5;
        const v = Math.max(0, Math.min(h - 1.01, (0.5 - Math.asin(Math.max(-1, Math.min(1, y))) / Math.PI) * h - 0.5)), top = v | 0;
        row[i] = top * w; part[i] = (v - top) * 256;
    }
}

const LIT = 256, day = table(LIT, (x) => step(-0.42, 0.55, x * 2 - 1)), dusk = table(LIT, (x) => step(0.3, 0, Math.abs(x * 2 - 1 + 0.02))), high = table(LIT, (x) => { const l = step(-0.5, 0.7, x * 2 - 1); return l * l; }), low = table(LIT, (x) => step(0.35, 0, Math.abs(x * 2 - 1)));

/** Draws the globe that shows `lon` in front into `out` (one number a point). sun: its direction as the viewer sees it. */
export function drawDisc(out, disc, map, lon, sun, w = W) {
    const { at, nor, rim, u, row, part, n, air, airNor, airLook } = disc, [sx, sy, sz] = sun, shift = (((lon / 360) * w) % w + w) % w, wrap = w - 1;
    for (let i = 0; i < air.length; i++) {
        const j = i * 3, k = i * 4, s = ((airNor[j] * sx + airNor[j + 1] * sy + airNor[j + 2] * sz + 1) * 127.5) | 0, hi = high[s], a = airLook[k] * (0.035 + 1.15 * hi), b = airLook[k + 1] * hi * 1.5, c = airLook[k + 2] * hi * 0.3, d = airLook[k + 3] * low[s] * 0.35;
        const r = ink(0.1 * a + 0.65 * b + 0.03 * c + d), g = ink(0.48 * a + 0.88 * b + 0.11 * c + 0.45 * d), B = ink(0.8 * a + b + 0.16 * c + 0.18 * d), most = Math.max(r, g, B, 1), up = 255 / most;
        // Light over the dark: the colour at full strength, and as much of it as there is light.
        out[air[i]] = (most << 24) | ((B * up) << 16) | ((g * up) << 8) | (r * up);
    }
    for (let i = 0; i < n; i++) {
        let x = u[i] + shift;
        if (x >= w) x -= w; else if (x < 0) x += w;
        const x0 = x | 0, fx = ((x - x0) * 256) | 0, x1 = (x0 + 1) & wrap, y0 = row[i], y1 = y0 + w, fy = part[i], p = map[y0 + x0], q = map[y0 + x1], r = map[y1 + x0], s = map[y1 + x1];
        const rb0 = ((p & 0xff00ff) * (256 - fx) + (q & 0xff00ff) * fx) >>> 8 & 0xff00ff, rb1 = ((r & 0xff00ff) * (256 - fx) + (s & 0xff00ff) * fx) >>> 8 & 0xff00ff, g0 = (((p >> 8) & 255) * (256 - fx) + ((q >> 8) & 255) * fx) >> 8, g1 = (((r >> 8) & 255) * (256 - fx) + ((s >> 8) & 255) * fx) >> 8;
        const rb = (rb0 * (256 - fy) + rb1 * fy) >>> 8 & 0xff00ff, g = (g0 * (256 - fy) + g1 * fy) >> 8, a = rim[i * 2];
        if (a < 0.004) { out[at[i]] = 0xff000000 | rb | (g << 8); continue; }
        // Towards the edge the air gets thicker, blue by day and red where the sun is low.
        const j = i * 3, l = ((nor[j] * sx + nor[j + 1] * sy + nor[j + 2] * sz + 1) * 127.5) | 0, d = day[l], e = dusk[l] * 0.42, keep = 1 - a * 0.42, lift = a * 235;
        let R = (rb & 255) * keep + lift * (0.06 + 0.26 * d + e), G = g * keep + lift * (0.13 + 0.62 * d + e * 0.4), B = (rb >> 16) * keep + lift * (0.17 + 0.76 * d + e * 0.1);
        const cover = rim[i * 2 + 1];
        if (cover < 1) { const o = out[at[i]], k = (1 - cover) * ((o >>> 24) / 255); R = R * cover + (o & 255) * k; G = G * cover + ((o >> 8) & 255) * k; B = B * cover + ((o >> 16) & 255) * k; }
        out[at[i]] = 0xff000000 | (Math.min(255, B) << 16) | (Math.min(255, G) << 8) | Math.min(255, R);
    }
}
