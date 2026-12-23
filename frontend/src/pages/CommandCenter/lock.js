// The machined lock as a mesh: a body turned from plates with grooves between them,
// one of them lit, a dial with a knurled rim, four screws and a round shackle.
// Each point: place, normal, part.

import { LOCK } from "./cloth.js";

export const PART = { body: 0, shackle: 1, light: 2, rim: 3, dial: 4, screw: 5, rubber: 6 };
export const DIAL = { y: 0.496, r: 0.122 };

export function buildLock() {
    const { w, d, h, round, leg, tube, top } = LOCK, data = [], index = [];
    const at = () => data.length / 7;
    /** Joins the last rows × cols points to a surface. */
    const grid = (rows, cols, wrap) => { const s = at() - rows * cols; for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - (wrap ? 0 : 1); i++) { const a = s + j * cols + i, b = s + j * cols + ((i + 1) % cols), c = a + cols, e = b + cols; index.push(a, c, b, b, c, e); } };

    // ── Body ──
    // The outline seen from above, with its normals.
    const ring = [], corner = 16;
    for (let c = 0; c < 4; c++) for (let i = 0; i <= corner; i++) {
        const t = ((c + i / corner) * Math.PI) / 2, sx = c === 0 || c === 3 ? 1 : -1, sz = c < 2 ? 1 : -1;
        ring.push([sx * (w - round) + Math.cos(t) * round, sz * (d - round) + Math.sin(t) * round, Math.cos(t), Math.sin(t)]);
    }
    // The side from bottom to top: height, how far in, the slope of the normal, part.
    const side = [], arc = (y, r, from, to, inset = 0) => { for (let i = 0; i <= 5; i++) { const t = from + ((to - from) * i) / 5; side.push([y + Math.sin(t) * r, inset + r - Math.cos(t) * r, Math.sin(t), PART.body]); } };
    const groove = (y, high, deep, part) => {
        const e = 0.006;
        arc(y - high / 2 - e, e, 0, Math.PI / 2);
        side.push([y - high / 2, deep, 1, PART.body], [y - high / 2, deep, 0, part], [y + high / 2, deep, 0, part], [y + high / 2, deep, -1, PART.body]);
        arc(y + high / 2 + e, e, -Math.PI / 2, 0);
    };
    /** Two narrow flats instead of a round edge, as a mill leaves it. */
    const chamfer = (y, c, up) => { const s = up ? 1 : -1, q = Math.SQRT1_2; const rows = [[y - s * c, 0, 0], [y - s * c, 0, s * q], [y, c, s * q], [y, c, s]]; for (const [a, b, n] of up ? rows : rows.reverse()) side.push([a, b, n, PART.body]); };
    chamfer(0, 0.022, false);
    groove(0.052, 0.006, 0.014, PART.body);
    groove(0.118, 0.010, 0.022, PART.body);
    groove(0.195, 0.026, 0.034, PART.light);
    groove(0.272, 0.010, 0.022, PART.body);
    groove(0.664, 0.008, 0.018, PART.body);
    chamfer(h, 0.026, true);
    for (const [y, inset, up, part] of side) for (const [x, z, nx, nz] of ring) {
        const f = Math.sqrt(Math.max(0, 1 - up * up));
        data.push(x - nx * inset, y, z - nz * inset, nx * f, up, nz * f, part);
    }
    grid(side.length, ring.length, true);
    // The lid: a rim, a step down, and the plate.
    const lid = [[0.026, 0, 1], [0.052, 0, 1], [0.052, 0, 0], [0.056, -0.008, 0], [0.056, -0.008, 1]];
    for (const [inset, low, up] of lid) for (const [x, z, nx, nz] of ring) data.push(x - nx * inset, h + low, z - nz * inset, up ? 0 : -nx, up, up ? 0 : -nz, PART.body);
    grid(lid.length, ring.length, true);
    const last = at() - ring.length, mid = at();
    data.push(0, h - 0.008, 0, 0, 1, 0, PART.body);
    for (let i = 0; i < ring.length; i++) index.push(mid, last + ((i + 1) % ring.length), last + i);

    // ── Things turned on a lathe: rows of [radius, height, normal out, normal up] ──
    const lathe = (rows, n, part, put, wave = () => 0) => {
        for (const [r, up, no, nu] of rows) for (let i = 0; i < n; i++) {
            const t = (i / n) * Math.PI * 2, l = Math.hypot(no, nu) || 1;
            data.push(...put(Math.cos(t), Math.sin(t), r + wave(i, r), up, no / l, nu / l), part);
        }
        grid(rows.length, n, true);
    };
    const front = (x, y, z) => (c, s, r, up, no, nu) => [x + c * r, y + s * r, z + up, c * no, s * no, nu];
    const upright = (x, y, z) => (c, s, r, up, no, nu) => [x + c * r, y + up, z - s * r, c * no, nu, -s * no];

    const { r: R, y: Y } = DIAL, teeth = 84;
    // A plate the dial sits in, the knurled rim, and the sunken face.
    lathe([[R + 0.026, 0, 1, 0], [R + 0.026, 0.004, 1, 0], [R + 0.022, 0.007, 1, 1], [R + 0.022, 0.007, 0, 1], [R + 0.008, 0.007, 0, 1]], 96, PART.body, front(0, Y, d));
    lathe([[R + 0.006, 0.004, 1, 0], [R + 0.006, 0.026, 1, 0]], teeth * 4, PART.rim, front(0, Y, d), (i) => (i % 4 < 2 ? 0 : -0.0055));
    lathe([[R + 0.004, 0.026, 1, 1], [R - 0.004, 0.033, 1, 1], [R - 0.004, 0.033, 0, 1], [R - 0.016, 0.033, 0, 1], [R - 0.016, 0.033, -1, 0.4], [R - 0.021, 0.020, -1, 0.4]], 160, PART.rim, front(0, Y, d));
    lathe([[R - 0.019, 0.020, 0, 1], [R * 0.6, 0.020, 0, 1], [0.0005, 0.020, 0, 1]], 96, PART.dial, front(0, Y, d));

    // Cap screws with a hexagonal socket.
    const hex = (r) => (i, n) => { const a = (((i / n) * 360 + 30) % 60) - 30; return (r * Math.cos(Math.PI / 6)) / Math.cos((a * Math.PI) / 180); };
    for (const x of [-0.228, 0.228]) for (const y of [0.612, 0.330]) {
        const n = 48, put = front(x, y, d), socket = hex(0.0125);
        lathe([[0.030, 0.0005, 0, 1], [0.0245, 0.0005, 0, 1]], n, PART.rubber, put);
        lathe([[0.024, 0, 1, 0], [0.024, 0.006, 1, 0], [0.021, 0.010, 1, 1], [0.021, 0.010, 0, 1]], n, PART.screw, put);
        for (const [up, no, nu] of [[0.010, 0, 1], [0.010, -1, 0], [0.001, -1, 0], [0.001, 0, 1]]) for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; data.push(...put(Math.cos(t), Math.sin(t), socket(i, n), up, no, nu), up < 0.005 ? PART.rubber : PART.screw); }
        const s = at() - 4 * n;
        for (let i = 0; i < n; i++) { const j = (i + 1) % n; index.push(s - n + i, s + i, s - n + j, s - n + j, s + i, s + j, s + n + i, s + 2 * n + i, s + n + j, s + n + j, s + 2 * n + i, s + 2 * n + j); }
        const c = at();
        data.push(x, y, d + 0.001, 0, 0, 1, PART.rubber);
        for (let i = 0; i < n; i++) index.push(c, s + 3 * n + i, s + 3 * n + ((i + 1) % n));
    }

    // ── Shackle ──
    const path = [], bend = 56;
    for (const y of [h - 0.12, h, top - 0.05]) path.push([-leg, y, 0, 1]);
    for (let i = 0; i <= bend; i++) { const t = Math.PI - (Math.PI * i) / bend; path.push([Math.cos(t) * leg, top + Math.sin(t) * leg, Math.sin(t), -Math.cos(t)]); }
    for (const y of [top - 0.05, h, h - 0.12]) path.push([leg, y, 0, -1]);
    const around = 36;
    for (const [x, y, tx, ty] of path) for (let i = 0; i < around; i++) {
        const t = (i / around) * Math.PI * 2, nx = ty * Math.cos(t), ny = -tx * Math.cos(t), nz = Math.sin(t);
        data.push(x + nx * tube, y + ny * tube, nz * tube, nx, ny, nz, PART.shackle);
    }
    grid(path.length, around, true);
    // Where each leg enters: a steel collar and a rubber seal.
    for (const x of [-leg, leg]) {
        lathe([[0.100, -0.008, 1, 0], [0.100, 0.006, 1, 0], [0.094, 0.012, 1, 1], [0.094, 0.012, 0, 1], [0.078, 0.012, 0, 1], [0.078, 0.012, -1, 0], [0.078, 0.002, -1, 0]], 64, PART.screw, upright(x, h, 0));
        lathe([[0.078, 0.004, 0, 1], [0.072, 0.014, 1, 1], [0.066, 0.016, 0, 1], [0.060, 0.012, -1, 1], [0.058, 0.0, -1, 0]], 48, PART.rubber, upright(x, h, 0));
    }
    return { data: Float32Array.from(data), index: Uint16Array.from(index) };
}
