// Real cloth: a grid of points held together by threads that may not stretch, with
// gravity, friction and solid things to fall on. Position based dynamics with many
// small steps (Müller, Macklin: "Small Steps in Physics Simulation", 2019).
// Used live for the cover, and by art/drape.mjs to drape the sheets under the lock.

/** The height of the floor. The top of the stand is 0. */
export const FLOOR = -1.25;
export const LOCK = { w: 0.43, d: 0.25, h: 0.74, round: 0.15, leg: 0.25, tube: 0.058, top: 0.99 };

const N = new Float64Array(3), FAR = 9;
// Math.hypot guards against overflow and is many times slower than this.
const len2 = (x, y) => Math.sqrt(x * x + y * y), len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/** The round stand, soft like a cushion: its top is at height 0 and its radius is 0.8. Returns the distance, leaves the normal in N. */
function stand(x, y, z) {
    if (y > 0.05 || x * x + z * z > 0.75) return FAR;
    const r = len2(x, z) || 1e-6, e = 0.27, qr = r - (0.8 - e), qy = y + e;
    const a = Math.max(qr, 0), b = Math.max(qy, 0), l = len2(a, b);
    if (l > 1e-6) { N[0] = (x / r) * (a / l); N[1] = b / l; N[2] = (z / r) * (a / l); return l - e; }
    if (qr > qy) { N[0] = x / r; N[1] = 0; N[2] = z / r; return qr - e; }
    N[0] = 0; N[1] = 1; N[2] = 0;
    return qy - e;
}
function body(x, y, z) {
    if (y > LOCK.h + 0.05 || x > LOCK.w + 0.05 || x < -LOCK.w - 0.05 || z > LOCK.d + 0.05 || z < -LOCK.d - 0.05) return FAR;
    const { w, d, h, round } = LOCK, e = 0.06;
    // The footprint has large corners; top and bottom have a small one.
    const ax = Math.abs(x) - (w - round), az = Math.abs(z) - (d - round), px = Math.max(ax, 0), pz = Math.max(az, 0);
    const pl = len2(px, pz), flat = pl + Math.min(Math.max(ax, az), 0) - round;
    const nx = pl > 1e-6 ? (px / pl) * Math.sign(x) : ax > az ? Math.sign(x) : 0, nz = pl > 1e-6 ? (pz / pl) * Math.sign(z) : ax > az ? 0 : Math.sign(z);
    const qs = flat + e, qy = Math.abs(y - h / 2) - (h / 2 - e), sy = Math.sign(y - h / 2);
    const a = Math.max(qs, 0), b = Math.max(qy, 0), l = len2(a, b);
    if (l > 1e-6) { N[0] = nx * (a / l); N[1] = sy * (b / l); N[2] = nz * (a / l); return l - e; }
    if (qs > qy) { N[0] = nx; N[1] = 0; N[2] = nz; return qs - e; }
    N[0] = 0; N[1] = sy; N[2] = 0;
    return qy - e;
}
function shackle(x, y, z) {
    if (y < LOCK.h - 0.05 || z > 0.12 || z < -0.12) return FAR;
    const { leg, tube, top, h } = LOCK;
    let cx, cy;
    if (y > top) { const l = len2(x, y - top) || 1e-6; cx = (x / l) * leg; cy = top + ((y - top) / l) * leg; }
    else { cx = x < 0 ? -leg : leg; cy = Math.max(y, h - 0.1); }
    const dx = x - cx, dy = y - cy, l = len3(dx, dy, z) || 1e-6;
    N[0] = dx / l; N[1] = dy / l; N[2] = z / l;
    return l - tube;
}
/** The shackle with its opening closed. Thin cloth thrown over the bow would slip past it. */
function bow(x, y, z) {
    const { leg, tube, top, h } = LOCK, r = leg + tube;
    if (y < h - 0.05 || z > 0.14 || z < -0.14 || x > r + 0.1 || x < -r - 0.1) return FAR;
    const up = Math.max(y - top, 0), l = len2(x, up) || 1e-6, side = l - r, face = Math.abs(z) - tube * 1.2;
    if (side > face) { N[0] = x / l; N[1] = up / l; N[2] = 0; return side; }
    N[0] = 0; N[1] = 0; N[2] = z < 0 ? -1 : 1;
    return face;
}
function floor(x, y) { N[0] = 0; N[1] = 1; N[2] = 0; return y - FLOOR; }
export const SOLID = { stand, body, shackle, bow, floor };

/**
 * n × n points on a square of the given size. place(u, v) gives the first position,
 * solids is a list of distance functions, extra(p, q, i) may push a point as well.
 */
export function createCloth({ n, size, place, solids, thick = 0.014, grip = 0.35, soft = 1, extra }) {
    const count = n * n, free = new Float32Array(count * 3).fill(1), p = new Float32Array(count * 3), q = new Float32Array(count * 3), v = new Float32Array(count * 3), held = new Uint8Array(count);
    const gap = size / (n - 1), A = [], B = [], L = [], C = [];
    for (let j = 0, i = 0; j < n; j++) for (let k = 0; k < n; k++, i++) p.set(place(k / (n - 1) - 0.5, j / (n - 1) - 0.5), i * 3);
    const tie = (k, j, dk, dj, c) => {
        if (k + dk < 0 || k + dk >= n || j + dj >= n) return;
        A.push((j * n + k) * 3); B.push(((j + dj) * n + k + dk) * 3); L.push(gap * len2(dk, dj)); C.push(c);
    };
    // Threads, then the slant between them, then every second point, which resists folding.
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { tie(k, j, 1, 0, 0); tie(k, j, 0, 1, 0); }
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { tie(k, j, 1, 1, 2e-6 * soft); tie(k, j, -1, 1, 2e-6 * soft); }
    for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) { tie(k, j, 2, 0, 2e-4 * soft); tie(k, j, 0, 2, 2e-4 * soft); tie(k, j, 4, 0, 2.5e-3 * soft); tie(k, j, 0, 4, 2.5e-3 * soft); }
    const a = Int32Array.from(A), b = Int32Array.from(B), len = Float32Array.from(L), com = Float32Array.from(C);

    function step(dt, times, { gravity = -9.8, drag = 0.6 } = {}) {
        if (!(dt > 0)) return;
        // One weight for every value, so the loop below needs no lookup by point.
        for (let m = 0; m < count; m++) free[m * 3] = held[m] ? 0 : 1;
        const h = dt / times, hh = 1 / (h * h), keep = Math.max(0, 1 - drag * h);
        for (let s = 0; s < times; s++) {
            for (let i = 0, m = 0; m < count; m++, i += 3) {
                if (held[m]) continue;
                v[i + 1] += gravity * h;
                q[i] = p[i]; q[i + 1] = p[i + 1]; q[i + 2] = p[i + 2];
                p[i] += v[i] * h; p[i + 1] += v[i + 1] * h; p[i + 2] += v[i + 2] * h;
            }
            for (let e = 0; e < a.length; e++) {
                const i = a[e], j = b[e], wi = free[i], wj = free[j], w = wi + wj;
                if (!w) continue;
                const x = p[i] - p[j], y = p[i + 1] - p[j + 1], z = p[i + 2] - p[j + 2], l = Math.sqrt(x * x + y * y + z * z);
                if (l < 1e-9) continue;
                const k = (len[e] - l) / (l * (w + com[e] * hh));
                p[i] += x * k * wi; p[i + 1] += y * k * wi; p[i + 2] += z * k * wi;
                p[j] -= x * k * wj; p[j + 1] -= y * k * wj; p[j + 2] -= z * k * wj;
            }
            for (let i = 0, m = 0; m < count; m++, i += 3) {
                if (held[m]) continue;
                for (let f = 0; f < solids.length; f++) {
                    const d = solids[f](p[i], p[i + 1], p[i + 2]) - thick;
                    if (d < 0) touch(i, d);
                }
                if (extra) extra(p, i, (d, x, y, z) => { N[0] = x; N[1] = y; N[2] = z; touch(i, d); });
                v[i] = ((p[i] - q[i]) / h) * keep; v[i + 1] = ((p[i + 1] - q[i + 1]) / h) * keep; v[i + 2] = ((p[i + 2] - q[i + 2]) / h) * keep;
            }
        }
    }
    /** Moves a point out of a solid and lets friction hold it there. */
    function touch(i, d) {
        p[i] -= N[0] * d; p[i + 1] -= N[1] * d; p[i + 2] -= N[2] * d;
        const x = p[i] - q[i], y = p[i + 1] - q[i + 1], z = p[i + 2] - q[i + 2], o = x * N[0] + y * N[1] + z * N[2];
        p[i] -= (x - N[0] * o) * grip; p[i + 1] -= (y - N[1] * o) * grip; p[i + 2] -= (z - N[2] * o) * grip;
    }
    return { n, p, v, held, step, reset(from) { p.set(from); q.set(from); v.fill(0); held.fill(0); } };
}

/** Rounds a grid of points up to k times as many, along smooth curves (Catmull-Rom). */
export function refine(src, n, width, k, out) {
    const m = (n - 1) * k + 1, mid = new Float32Array(m * n * width), w = [];
    out ??= new Float32Array(m * m * width);
    for (let s = 0; s < k; s++) { const t = s / k, t2 = t * t, t3 = t2 * t; w.push([(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2]); }
    const line = (from, a, da, to, b, db) => {
        for (let i = 0; i < m; i++) {
            const c = Math.min((i / k) | 0, n - 1), [w0, w1, w2, w3] = w[i % k];
            const i0 = a + Math.max(c - 1, 0) * da, i1 = a + c * da, i2 = a + Math.min(c + 1, n - 1) * da, i3 = a + Math.min(c + 2, n - 1) * da;
            for (let e = 0; e < width; e++) to[b + i * db + e] = from[i0 + e] * w0 + from[i1 + e] * w1 + from[i2 + e] * w2 + from[i3 + e] * w3;
        }
    };
    for (let j = 0; j < n; j++) line(src, j * n * width, width, mid, j * m * width, width);
    for (let i = 0; i < m; i++) line(mid, i * width, m * width, out, i * width, m * width);
    return out;
}

/** Normals of a grid of points, from its neighbours. */
export function normals(p, m, out = new Float32Array(m * m * 3)) {
    for (let j = 0, i = 0; j < m; j++) for (let k = 0; k < m; k++, i += 3) {
        const l = i - (k ? 3 : 0), r = i + (k < m - 1 ? 3 : 0), u = i - (j ? m * 3 : 0), d = i + (j < m - 1 ? m * 3 : 0);
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2];
        const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
        out[i] = x * s; out[i + 1] = y * s; out[i + 2] = z * s;
    }
    return out;
}

/**
 * What the sheets already lying there take up: their height on top of the stand and
 * on the floor, and beside the stand their distance from its axis. A sheet above
 * rests on this, which is much cheaper than testing cloth against cloth.
 */
export function createPile() {
    const TOP = 160, SPAN = 1.0, ROUND = 360, DOWN = 100, LOW = -FLOOR, WIDE = 200, FAR_OUT = 2.6;
    const height = new Float32Array(TOP * TOP).fill(-9), reach = new Float32Array(ROUND * DOWN), ground = new Float32Array(WIDE * WIDE).fill(-9);
    const lift = (map, i, v) => { if (v > map[i]) map[i] = v; };
    const cell = (v, span, n) => ((v / span + 1) / 2) * (n - 1);
    const turn = (x, z) => ((Math.atan2(z, x) / (2 * Math.PI) + 1) * ROUND) % ROUND;
    /** Rounds a map off, leaving the cells without cloth alone. */
    function smooth(map, w, h, wrap, empty) {
        for (let pass = 0; pass < 4; pass++) {
            const old = map.slice();
            for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
                if (!(old[j * w + i] > empty)) continue;
                let sum = 0, n = 0;
                for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const x = wrap ? (i + a + w) % w : i + a, y = j + b; if (x < 0 || x >= w || y < 0 || y >= h) continue; const v = old[y * w + x]; if (v > empty) { sum += v; n++; } }
                map[j * w + i] = sum / n;
            }
        }
    }
    /** Between four cells, or the nearest one at the end of the cloth. */
    function read(map, w, h, x, y, wrap, empty) {
        const i = Math.floor(x), j = Math.max(0, Math.min(Math.floor(y), h - 2)), fx = x - i, fy = y - j, i2 = wrap ? (i + 1) % w : Math.min(i + 1, w - 1), a = map[j * w + i], b = map[j * w + i2], c = map[(j + 1) * w + i], d = map[(j + 1) * w + i2];
        if (!(a > empty && b > empty && c > empty && d > empty)) return fy > 0.5 ? (fx > 0.5 ? d : c) : fx > 0.5 ? b : a;
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
    return {
        add(p, n) {
            const m = (n - 1) * 4 + 1, f = refine(p, n, 3, 4);
            for (let i = 0; i < m * m * 3; i += 3) {
                const x = f[i], y = f[i + 1], z = f[i + 2], r = len2(x, z);
                if (y > -0.30 && Math.abs(x) < SPAN && Math.abs(z) < SPAN) lift(height, Math.round(cell(z, SPAN, TOP)) * TOP + Math.round(cell(x, SPAN, TOP)), y);
                if (r > 0.5 && y < -0.02 && y > FLOOR + 0.1) { const a = Math.round(turn(x, z)) % ROUND, d = Math.min(DOWN - 1, Math.round((-y / LOW) * (DOWN - 1))); for (let o = -1; o <= 1; o++) lift(reach, d * ROUND + ((a + o + ROUND) % ROUND), r); }
                if (y < FLOOR + 0.22 && r > 0.8 && Math.abs(x) < FAR_OUT && Math.abs(z) < FAR_OUT) lift(ground, Math.round(cell(z, FAR_OUT, WIDE)) * WIDE + Math.round(cell(x, FAR_OUT, WIDE)), y);
            }
            smooth(height, TOP, TOP, false, -5);
            smooth(reach, ROUND, DOWN, true, 0.3);
            smooth(ground, WIDE, WIDE, false, -5);
        },
        /** Pushes point i of p out of the pile; push(depth, normal x, y, z). */
        touch(p, i, push, e = 0.014) {
            const x = p[i], y = p[i + 1], z = p[i + 2];
            if (y > 0.2) return;
            const r = len2(x, z) || 1e-6;
            let up = 0, out = 0;
            if (r < 0.95 && y > -0.30) up = y - read(height, TOP, TOP, cell(x, SPAN, TOP), cell(z, SPAN, TOP), false, -5) - e;
            if (y < -0.04 && y > FLOOR + 0.08) out = r - read(reach, ROUND, DOWN, turn(x, z), (-y / LOW) * (DOWN - 1), true, 0.3) - e;
            // On the rounded shoulder both count: the shorter way out is taken.
            if (up < 0 && up > -0.25 && (out >= 0 || y > -0.04 || up > out)) push(up, 0, 1, 0);
            else if (out < 0 && out > -0.6 && !(up > 0)) push(out, x / r, 0, z / r);
            else if (y < FLOOR + 0.22 && r > 0.8 && r < 2.5) { const d = y - read(ground, WIDE, WIDE, cell(x, FAR_OUT, WIDE), cell(z, FAR_OUT, WIDE), false, -5) - e; if (d < 0 && d > -0.2) push(d, 0, 1, 0); }
        },
    };
}

// ── The file of the draped sheets ──
// Neighbours are nearly equal, so only the differences are kept, and high and low
// bytes apart. Packed with gzip this is about half the size.

const WAYS = 5;
export const SCALE = 12000;

/** at: n × n × 3 places, none further than 2.7 from the next; shade: n × n × 2 bytes. */
export function pack(at, shade, n) {
    const out = new Uint8Array(n * n * 8);
    for (let c = 0; c < WAYS; c++) for (let i = 0; i < n * n; i++) {
        const get = (k) => (c < 3 ? Math.round(at[k * 3 + c] * SCALE) : shade[k * 2 + c - 3]), d = get(i) - (i % n ? get(i - 1) : i ? get(i - n) : 0);
        if (c < 3) { const z = (d << 1) ^ (d >> 31); out[c * 2 * n * n + i] = z & 255; out[(c * 2 + 1) * n * n + i] = (z >> 8) & 255; } else out[(c + 3) * n * n + i] = d & 255;
    }
    return out;
}
export function unpack(bytes, from, n) {
    const at = new Float32Array(n * n * 3), shade = new Float32Array(n * n * 2), N2 = n * n;
    for (let c = 0; c < WAYS; c++) {
        const v = new Int32Array(N2);
        for (let i = 0; i < N2; i++) {
            const before = i % n ? v[i - 1] : i ? v[i - n] : 0;
            if (c < 3) { const z = bytes[from + c * 2 * N2 + i] | (bytes[from + (c * 2 + 1) * N2 + i] << 8); v[i] = before + ((z >>> 1) ^ -(z & 1)); at[i * 3 + c] = v[i] / SCALE; } else { v[i] = (before + bytes[from + (c + 3) * N2 + i]) & 255; shade[i * 2 + c - 3] = v[i] / 255; }
        }
    }
    return { at, shade };
}

/** What the file holds. The cover comes last, then the light on the floor. */
export const GRID = 96, COVER = 48, GROUND = 64, REACH = 2.6;
export const SIZES = [3.40, 2.98, 2.56, 2.14, 2.72];
