// The lock, built the way it would be machined: flat layers, one behind the other,
// that slide apart along the axis. Every layer has a hole in the middle, because at
// the end the camera flies through all of them.
//
// Front is +z. The bottom is at height 0, the axis at AXIS, the shackle at z = 0.

import {
    BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, Curve, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, Path, RingGeometry,
    Shape, ShapeGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { LOCK } from "../cloth";

export const AXIS = 0.42;
const { w: W, h: H, leg: LEG, tube: TUBE, top: TOP } = LOCK, MID = H / 2, TAU = Math.PI * 2;
const BOLTS = [[-0.342, 0.105], [0.342, 0.105], [-0.342, 0.635], [0.342, 0.635]];

// ── Outlines ──
const box = (path, x, y, w, h, r) => { path.moveTo(x - w + r, y - h); path.lineTo(x + w - r, y - h); path.absarc(x + w - r, y - h + r, r, -Math.PI / 2, 0); path.lineTo(x + w, y + h - r); path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); path.lineTo(x - w + r, y + h); path.absarc(x - w + r, y + h - r, r, Math.PI / 2, Math.PI); path.lineTo(x - w, y - h + r); path.absarc(x - w + r, y - h + r, r, Math.PI, Math.PI * 1.5); return path; };
const slab = (inset = 0) => box(new Shape(), 0, MID, W - inset, MID - inset, 0.13 - inset);
const round = (r, x = 0, y = AXIS) => new Path().absarc(x, y, r, 0, TAU, true);
const slot = (x, y, w, h, r = Math.min(w, h)) => box(new Path(), x, y, w, h, r * 0.999);
const cut = (shape, ...holes) => { shape.holes.push(...holes); return shape; };
const bolted = (shape, r = 0.021) => cut(shape, ...BOLTS.map(([x, y]) => round(r, x, y)));
/** A wheel: teeth outside, optional gate, holes inside. */
function wheel(r, teeth, deep, { gate = 0, hole = 0.052 } = {}) {
    const s = new Shape(), n = teeth * 4;
    for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU, away = Math.abs(((a / TAU + 0.5) % 1) - 0.5) * TAU, q = away < gate ? r * 0.8 : r - (i % 4 < 2 ? 0 : deep);
        s[i ? "lineTo" : "moveTo"](Math.cos(a + Math.PI / 2) * q, Math.sin(a + Math.PI / 2) * q + AXIS);
    }
    return cut(s, round(hole));
}

// ── Solids ──
/** Flat faces stay flat and rounded edges round; the wear is laid on from the nearest side. */
function finish(g, crease = 0.7) {
    g.deleteAttribute("uv");
    const c = toCreasedNormals(g, crease), p = c.attributes.position, n = c.attributes.normal, uv = new Float32Array(p.count * 2);
    // A large flat face must not pick up the slope of its rounded edge.
    for (let i = 0; i < p.count; i += 3) if (Math.abs(p.getZ(i) - p.getZ(i + 1)) < 1e-6 && Math.abs(p.getZ(i) - p.getZ(i + 2)) < 1e-6) {
        const up = (p.getX(i + 1) - p.getX(i)) * (p.getY(i + 2) - p.getY(i)) - (p.getY(i + 1) - p.getY(i)) * (p.getX(i + 2) - p.getX(i)) > 0 ? 1 : -1;
        for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 0, up);
    }
    for (let i = 0; i < p.count; i++) {
        const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
        uv[i * 2] = z >= x && z >= y ? p.getX(i) : y > x ? p.getX(i) : p.getZ(i);
        uv[i * 2 + 1] = z >= x && z >= y ? p.getY(i) : y > x ? p.getZ(i) : p.getY(i);
    }
    c.setAttribute("uv", new BufferAttribute(uv, 2));
    return c;
}
function plate(shape, z0, z1, bevel = 0.007, curves = 18) {
    const g = new ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: curves });
    return finish(g.translate(0, 0, z0 + bevel));
}
/** Something turned on a lathe around the z axis: rows of [radius, z]. */
const turned = (rows, x, y, parts = 40) => finish(new LatheGeometry(rows.map(([r, z]) => new Vector2(Math.max(r, 1e-4), z)), parts).rotateX(Math.PI / 2).translate(x, y, 0), 0.6);
/** A milled plate: { flat, edge }. The edge is a straight cut at half a right angle, to be polished. */
function milled(shape, z0, z1, size = 0.008, curves = 28) {
    const g = new ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * size, bevelEnabled: true, bevelThickness: size, bevelSize: size, bevelOffset: -size, bevelSegments: 1, curveSegments: curves });
    const all = finish(g.translate(0, 0, z0 + size)), p = all.attributes.position, sides = [[], []], a = new Vector3(), b = new Vector3(), c = new Vector3();
    for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
        const up = Math.abs(b.cross(c).normalize().z);
        sides[up > 0.3 && up < 0.95 ? 1 : 0].push(i, i + 1, i + 2);
    }
    const [flat, edge] = sides.map((list) => {
        const out = new BufferGeometry();
        for (const name of ["position", "normal", "uv"]) { const from = all.attributes[name], n = from.itemSize, to = new Float32Array(list.length * n); list.forEach((v, k) => { for (let q = 0; q < n; q++) to[k * n + q] = from.array[v * n + q]; }); out.setAttribute(name, new BufferAttribute(to, n)); }
        return out;
    });
    return { flat, edge };
}
const hexagon = (r, x, y, turn = 0) => { const h = new Path(); for (let i = 0; i <= 6; i++) { const a = turn - (i / 6) * TAU; h[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r); } return h; };
const flat = (g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv1"); return g; };
const join = (...list) => mergeGeometries(list.flat().map(flat));

// ── Layers ──

function dial() {
    // The grip: a satin ring with fine teeth, and a polished lip on either side of them.
    const grip = milled(wheel(0.1425, 120, 0.0036, { hole: 0.127 }), 0.2525, 0.284, 0.0022, 48);
    const lip = turned([[0.1185, 0.262], [0.1185, 0.2855], [0.1205, 0.2890], [0.1235, 0.2905], [0.1275, 0.2895], [0.1305, 0.2865], [0.1315, 0.2835]], 0, AXIS, 128);
    const foot = turned([[0.158, 0.244], [0.158, 0.2515], [0.1555, 0.2545], [0.1445, 0.2545], [0.1445, 0.2500]], 0, AXIS, 128);
    // The brushed rings follow the first map, the printed scale the second.
    const face = new RingGeometry(0.044, 0.1195, 160, 1), n = face.attributes.position, polar = new Float32Array(n.count * 2), print = new Float32Array(n.count * 2);
    for (let i = 0; i < n.count; i++) { const x = n.getX(i), y = n.getY(i); polar[i * 2] = i % 161 / 160 * 4; polar[i * 2 + 1] = Math.hypot(x, y) * 8; print[i * 2] = x / 0.244 + 0.5; print[i * 2 + 1] = y / 0.244 + 0.5; }
    face.setAttribute("uv", new BufferAttribute(polar, 2));
    face.setAttribute("uv1", new BufferAttribute(print, 2));
    face.translate(0, AXIS, 0.268);
    // In the middle a turned cap in a lit ring, with the slot for the key.
    const cap = turned([[0.0, 0.2780], [0.0325, 0.2780]].reverse(), 0, AXIS, 96), collar = turned([[0.0350, 0.262], [0.0350, 0.2755], [0.0325, 0.2780]], 0, AXIS, 96);
    const ring = turned([[0.0408, 0.2685], [0.0408, 0.2712], [0.0378, 0.2712], [0.0378, 0.2685]], 0, AXIS, 96);
    const key = plate(slot0(0.0027, 0.0160), 0.2775, 0.2786, 0.0003, 8);
    // A slightly domed glass over all of it.
    const dome = []; for (let i = 0; i <= 14; i++) { const r = (i / 14) * 0.1190; dome.push([r, 0.2862 + 0.0085 * (1 - (r / 0.1190) ** 2)]); }
    return { knurl: grip.flat, edge: grip.edge, chrome: join(lip, foot, collar), face, black: cap, light: join(ring, key), glass: turned(dome, 0, AXIS, 96) };
}
const slot0 = (w, h) => box(new Shape(), 0, AXIS, w, h, w * 0.98);

export const VENTS = [-1, 1].flatMap((s) => Array.from({ length: 6 }, (_, i) => [s * 0.292, AXIS - 0.055 + i * 0.022]));
/** The two openings that hold the grilles. */
const windows = (shape, more = 0) => cut(shape, ...[-1, 1].map((s) => slot(s * 0.292, AXIS, 0.036 + more, 0.067 + more, 0.011 + more)));
const RAISED = 0.0385;
function front() {
    // Three parts: a full plate behind, a frame, and a raised panel with a narrow gap round it.
    const base = milled(bolted(cut(slab(), round(0.148)), 0.0275), 0.180, 0.2095, 0.0035);
    const frame = milled(cut(slab(), box(new Path(), 0, MID, W - RAISED + 0.0045, MID - RAISED + 0.0045, 0.13 - RAISED + 0.0045)), 0.2110, 0.2478, 0.0085);
    const panel = milled(windows(bolted(cut(slab(RAISED), round(0.148)), 0.0275)), 0.2110, 0.2500, 0.0032);
    const collar = turned([[0.148, 0.186], [0.137, 0.186], [0.137, 0.236], [0.143, 0.242], [0.150, 0.242]], 0, AXIS, 96);
    const dark = [-1, 1].map((s) => plate(box(new Shape(), s * 0.292, AXIS, 0.036, 0.068, 0.006), 0.2100, 0.2140, 0.0005, 4));
    const grilles = [-1, 1].map((s) => plate(cut(box(new Shape(), s * 0.292, AXIS, 0.0352, 0.0662, 0.0102), ...VENTS.filter(([x]) => x * s > 0).map(([x, y]) => slot(x, y, 0.0275, 0.0046))), 0.2145, 0.2478, 0.0010, 12));
    // The face carries the engraving, so it is a surface of its own, a hair above. It is a very
    // slightly curved surface to the light: a perfectly flat one would be one even grey.
    const face = new ShapeGeometry(windows(bolted(cut(slab(RAISED + 0.0034), round(0.1514)), 0.0309), 0.0034), 24);
    const p = face.attributes.position, uv = face.attributes.uv, n = face.attributes.normal, v = new Vector3();
    for (let i = 0; i < p.count; i++) { uv.setXY(i, p.getX(i) / (2 * W) + 0.5, p.getY(i) / H); v.set(p.getX(i) * 0.42, (p.getY(i) - MID) * 0.42, 1).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    return { steel: join(base.flat, frame.flat, panel.flat), edge: join(base.edge, frame.edge, panel.edge), chrome: collar, black: join(dark, grilles), name: face.translate(0, 0, 0.2503) };
}

function bolts() {
    const heads = [], edges = [], deep = [];
    const list = BOLTS.map(([x, y], k) => {
        const rows = [[0, -0.215], [0.0125, -0.215]];
        for (let i = 0; i < 16; i++) { const z = -0.205 + i * 0.011; rows.push([0.0148, z], [0.0118, z + 0.0055]); }
        rows.push([0.0128, -0.02], [0.0128, 0.2335], [0, 0.2335]);
        // Socket screws; each was tightened to its own angle.
        const head = milled(cut(new Shape().absarc(x, y, 0.0232, 0, TAU), hexagon(0.0125, x, y, 0.4 + k * 0.9)), 0.2330, 0.2535, 0.0024, 40);
        heads.push(head.flat); edges.push(head.edge);
        deep.push(turned([[0, 0.2400], [0.0135, 0.2400]].reverse(), x, y, 24));
        return turned(rows, x, y, 24);
    });
    return { bright: join(list), knurl: join(heads), edge: join(edges), black: join(deep) };
}

function disc(i) {
    const z = 0.151 - i * 0.024, s = wheel(0.166 - i * 0.004, 60, 0.0045, { gate: 0.09, hole: 0.057 });
    for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.5 + i; s.holes.push(k % 2 ? round(0.020, Math.cos(a) * 0.108, AXIS + Math.sin(a) * 0.108) : round(0.029, Math.cos(a) * 0.108, AXIS + Math.sin(a) * 0.108)); }
    const parts = [plate(s, z, z + 0.017, 0.0025, 14), turned([[0.070, z + 0.016], [0.070, z + 0.0205], [0.064, z + 0.022], [0.057, z + 0.021], [0.057, z]], 0, AXIS, 48)];
    return { [i === 1 ? "warm" : "bright"]: join(parts) };
}
const sleeve = () => ({ chrome: turned([[0.043, 0.095], [0.043, 0.205], [0.046, 0.208], [0.050, 0.205], [0.050, 0.192], [0.0525, 0.190], [0.0525, 0.104], [0.050, 0.100], [0.050, 0.095]], 0, AXIS, 48) });

function housing() {
    const shape = bolted(cut(slab(), round(0.186)));
    cut(shape, slot(0, 0.105, 0.17, 0.013), slot(-0.305, AXIS, 0.018, 0.10), slot(0.305, AXIS, 0.018, 0.10));
    const ribs = []; for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; ribs.push(finish(new BoxGeometry(0.012, 0.007, 0.052).translate(0.187, 0, 0.134).rotateZ(a).translate(0, AXIS, 0))); }
    const { flat: body, edge } = milled(shape, 0.097, 0.1765, 0.0075);
    return { steel: join(body, ribs), edge };
}
/** A lit frame between two layers: what glows in the gap of the closed lock. */
function seam(z) {
    const line = plate(cut(slab(0.0035), box(new Path(), 0, MID, W - 0.034, MID - 0.034, 0.096)), z - 0.0042, z + 0.0042, 0.001, 14);
    const back = plate(cut(slab(0.032), box(new Path(), 0, MID, W - 0.062, MID - 0.062, 0.07)), z - 0.0050, z + 0.0050, 0.0015, 14);
    return { light: line, black: back };
}

const BLADES = 9;
function core() {
    // Two channels from above take the legs of the shackle.
    const s = new Shape(), r = 0.13, gap = TUBE + 0.006, low = 0.445;
    s.moveTo(-W + r, 0); s.lineTo(W - r, 0); s.absarc(W - r, r, r, -Math.PI / 2, 0); s.lineTo(W, H - r); s.absarc(W - r, H - r, r, 0, Math.PI / 2 - 0.02);
    for (const x of [LEG, -LEG]) { s.lineTo(x + gap, H); s.lineTo(x + gap, low + gap); s.absarc(x, low + gap, gap, 0, -Math.PI, true); s.lineTo(x - gap, H); }
    s.absarc(-W + r, H - r, r, Math.PI / 2, Math.PI); s.lineTo(-W, r); s.absarc(-W + r, r, r, Math.PI, Math.PI * 1.5);
    bolted(cut(s, round(0.160), slot(0, 0.655, 0.165, 0.032, 0.012), slot(0, 0.135, 0.20, 0.022, 0.012)));
    const { flat: block, edge } = milled(s, -0.085, 0.085, 0.0075);
    const ring = turned([[0.160, -0.070], [0.146, -0.070], [0.140, -0.062], [0.140, -0.040], [0.150, -0.038], [0.150, 0.038], [0.140, 0.040], [0.140, 0.062], [0.146, 0.070], [0.160, 0.070]], 0, AXIS, 96);
    const lamps = [0.066, -0.066].map((z) => new TorusGeometry(0.1535, 0.0042, 8, 128).translate(0, AXIS, z + Math.sign(z) * 0.006));
    // The latch: two bars pushed into the shackle by springs.
    const bars = [-1, 1].map((x) => turned([[0, -0.052], [0.017, -0.052], [0.022, -0.047], [0.022, 0.030], [0.013, 0.034], [0.013, 0.066], [0, 0.066]], 0, 0, 28).rotateY((-x * Math.PI) / 2).translate(x * 0.105, 0.655, 0.030));
    const coil = []; for (let i = 0; i <= 150; i++) { const a = (i / 150) * TAU * 9; coil.push(new Vector3(-0.062 + (i / 150) * 0.124, 0.655 + Math.cos(a) * 0.0195, 0.030 + Math.sin(a) * 0.0195)); }
    const spring = finish(new TubeGeometry(new CatmullRomCurve3(coil), 260, 0.0032, 6));
    const teeth = []; for (let k = 0; k < 13; k++) teeth.push(turned([[0, 0.070], [0.0085, 0.070], [0.0105, 0.066], [0.0105, 0]], -0.168 + k * 0.028, 0.135 + Math.sin(k * 2.4) * 0.004, 14));
    return { steel: block, edge, chrome: join(ring, bars), light: join(lamps.map((g) => { g.deleteAttribute("uv"); return finish(g); })), bright: spring, warm: join(teeth) };
}
/** One blade of the iris: a bent leaf that turns round a pin on the ring. */
function blade() {
    const s = new Shape(), R = 0.147, r = 0.096, open = 2.15;
    s.absarc(0, 0, R, 0, open); s.absarc(0, 0, r, open, 0, true);
    const g = plate(s, -0.0011, 0.0011, 0.0004, 28);
    return g.translate(-(R + r) / 2, 0, 0);
}

function board(marks) {
    const s = bolted(cut(slab(0.016), round(0.098)), 0.03), parts = [], chips = [];
    for (const [x, y, w, h, d] of marks) chips.push(finish(new BoxGeometry(w, h, d).translate(x, y, -0.095 + d / 2)));
    for (let k = 0; k < 40; k++) { const a = (k / 40) * TAU; parts.push(turned([[0, -0.070], [0.0042, -0.070], [0.0055, -0.074], [0.0055, -0.096]], Math.cos(a) * 0.128, AXIS + Math.sin(a) * 0.128, 10)); }
    parts.push(turned([[0.098, -0.150], [0.098, -0.088], [0.103, -0.084], [0.109, -0.088], [0.109, -0.096]], 0, AXIS, 72));
    const face = new ShapeGeometry(bolted(cut(slab(0.0205), round(0.104)), 0.033), 18), p = face.attributes.position, uv = face.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * W) + 0.5, p.getY(i) / H);
    return { black: join(plate(s, -0.150, -0.096, 0.004), chips), warm: join(parts), paths: face.translate(0, 0, -0.0957) };
}

function back() {
    const s = bolted(cut(slab(), round(0.120)));
    const ribs = []; for (const k of [-3, -2, -1, 1, 2, 3]) ribs.push(plate(box(new Shape(), k * 0.052 + Math.sign(k) * 0.115, MID, 0.006, 0.25, 0.0058), -0.172, -0.156, 0.002, 6));
    const ring = turned([[0.120, -0.245], [0.111, -0.245], [0.111, -0.160], [0.116, -0.150], [0.128, -0.150], [0.133, -0.156], [0.133, -0.170]], 0, AXIS, 96);
    const { flat: body, edge } = milled(s, -0.250, -0.168, 0.0085);
    return { steel: join(body, ribs), edge, chrome: ring };
}

/** The bow: two straight legs and an exact half circle, so reflections run along it without a ripple. */
class Bow extends Curve {
    constructor(low) { super(); this.low = low; this.leg = TOP - low; this.all = this.leg * 2 + Math.PI * LEG; }
    getPoint(t, out = new Vector3()) {
        const s = t * this.all, arc = Math.PI * LEG;
        if (s <= this.leg) return out.set(-LEG, this.low + s, 0);
        if (s >= this.leg + arc) return out.set(LEG, TOP - (s - this.leg - arc), 0);
        const a = Math.PI - (s - this.leg) / LEG;
        return out.set(Math.cos(a) * LEG, TOP + Math.sin(a) * LEG, 0);
    }
}
function shackle() {
    const low = 0.455, line = new Bow(low), bow = new TubeGeometry(line, 220, TUBE, 64), uv = bow.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * line.all, uv.getY(i) * TAU * TUBE);
    const ends = [-LEG, LEG].map((x) => finish(new LatheGeometry([[0, -0.026], [0.040, -0.026], [0.053, -0.014], [TUBE, 0]].map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), 48).translate(x, low, 0), 0.6));
    const bands = [-LEG, LEG].flatMap((x) => [0.625, 0.655, 0.685].map((y) => finish(new CylinderGeometry(TUBE + 0.0006, TUBE + 0.0006, 0.008, 40, 1, true).translate(x, y, 0))));
    // Each leg goes in through a turned steel collar with a rubber lip.
    const tube = (rows, x) => finish(new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)), 72).translate(x, H, 0), 0.6);
    const seals = [-LEG, LEG].map((x) => tube([[TUBE + 0.0005, 0.004], [TUBE + 0.0010, 0.0085], [TUBE + 0.0040, 0.0095], [TUBE + 0.0070, 0.0060], [TUBE + 0.0070, -0.004]], x));
    const collars = [-LEG, LEG].map((x) => tube([[TUBE + 0.0068, 0.0030], [TUBE + 0.0085, 0.0078], [TUBE + 0.0130, 0.0078], [TUBE + 0.0150, 0.0058], [TUBE + 0.0150, -0.004]].reverse(), x));
    return { chrome: join(bow, ends), black: join(bands), seals: join(seals), collars: join(collars) };
}

// ── All of it ──

/** How far each layer travels when the lock is fully open, front first. */
export const APART = { dial: 1.98, bolts: 1.86, front: 1.46, disc0: 1.08, disc1: 0.93, disc2: 0.78, sleeve: 0.93, housing: 0.42, seam0: 0.20, core: 0, seam1: -0.20, board: -0.62, back: -1.22 };

/** Parts on the board: [x, y, width, height, how high]. Also drawn between by the traces. */
export const CHIPS = [
    [-0.265, 0.395, 0.085, 0.085, 0.016], [0.262, 0.50, 0.095, 0.060, 0.013], [0.265, 0.33, 0.060, 0.095, 0.011], [-0.12, 0.655, 0.10, 0.042, 0.012], [0.09, 0.655, 0.050, 0.050, 0.020],
    [-0.16, 0.125, 0.12, 0.052, 0.013], [0.03, 0.115, 0.055, 0.055, 0.018], [0.18, 0.130, 0.090, 0.040, 0.010], [-0.265, 0.545, 0.042, 0.026, 0.009], [-0.265, 0.245, 0.042, 0.026, 0.009], [0.262, 0.605, 0.034, 0.020, 0.007],
];

/**
 * Builds the lock. materials: name → material. Work is handed back in pieces, so the
 * page stays responsive: `for (const _ of make) await a moment`.
 */
export function* buildLock(materials) {
    const all = new Group(), layers = {}, iris = [];
    const add = (name, parts, into = all) => {
        const g = new Group();
        for (const [kind, geometry] of Object.entries(parts)) {
            const m = new Mesh(geometry, materials[kind]);
            m.castShadow = !["light", "name", "paths", "face", "glass"].includes(kind);
            m.receiveShadow = kind !== "light" && kind !== "glass";
            if (kind === "glass") m.renderOrder = 8;
            g.add(m);
        }
        layers[name] = g;
        into.add(g);
        return g;
    };
    add("dial", dial()); yield;
    add("front", front()); yield;
    add("bolts", bolts()); yield;
    for (let i = 0; i < 3; i++) { add(`disc${i}`, disc(i)); yield; }
    add("sleeve", sleeve());
    add("housing", housing()); yield;
    add("seam0", seam(0.0910)); add("seam1", seam(-0.0910)); yield;
    const heart = add("core", core()); yield;
    const leaf = blade();
    for (let k = 0; k < BLADES; k++) {
        const a = (k / BLADES) * TAU, pin = new Group(), m = new Mesh(leaf, materials.leaf);
        pin.position.set(Math.cos(a) * 0.1215, AXIS + Math.sin(a) * 0.1215, (k - BLADES / 2) * 0.0026);
        pin.rotation.z = a;
        m.receiveShadow = true;
        pin.add(m); heart.add(pin); iris.push({ m, a });
    }
    yield;
    add("board", board(CHIPS)); add("back", back()); yield;
    const { seals, collars, ...bow } = shackle(), arm = add("shackle", bow);
    heart.add(new Mesh(seals, materials.rubber), new Mesh(collars, materials.edge));
    return { all, layers, iris, arm };
}
