// The lock, built the way it would be machined: flat layers, one behind the other,
// that slide apart along the axis. Every layer has a hole in the middle, because at
// the end the camera flies through all of them.
//
// Front is +z. The bottom is at height 0, the axis at AXIS, the shackle at z = 0.

import {
    BoxGeometry, BufferAttribute, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Group, LatheGeometry, Mesh, Path, RingGeometry,
    Shape, ShapeGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { LOCK } from "../cloth";

export const AXIS = 0.42;
const { w: W, h: H, leg: LEG, tube: TUBE, top: TOP } = LOCK, MID = H / 2, TAU = Math.PI * 2;
const BOLTS = [[-0.355, 0.085], [0.355, 0.085], [-0.355, 0.655], [0.355, 0.655]];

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
const flat = (g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute("uv1"); return g; };
const join = (...list) => mergeGeometries(list.flat().map(flat));

// ── Layers ──

function dial() {
    const rim = join(plate(wheel(0.142, 72, 0.0055, { hole: 0.116 }), 0.246, 0.288, 0.004, 40), turned([[0.116, 0.262], [0.121, 0.288], [0.126, 0.292], [0.132, 0.290], [0.134, 0.284]], 0, AXIS, 96), turned([[0.158, 0.244], [0.158, 0.252], [0.153, 0.256], [0.140, 0.256]], 0, AXIS, 96));
    // The brushed rings follow the first map, the printed scale the second.
    const face = new RingGeometry(0.040, 0.119, 128, 1), n = face.attributes.position, polar = new Float32Array(n.count * 2), print = new Float32Array(n.count * 2);
    for (let i = 0; i < n.count; i++) { const x = n.getX(i), y = n.getY(i); polar[i * 2] = i % 129 / 128 * 4; polar[i * 2 + 1] = Math.hypot(x, y) * 8; print[i * 2] = x / 0.244 + 0.5; print[i * 2 + 1] = y / 0.244 + 0.5; }
    face.setAttribute("uv", new BufferAttribute(polar, 2));
    face.setAttribute("uv1", new BufferAttribute(print, 2));
    face.translate(0, AXIS, 0.268);
    const hub = turned([[0.0, 0.281], [0.028, 0.281], [0.036, 0.277], [0.042, 0.268], [0.042, 0.255]], 0, AXIS, 64);
    const key = plate(slot0(0.0062, 0.026), 0.279, 0.2835, 0.001, 8);
    return { chrome: rim, face, black: hub, light: key };
}
const slot0 = (w, h) => box(new Shape(), 0, AXIS, w, h, w * 0.98);

function front() {
    const shape = bolted(cut(slab(), round(0.148)), 0.026);
    const collar = turned([[0.148, 0.186], [0.137, 0.186], [0.137, 0.236], [0.143, 0.242], [0.150, 0.242]], 0, AXIS, 72);
    // The face carries the engraving, so it is a surface of its own, a hair above.
    const face = new ShapeGeometry(bolted(cut(slab(0.0075), round(0.156)), 0.031), 18), p = face.attributes.position, uv = face.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * W) + 0.5, p.getY(i) / H);
    return { steel: join(plate(shape, 0.180, 0.250), collar), name: face.translate(0, 0, 0.2503) };
}

function bolts() {
    const list = BOLTS.map(([x, y]) => {
        const rows = [[0, -0.215], [0.0125, -0.215]];
        for (let i = 0; i < 16; i++) { const z = -0.205 + i * 0.011; rows.push([0.0148, z], [0.0118, z + 0.0055]); }
        rows.push([0.0128, -0.02], [0.0128, 0.232], [0.0235, 0.233], [0.0245, 0.236], [0.0245, 0.250], [0.0225, 0.2525], [0.0135, 0.2525], [0.0125, 0.244], [0, 0.244]);
        return turned(rows, x, y, 24);
    });
    return { bright: join(list) };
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
    return { steel: join(plate(shape, 0.097, 0.176), ribs) };
}
/** A lit frame between two layers: what glows in the gap of the closed lock. */
function seam(z) {
    const line = plate(cut(slab(0.013), box(new Path(), 0, MID, W - 0.034, MID - 0.034, 0.096)), z - 0.0042, z + 0.0042, 0.001, 14);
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
    const block = plate(s, -0.085, 0.085);
    const ring = turned([[0.160, -0.070], [0.146, -0.070], [0.140, -0.062], [0.140, -0.040], [0.150, -0.038], [0.150, 0.038], [0.140, 0.040], [0.140, 0.062], [0.146, 0.070], [0.160, 0.070]], 0, AXIS, 96);
    const lamps = [0.066, -0.066].map((z) => new TorusGeometry(0.1535, 0.0042, 8, 128).translate(0, AXIS, z + Math.sign(z) * 0.006));
    // The latch: two bars pushed into the shackle by springs.
    const bars = [-1, 1].map((x) => turned([[0, -0.052], [0.017, -0.052], [0.022, -0.047], [0.022, 0.030], [0.013, 0.034], [0.013, 0.066], [0, 0.066]], 0, 0, 28).rotateY((-x * Math.PI) / 2).translate(x * 0.105, 0.655, 0.030));
    const coil = []; for (let i = 0; i <= 150; i++) { const a = (i / 150) * TAU * 9; coil.push(new Vector3(-0.062 + (i / 150) * 0.124, 0.655 + Math.cos(a) * 0.0195, 0.030 + Math.sin(a) * 0.0195)); }
    const spring = finish(new TubeGeometry(new CatmullRomCurve3(coil), 260, 0.0032, 6));
    const teeth = []; for (let k = 0; k < 13; k++) teeth.push(turned([[0, 0.070], [0.0085, 0.070], [0.0105, 0.066], [0.0105, 0]], -0.168 + k * 0.028, 0.135 + Math.sin(k * 2.4) * 0.004, 14));
    return { steel: block, chrome: join(ring, bars), light: join(lamps.map((g) => { g.deleteAttribute("uv"); return finish(g); })), bright: spring, warm: join(teeth) };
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
    return { steel: join(plate(s, -0.250, -0.168), ribs), chrome: ring };
}

function shackle() {
    const path = [], low = 0.455;
    for (let i = 0; i <= 14; i++) path.push(new Vector3(-LEG, low + ((TOP - low) * i) / 14, 0));
    for (let i = 1; i < 40; i++) { const t = Math.PI - (Math.PI * i) / 40; path.push(new Vector3(Math.cos(t) * LEG, TOP + Math.sin(t) * LEG, 0)); }
    for (let i = 14; i >= 0; i--) path.push(new Vector3(LEG, low + ((TOP - low) * i) / 14, 0));
    const bow = finish(new TubeGeometry(new CatmullRomCurve3(path), 150, TUBE, 40), 0.5);
    const ends = [-LEG, LEG].map((x) => finish(new LatheGeometry([[0, -0.026], [0.040, -0.026], [0.053, -0.014], [TUBE, 0]].map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), 40).translate(x, low, 0), 0.6));
    const bands = [-LEG, LEG].flatMap((x) => [0.625, 0.655, 0.685].map((y) => finish(new CylinderGeometry(TUBE + 0.0006, TUBE + 0.0006, 0.008, 40, 1, true).translate(x, y, 0))));
    const seals = [-LEG, LEG].map((x) => finish(new TorusGeometry(0.066, 0.009, 12, 48).rotateX(Math.PI / 2).translate(x, H + 0.003, 0)));
    return { chrome: join(bow, ends), black: join(bands), seals: join(seals) };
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
            m.castShadow = kind !== "light" && kind !== "name" && kind !== "paths" && kind !== "face";
            m.receiveShadow = kind !== "light";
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
    const { seals, ...bow } = shackle(), arm = add("shackle", bow);
    heart.add(new Mesh(seals, materials.rubber));
    return { all, layers, iris, arm };
}
