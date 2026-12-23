// Runs beside the page, so moving the cloth never holds up a scroll or a key press.
// First message: the packed file. It answers with the four sheets, the cover at rest
// and the light on the floor. Then each { dt } answers with the cover's next position.

import { COVER, createCloth, createPile, GRID, GROUND, normals, refine, SIZES, SOLID, unpack } from "./cloth.js";

const FINE = 2, WIDTH = 14, made = {};

/** Points, normals, thread direction, place on the sheet, shadows and sheet number, side by side. */
function weave(out, p, m, shade, number) {
    const nor = normals(p, m, made[m] ??= new Float32Array(m * m * 3));
    for (let j = 0, i = 0, o = 0; j < m; j++) for (let k = 0; k < m; k++, i++, o += WIDTH) {
        const a = i * 3, l = a - (k ? 3 : 0), r = a + (k < m - 1 ? 3 : 0);
        out[o] = p[a]; out[o + 1] = p[a + 1]; out[o + 2] = p[a + 2];
        out[o + 3] = nor[a]; out[o + 4] = nor[a + 1]; out[o + 5] = nor[a + 2];
        out[o + 6] = p[r] - p[l]; out[o + 7] = p[r + 1] - p[l + 1]; out[o + 8] = p[r + 2] - p[l + 2];
        out[o + 9] = k / (m - 1); out[o + 10] = j / (m - 1);
        out[o + 11] = shade[i * 2]; out[o + 12] = shade[i * 2 + 1]; out[o + 13] = number;
    }
    return out;
}

const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
let fabric, fallen, shade, at, m, grab = [], veil;

async function open(file) {
    const bytes = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    const pile = createPile(), fine = (GRID - 1) * FINE + 1, sheets = [];
    for (let k = 0; k < 4; k++) {
        const s = unpack(bytes, k * GRID * GRID * 8, GRID);
        pile.add(s.at, GRID);
        sheets.push(weave(new Float32Array(fine * fine * WIDTH), refine(s.at, GRID, 3, FINE), fine, refine(s.shade, GRID, 2, FINE), k));
    }
    const c = unpack(bytes, 4 * GRID * GRID * 8, COVER), end = 4 * GRID * GRID * 8 + COVER * COVER * 8;
    fallen = c.at;
    shade = refine(c.shade, COVER, 2, FINE);
    m = (COVER - 1) * FINE + 1;
    at = new Float32Array(m * m * 3);
    fabric = createCloth({ n: COVER, size: SIZES[4], solids: [SOLID.stand, SOLID.body, SOLID.bow, SOLID.floor], grip: 0.12, thick: 0.022, extra: (p, i, push) => pile.touch(p, i, push, 0.02), place: () => [0, 0, 0] });
    put(0);
    veil = { on: true, phase: "rest", t: 0, show: 0 };
    const cover = look(new Float32Array(m * m * WIDTH)), ground = bytes.slice(end, end + GROUND * GROUND * 2);
    postMessage({ sheets, fine, cover, coverFine: m, ground }, [...sheets.map((s) => s.buffer), cover.buffer, ground.buffer]);
}
const look = (out) => weave(out, refine(fabric.p, COVER, 3, FINE, at), m, shade, 4);

function put(lift) {
    const p = fallen.slice();
    for (let i = 1; i < p.length; i += 3) p[i] += lift;
    fabric.reset(p);
    grab = [];
}
/** Two fingers take the cover at the top of the shackle. */
function take() {
    const p = fabric.p, high = (i) => p[i + 1] - Math.abs(p[i] - 0.1) * 0.3; let best = 0;
    for (let i = 0; i < p.length; i += 3) if (high(i) > high(best)) best = i;
    for (let i = 0; i < p.length; i += 3) if (Math.hypot(p[i] - p[best], p[i + 1] - p[best + 1], p[i + 2] - p[best + 2]) < 0.1) { grab.push([i, p[i], p[i + 1], p[i + 2]]); fabric.held[i / 3] = 1; }
}
function move(dt) {
    veil.t += dt;
    if (veil.phase === "rest") {
        if (veil.t < 1.25) return false;
        Object.assign(veil, { phase: "pull", t: 0 }); take();
    }
    if (veil.phase === "fall") {
        veil.show = Math.max(0, 1 - veil.t / 0.8);
        if (veil.t > 1.9) { Object.assign(veil, { phase: "pull", t: 0 }); take(); }
    }
    if (veil.phase === "pull") {
        veil.show = ease(veil.t / 0.5);
        const k = veil.t / 1.6, up = 3.7 * k * k * (1.6 - 0.6 * k), over = 0.9 * k * k;
        for (const [i, x, y, z] of grab) { fabric.p[i] = x + over; fabric.p[i + 1] = y + up; fabric.p[i + 2] = z - over * 0.35; }
        if (veil.t > 1.9) { veil.on = false; return false; }
    }
    fabric.step(Math.min(dt, 1 / 40), 8, { drag: veil.phase === "fall" ? 1.6 : 0.9 });
    return true;
}

onmessage = ({ data }) => {
    if (data.file) { open(data.file).catch((e) => postMessage({ error: String(e) })); return; }
    if (data.cover) { put(1.75); Object.assign(veil, { on: true, phase: "fall", t: 0, show: 1 }); return; }
    const moved = move(data.dt);
    if (moved) look(data.room);
    postMessage({ room: data.room, moved, on: veil.on, phase: veil.phase, show: veil.show }, [data.room.buffer]);
};
