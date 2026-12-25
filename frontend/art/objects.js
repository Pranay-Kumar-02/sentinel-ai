// The 3D objects of Sentinel, modelled in code. Each function returns a group that
// stands on y = 0, about two units tall, facing +z. See README.md for rendering.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const metal = (color, metalness, roughness, more = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, ...more });
export const M = {
    dark: metal(0x232327, 0.35, 0.5),
    body: metal(0x62605f, 0.5, 0.42),
    steel: metal(0xb9bac0, 0.7, 0.32),
    pale: metal(0xd9d6d2, 0.25, 0.42),
    accent: metal(0xff5206, 0.22, 0.3, { clearcoat: 0.7, clearcoatRoughness: 0.25 }),
    deep: metal(0xb93200, 0.4, 0.4),
    base: metal(0x2c2a2a, 0.15, 0.62, { envMapIntensity: 0.4 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.17, 0.015) }),
};
M.glow.userData.glow = true;

const mesh = (geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = !mat.userData.glow;
    m.receiveShadow = true;
    return m;
};
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
const at = (o, x, y, z, rx = 0, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(rx, ry, rz); return o; };
const box = (w, h, d, mat, x, y, z, r = 0.05) => mesh(new RoundedBoxGeometry(w, h, d, 5, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat, x, y, z);
const ball = (r, mat, x, y, z) => mesh(new THREE.SphereGeometry(r, 64, 48), mat, x, y, z);
const ring = (r, t, mat, x, y, z, arc = Math.PI * 2) => mesh(new THREE.TorusGeometry(r, t, 28, 120, arc), mat, x, y, z);
/** A disc with rounded edges, axis up. */
function disc(r, h, mat, x, y, z, b = 0.04) {
    const pts = [new THREE.Vector2(0, -h / 2)];
    for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, -h / 2 + b + Math.sin(a) * b)); }
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); pts.push(new THREE.Vector2(r - b + Math.cos(a) * b, h / 2 - b + Math.sin(a) * b)); }
    pts.push(new THREE.Vector2(0, h / 2));
    return mesh(new THREE.LatheGeometry(pts, 128), mat, x, y, z);
}
const coin = (r, h, mat, x, y, z, b) => { const d = disc(r, h, mat, x, y, z, b); d.rotation.x = Math.PI / 2; return d; };
/** A drawn outline with thickness and a soft bevel, centred on z. */
function solid(shape, depth, mat, x = 0, y = 0, z = 0, bevel = 0.04) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(depth - bevel * 2, 0.001), bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 6, curveSegments: 48 });
    geo.translate(0, 0, -depth / 2 + bevel);
    return mesh(geo, mat, x, y, z);
}
const poly = (...p) => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
function rounded(w, h, r) {
    const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
    s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
    s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
    s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
    s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
    return s;
}
const tube = (pts, r, mat) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 80, r, 20), mat);
const line = (w, mat, x, y, z, t = 0.075) => box(w, t, 0.05, mat, x + w / 2, y, z, 0.035);

function shieldShape(k = 1) {
    const s = new THREE.Shape();
    s.moveTo(0, 1.02 * k);
    s.bezierCurveTo(0.28 * k, 0.86 * k, 0.55 * k, 0.8 * k, 0.86 * k, 0.78 * k);
    s.bezierCurveTo(0.9 * k, 0.02 * k, 0.6 * k, -0.68 * k, 0, -1.06 * k);
    s.bezierCurveTo(-0.6 * k, -0.68 * k, -0.9 * k, 0.02 * k, -0.86 * k, 0.78 * k);
    s.bezierCurveTo(-0.55 * k, 0.8 * k, -0.28 * k, 0.86 * k, 0, 1.02 * k);
    return s;
}
const tick = (k, mat, x, y, z, d = 0.12) => solid(poly([-0.42 * k, 0.02 * k], [-0.28 * k, 0.16 * k], [-0.09 * k, -0.04 * k], [0.3 * k, 0.36 * k], [0.44 * k, 0.22 * k], [-0.09 * k, -0.33 * k]), d, mat, x, y, z, 0.025);
/** A magnifier: the rim, dark glass and a handle. */
function lens(r, rim = M.accent) {
    const h = mesh(new THREE.CapsuleGeometry(r * 0.17, r * 0.95, 12, 32), M.body, r * 1.18, -r * 1.18, 0);
    h.rotation.z = Math.PI / 4;
    const neck = mesh(new THREE.CapsuleGeometry(r * 0.1, r * 0.3, 8, 24), M.steel, r * 0.83, -r * 0.83, 0);
    neck.rotation.z = Math.PI / 4;
    return group(ring(r, r * 0.16, rim, 0, 0, 0), coin(r * 0.93, 0.04, glass, 0, 0, 0, 0.01), neck, h);
}
export const glass = metal(0x3a2c26, 0.1, 0.08, { clearcoat: 1, transparent: true, opacity: 0.45 });

function gear(r, teeth, d, mat, hole = 0.36) {
    const s = new THREE.Shape(), n = teeth * 4;
    for (let i = 0; i < n; i++) {
        const a = ((i - 0.5) / n) * Math.PI * 2, out = i % 4 < 2 ? r : r * 0.79;
        s[i ? "lineTo" : "moveTo"](Math.cos(a + (i % 4 === 0 ? 0.03 : i % 4 === 1 ? -0.03 : 0)) * out, Math.sin(a + (i % 4 === 0 ? 0.03 : i % 4 === 1 ? -0.03 : 0)) * out);
    }
    s.closePath();
    const h = new THREE.Path(); h.absarc(0, 0, r * hole, 0, Math.PI * 2, true); s.holes.push(h);
    return solid(s, d, mat, 0, 0, 0, 0.035);
}
function browser(w, h, bar = M.dark, body = M.body) {
    const top = h / 2 - 0.13;
    return group(box(w, h, 0.17, body, 0, 0, 0, 0.08), box(w * 0.93, 0.17, 0.05, bar, 0, top, 0.08, 0.024),
        ...[0, 1, 2].map((i) => ball(0.035, i ? M.steel : M.glow, -w / 2 + 0.15 + i * 0.12, top, 0.115)));
}
const padlock = (open, body = M.accent) => {
    const shackle = tube([[-0.36, open ? -0.4 : 0, 0], [-0.36, 0.42, 0], [-0.25, 0.68, 0], [0, 0.79, 0], [0.25, 0.68, 0], [0.36, 0.42, 0], [0.36, open ? 0.3 : 0, 0]], 0.095, M.steel);
    const key = group(coin(0.12, 0.08, M.dark, 0, 0.06, 0, 0.01), box(0.09, 0.26, 0.08, M.dark, 0, -0.09, 0, 0.03));
    return group(box(1.2, 0.98, 0.46, body, 0, 0.5, 0, 0.14), at(group(at(shackle, 0.36, 0, 0)), -0.36, open ? 1.2 : 0.92, 0, 0, open ? 0.75 : 0, 0), at(key, 0, 0.52, 0.23));
};

export const OBJECTS = {
    // The mark of the app on a shield: three lines, one of which ends in a point.
    shield: () => {
        const g = group(solid(shieldShape(1.08), 0.42, M.accent, 0, 0, 0, 0.1), solid(shieldShape(0.84), 0.14, M.deep, 0, 0, 0.2, 0.03), solid(shieldShape(0.79), 0.12, M.accent, 0, 0, 0.225, 0.05));
        const bar = (w, y) => { const c = mesh(new THREE.CapsuleGeometry(0.075, w, 12, 32), M.pale, -0.42 + w / 2, y, 0.34); c.rotation.z = Math.PI / 2; return c; };
        g.add(bar(0.56, 0.32), bar(0.6, 0.04), bar(0.34, -0.24), ball(0.13, M.pale, 0.43, 0.04, 0.35));
        return at(g, 0, 1.2, 0);
    },
    scanner: () => {
        const bubble = rounded(1.7, 1.12, 0.24);
        const tail = poly([-0.62, -0.4], [-0.62, -0.92], [-0.12, -0.5]);
        return group(at(group(solid(tail, 0.26, M.body, 0, 0, 0, 0.05), solid(bubble, 0.3, M.body, 0, 0, 0, 0.06),
            line(1.1, M.steel, -0.6, 0.27, 0.16), line(0.8, M.accent, -0.6, 0.05, 0.16), line(0.5, M.steel, -0.6, -0.17, 0.16)), -0.08, 1.22, 0), at(lens(0.4), 0.55, 0.78, 0.42, 0, -0.1, 0));
    },
    email: () => {
        const flap = poly([-0.84, 0.5], [0.84, 0.5], [0.08, -0.14], [-0.08, -0.14]);
        return at(group(box(1.75, 1.14, 0.3, M.body, 0, 0, 0, 0.09), solid(flap, 0.09, M.steel, 0, 0, 0.17, 0.03),
            coin(0.25, 0.14, M.accent, 0, -0.12, 0.25, 0.05), tick(0.3, M.pale, 0, -0.13, 0.33, 0.05), box(1.3, 0.7, 0.05, M.pale, 0, 0.4, -0.02, 0.02)), 0, 0.72, 0);
    },
    forensics: () => {
        const page = new THREE.Shape([[-0.6, -0.82], [0.6, -0.82], [0.6, 0.5], [0.28, 0.82], [-0.6, 0.82]].map((p) => new THREE.Vector2(...p)));
        return group(at(solid(page, 0.13, M.dark, 0, 0, 0, 0.03), -0.3, 0.95, -0.22, 0, 0, 0.09), at(group(solid(page, 0.15, M.body, 0, 0, 0, 0.03),
            solid(poly([0.28, 0.82], [0.28, 0.5], [0.6, 0.5]), 0.1, M.steel, 0, 0, 0.06, 0.02),
            line(0.5, M.steel, -0.42, 0.5, 0.08), line(0.8, M.steel, -0.42, 0.26, 0.08), line(0.62, M.accent, -0.42, 0.02, 0.08), line(0.76, M.steel, -0.42, -0.22, 0.08)), -0.1, 0.94, 0), at(lens(0.38), 0.45, 0.62, 0.36));
    },
    qrscanner: () => {
        const eye = (x, y, m) => group(solid((() => { const s = rounded(0.44, 0.44, 0.07); s.holes.push(new THREE.Path(rounded(0.24, 0.24, 0.03).getPoints().reverse())); return s; })(), 0.14, m, x, y, 0.16, 0.015), box(0.15, 0.15, 0.14, m, x, y, 0.16, 0.025));
        const cells = ["..x.x", "x.xx.", ".xx.x", "x..xx", ".x.x."], s = 0.13, parts = [];
        cells.forEach((row, j) => [...row].forEach((c, i) => c === "x" && parts.push(box(s * 0.92, s * 0.92, 0.12, (i + j) % 4 ? M.steel : M.accent, -0.02 + i * s, -0.02 - j * s + 0.02, 0.15, 0.02))));
        [[-0.5, -0.02], [-0.37, -0.02], [-0.24, 0.1], [0.02, 0.5], [0.02, 0.37], [-0.01, 0.24]].forEach(([x, y]) => parts.push(box(s, s, 0.12, M.steel, x, y, 0.15, 0.02)));
        return at(group(box(1.56, 1.56, 0.24, M.body, 0, 0, 0, 0.12), eye(-0.46, 0.46, M.accent), eye(0.46, 0.46, M.accent), eye(-0.46, -0.46, M.accent), ...parts), 0, 0.92, 0);
    },
    cmdcheck: () => at(group(browser(1.8, 1.3), solid(poly([-0.62, 0.22], [-0.5, 0.32], [-0.2, 0], [-0.5, -0.32], [-0.62, -0.22], [-0.42, 0]), 0.13, M.accent, 0, -0.1, 0.13, 0.025), box(0.5, 0.11, 0.12, M.glow, 0.15, -0.36, 0.12, 0.03)), 0, 0.8, 0),
    easy: () => {
        const g = group(coin(0.9, 0.32, M.body, 0, 0, 0, 0.09), ring(0.74, 0.045, M.accent, 0, 0, 0.16), tick(1.25, M.accent, -0.01, 0, 0.2, 0.22));
        return at(g, 0, 1.0, 0);
    },
    app: () => { // a phone that has been handed a message and has answered it
        const bubble = (w, h, m, x, y, z, s) => { const b = rounded(w, h, 0.09); const tail = solid(poly([0, 0], [0.13 * s, -0.12], [0.2 * s, 0.04]), 0.05, m, x + s * (w / 2 - 0.3) * -1, y - h / 2 + 0.03, z, 0.012); return group(solid(b, 0.05, m, x, y, z, 0.014), tail); };
        const frame = solid(rounded(1.02, 1.98, 0.17), 0.13, M.body, 0, 0, 0, 0.045);
        const face = solid(rounded(0.94, 1.9, 0.13), 0.02, M.dark, 0, 0, 0.115, 0.008);
        const words = group(bubble(0.64, 0.38, M.steel, -0.08, 0.56, 0.16, -1), line(0.44, M.dark, -0.3, 0.63, 0.215, 0.045), line(0.3, M.dark, -0.3, 0.52, 0.215, 0.045));
        const answer = group(solid(shieldShape(0.36), 0.12, M.accent, 0, 0, 0, 0.04), tick(0.42, M.pale, 0, 0, 0.1, 0.05));
        const keys = group(box(0.035, 0.26, 0.07, M.steel, 0.525, 0.42, 0.065, 0.012), box(0.035, 0.15, 0.07, M.steel, -0.515, 0.55, 0.065, 0.012), box(0.035, 0.15, 0.07, M.steel, -0.515, 0.34, 0.065, 0.012));
        const top = group(box(0.2, 0.045, 0.02, M.body, 0, 0.86, 0.135, 0.02), line(0.3, M.steel, -0.15, -0.86, 0.13, 0.022));
        const phone = group(frame, face, keys, top, words, at(answer, 0, -0.22, 0.2));
        phone.scale.setScalar(0.84);
        return at(phone, 0, 0.92, 0, -0.1, 0, 0.07);
    },
    osint: () => {
        const globe = group(ball(0.74, M.body, 0, 0, 0));
        for (const a of [0, 1, 2]) { const r = ring(0.752, 0.014, M.steel, 0, 0, 0); r.rotation.y = (a * Math.PI) / 3; globe.add(r); }
        for (const h of [-0.42, 0, 0.42]) { const r = ring(Math.sqrt(0.752 ** 2 - h * h), 0.014, M.steel, 0, h, 0); r.rotation.x = Math.PI / 2; globe.add(r); }
        const pin = new THREE.Shape(); pin.moveTo(0, -0.5); pin.bezierCurveTo(-0.1, -0.3, -0.3, -0.16, -0.3, 0.06); pin.absarc(0, 0.06, 0.3, Math.PI, 0, true); pin.bezierCurveTo(0.3, -0.16, 0.1, -0.3, 0, -0.5);
        const hole = new THREE.Path(); hole.absarc(0, 0.06, 0.12, 0, Math.PI * 2, true); pin.holes.push(hole);
        const stand = ring(0.9, 0.05, M.dark, 0, 0, 0, Math.PI * 1.15); stand.rotation.z = -Math.PI * 0.72;
        return group(at(globe, 0, 1.02, 0, 0.18, 0.35, 0.25), at(group(stand), 0, 1.02, 0, 0, -0.25, 0), disc(0.4, 0.1, M.dark, 0, 0.05, 0), at(solid(pin, 0.2, M.accent, 0, 0, 0, 0.05), 0.24, 1.62, 0.62, 0, 0.15, 0));
    },
    typosquat: () => {
        const face = (m) => { const s = new THREE.Shape(); s.absarc(0, 0, 0.25, 0, Math.PI * 2); const h = new THREE.Path(); h.absarc(0, 0, 0.12, 0, Math.PI * 2, true); s.holes.push(h); return group(solid(s, 0.12, m, -0.05, -0.1, 0.13, 0.025), box(0.12, 0.52, 0.12, m, 0.2, -0.1, 0.13, 0.03)); };
        return group(at(group(browser(1.3, 1.12), face(M.steel)), -0.34, 1.15, -0.28), at(group(browser(1.3, 1.12, M.deep, M.accent), face(M.pale)), 0.36, 0.72, 0.28));
    },
    ctwatch: () => {
        const seal = group(gearSeal(), coin(0.2, 0.12, M.pale, 0, 0, 0.06, 0.03), tick(0.3, M.deep, 0, 0, 0.13, 0.04));
        const ribbon = (s) => solid(poly([-0.11, 0], [0.11, 0], [0.11, -0.62], [0, -0.5], [-0.11, -0.62]), 0.06, M.deep, s * 0.12, -0.16, -0.04, 0.012);
        const l = ribbon(-1), r = ribbon(1); l.rotation.z = -0.2; r.rotation.z = 0.2;
        return at(group(box(1.8, 1.24, 0.16, M.body, 0, 0, 0, 0.06), box(1.6, 1.04, 0.03, M.dark, 0, 0, 0.08, 0.014), line(0.75, M.steel, -0.62, 0.3, 0.1), line(1.0, M.steel, -0.62, 0.08, 0.1, 0.05), line(0.6, M.steel, -0.62, -0.08, 0.1, 0.05), line(0.42, M.steel, -0.62, -0.32, 0.1, 0.05), at(group(l, r, seal), 0.5, -0.14, 0.2)), 0, 0.84, 0);
    },
    breach: () => at(padlock(true), 0, 0.06, 0),
    intelligence: () => {
        const wedge = new THREE.Shape(); wedge.moveTo(0, 0); wedge.lineTo(0.74 * Math.cos(0.35), 0.74 * Math.sin(0.35)); wedge.absarc(0, 0, 0.74, 0.35, 1.35); wedge.closePath();
        const g = group(coin(0.96, 0.26, M.body, 0, 0, 0, 0.08), coin(0.82, 0.05, M.dark, 0, 0, 0.13, 0.02), ring(0.54, 0.014, M.steel, 0, 0, 0.16), ring(0.28, 0.014, M.steel, 0, 0, 0.16), ring(0.82, 0.03, M.steel, 0, 0, 0.14), solid(wedge, 0.05, M.accent, 0, 0, 0.17, 0.01), ball(0.06, M.pale, 0, 0, 0.18), ball(0.062, M.glow, -0.42, 0.24, 0.17), ball(0.05, M.glow, 0.3, -0.42, 0.17), ball(0.045, M.glow, -0.2, -0.36, 0.17));
        return at(g, 0, 1.0, 0, -0.18, 0, 0);
    },
    cve: () => {
        const g = new THREE.Group();
        const shell = ball(0.6, M.accent, 0, 0, 0); shell.scale.set(0.92, 1.2, 0.62);
        const seam = box(0.035, 1.5, 0.05, M.dark, 0, -0.02, 0.36, 0.015); seam.scale.y = 0.72;
        const head = ball(0.34, M.body, 0, 0.74, 0); head.scale.z = 0.8;
        g.add(shell, seam, head, ball(0.055, M.glow, -0.13, 0.86, 0.22), ball(0.055, M.glow, 0.13, 0.86, 0.22));
        for (const s of [-1, 1]) {
            for (const y of [0.34, -0.02, -0.38]) g.add(tube([[s * 0.42, y, 0], [s * 0.78, y + 0.14, 0.02], [s * 0.94, y - 0.12, 0.02]], 0.05, M.steel));
            g.add(tube([[s * 0.12, 1.0, 0], [s * 0.2, 1.2, 0], [s * 0.38, 1.3, 0]], 0.032, M.steel), ball(0.08, M.dark, s * 0.24, 0.2, 0.32), ball(0.07, M.dark, s * 0.26, -0.24, 0.3));
        }
        const spot = g.children.at(-1); spot.scale.z = 0.5;
        return at(g, 0, 0.86, 0, -0.08, 0, 0.12);
    },
    deps: () => {
        const cube = (m, x, y, z) => group(box(0.66, 0.66, 0.66, m, x, y, z, 0.07), box(0.67, 0.1, 0.2, m === M.accent ? M.deep : M.dark, x, y + 0.2, z, 0.01));
        return at(group(cube(M.body, -0.38, 0.33, 0.12), cube(M.body, 0.38, 0.33, 0.12), cube(M.body, 0, 0.33, -0.6), cube(M.accent, 0, 1.02, -0.04)), 0, 0, 0.1, 0, 0.2, 0);
    },
    // A folder with a play mark: opening it can start something.
    repo: () => {
        const back = new THREE.Shape([[-0.88, -0.6], [0.88, -0.6], [0.88, 0.5], [-0.06, 0.5], [-0.22, 0.7], [-0.88, 0.7]].map((p) => new THREE.Vector2(...p)));
        const front = group(box(1.8, 1.02, 0.16, M.body, 0, 0.51, 0, 0.07), coin(0.34, 0.1, M.accent, 0, 0.5, 0.1, 0.035), solid(poly([-0.1, -0.17], [0.2, 0], [-0.1, 0.17]), 0.08, M.pale, 0, 0.5, 0.18, 0.018));
        return group(solid(back, 0.14, M.dark, 0, 0.72, -0.2, 0.035), at(box(1.5, 1.0, 0.05, M.pale, 0, 0, 0, 0.02), 0.04, 0.86, -0.06, 0.04, 0, -0.02), at(front, 0, 0.1, 0.05, 0.24, 0, 0));
    },
    workflows: () => group(at(group(gear(0.7, 10, 0.26, M.body), ring(0.34, 0.05, M.steel, 0, 0, 0.13)), -0.28, 0.76, 0), at(group(gear(0.48, 8, 0.26, M.accent), ring(0.24, 0.04, M.pale, 0, 0, 0.13)), 0.6, 1.42, 0.04, 0, 0, 0.2)),
    secrets: () => {
        const s = new THREE.Shape(); s.absarc(0, 0, 0.5, 0, Math.PI * 2); const h = new THREE.Path(); h.absarc(0, 0.12, 0.17, 0, Math.PI * 2, true); s.holes.push(h);
        const g = group(solid(s, 0.24, M.accent, 0, 0, 0, 0.07), box(0.2, 1.1, 0.18, M.steel, 0, -0.95, 0, 0.05), box(0.26, 0.12, 0.17, M.steel, 0.19, -1.4, 0, 0.03), box(0.2, 0.12, 0.17, M.steel, 0.16, -1.16, 0, 0.03), ring(0.17, 0.03, M.pale, 0, 0.12, 0.12), box(0.34, 0.12, 0.26, M.body, 0, -0.5, 0, 0.04));
        return at(g, 0.36, 1.5, 0, 0, 0, -0.42);
    },
    history: () => {
        const g = group(coin(0.92, 0.3, M.body, 0, 0, 0, 0.09), coin(0.77, 0.05, M.dark, 0, 0, 0.15, 0.02));
        for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, b = box(0.05, i % 3 ? 0.09 : 0.16, 0.05, M.steel, Math.sin(a) * 0.63, Math.cos(a) * 0.63, 0.19, 0.02); b.rotation.z = -a; g.add(b); }
        const hand = (l, a, m, w) => { const p = group(box(w, l, 0.06, m, 0, l / 2 - 0.06, 0, 0.025)); return at(p, 0, 0, 0.22, 0, 0, a); };
        g.add(hand(0.42, 1.0, M.pale, 0.08), hand(0.6, -0.5, M.accent, 0.07), ball(0.075, M.accent, 0, 0, 0.23));
        return at(g, 0, 1.0, 0);
    },
    // An hourglass: the time that is left to tell someone.
    incident: () => {
        const turned = (pts, m) => mesh(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(...p)), 128), m);
        const bulb = []; // half of the glass, from the neck to the cap
        for (let i = 0; i <= 40; i++) { const t = i / 40; bulb.push([0.05 + 0.47 * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2) ** 1.7, t * 0.8]); }
        const inside = (h) => bulb.filter(([, y]) => y <= h).map(([r, y]) => [Math.max(r - 0.045, 0.012), y]);
        const top = [...inside(0.34), [0.26, 0.3], [0.1, 0.24], [0, 0.22]];
        const heap = [[0, 0.5], [0.05, 0.46], [0.2, 0.33], [0.36, 0.2], [0.455, 0.12], [0.46, 0.02], [0, 0.02]];
        const half = (up) => { const g = turned(bulb, glass); if (!up) g.rotation.x = Math.PI; return g; };
        const g = group(half(true), half(false), turned(top, M.accent), at(turned(heap, M.accent), 0, -0.8, 0), mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.5, 16), M.accent, 0, -0.2, 0),
            disc(0.72, 0.15, M.body, 0, 0.9, 0, 0.05), disc(0.58, 0.07, M.steel, 0, 0.8, 0, 0.02), disc(0.72, 0.15, M.body, 0, -0.9, 0, 0.05), disc(0.58, 0.07, M.steel, 0, -0.8, 0, 0.02), ring(0.075, 0.03, M.steel, 0, 0, 0));
        g.children.at(-1).rotation.x = Math.PI / 2;
        for (const a of [0.35, 0.35 + Math.PI * 2 / 3, 0.35 + Math.PI * 4 / 3]) {
            const x = Math.sin(a) * 0.62, z = Math.cos(a) * 0.62;
            g.add(mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.7, 32), M.steel, x, 0, z), ball(0.075, M.body, x, 0.76, z), ball(0.075, M.body, x, -0.76, z));
        }
        return at(g, 0, 1.0, 0, 0, 0, -0.16);
    },
    dashboard: () => {
        const torso = new THREE.Shape(); torso.moveTo(-0.66, -0.5); torso.bezierCurveTo(-0.66, 0.12, -0.34, 0.24, 0, 0.24); torso.bezierCurveTo(0.34, 0.24, 0.66, 0.12, 0.66, -0.5); torso.closePath();
        const s = group(solid(shieldShape(0.42), 0.2, M.accent, 0, 0, 0, 0.05), tick(0.45, M.pale, 0, -0.01, 0.12, 0.05));
        return group(at(solid(torso, 0.5, M.body, 0, 0, 0, 0.12), -0.12, 0.56, 0), ball(0.4, M.body, -0.12, 1.17, 0), at(s, 0.5, 0.52, 0.42));
    },
    developer: () => { // an access badge on its strap
        const person = new THREE.Shape(); person.moveTo(-0.3, -0.26); person.bezierCurveTo(-0.3, 0.02, -0.16, 0.08, 0, 0.08); person.bezierCurveTo(0.16, 0.08, 0.3, 0.02, 0.3, -0.26); person.closePath();
        const card = group(solid(rounded(1.24, 1.62, 0.13), 0.12, M.body, 0, 0, 0, 0.035), box(0.36, 0.09, 0.05, M.dark, 0, 0.66, 0.05, 0.04),
            solid(rounded(0.84, 0.76, 0.08), 0.05, M.dark, 0, 0.13, 0.06, 0.018), solid(person, 0.12, M.accent, 0, 0.03, 0.11, 0.03), ball(0.155, M.accent, 0, 0.29, 0.11),
            line(0.84, M.pale, -0.42, -0.42, 0.06, 0.09), line(0.54, M.steel, -0.42, -0.58, 0.06, 0.06));
        const clip = group(box(0.2, 0.34, 0.1, M.steel, 0, 0.82, 0.02, 0.04), ring(0.12, 0.03, M.steel, 0, 1.06, 0.02));
        const strap = [-1, 1].map((s) => { const b = box(0.17, 0.86, 0.035, M.accent, s * 0.15, 1.46, -0.01, 0.015); b.rotation.z = -s * 0.36; return b; });
        return at(group(card, clip, ...strap), 0, 0.85, 0, -0.06, 0, 0.05);
    },
    score: () => {
        const arc = (a, b, m, r = 0.78, t = 0.13) => { const x = ring(r, t, m, 0, 0, 0, b - a); x.rotation.z = a; return x; };
        const needle = group(solid(poly([-0.07, 0], [0.07, 0], [0, 0.66]), 0.09, M.pale, 0, 0, 0, 0.018)); needle.rotation.z = -0.62;
        return at(group(arc(-0.18, 0.95, M.accent), arc(1.03, 2.1, M.steel), arc(2.18, Math.PI + 0.18, M.body), at(group(needle), 0, 0, 0.1), coin(0.17, 0.26, M.accent, 0, 0, 0.06, 0.05), box(1.86, 0.16, 0.44, M.body, 0, -0.32, 0, 0.06)), 0, 0.5, 0);
    },
    learn: () => {
        const leaf = (s, m, w, h, y) => { const c = new THREE.Shape(); c.moveTo(0, 0); c.bezierCurveTo(0.3, 0.2, 0.62, 0.16, w, 0.06); c.lineTo(w, 0.06 - h); c.bezierCurveTo(0.62, 0.16 - h, 0.3, 0.2 - h, 0, -h); c.closePath(); const o = solid(c, 1.24, m, 0, y, 0, 0.015); o.scale.x = s; return o; };
        const parts = [];
        for (const s of [-1, 1]) parts.push(leaf(s, M.accent, 1.0, 0.08, -0.07), leaf(s, M.pale, 0.93, 0.13, 0.06));
        const book = at(group(...parts), 0, 0.86, 0.05, 0.62, 0, 0);
        parts.filter((p) => p.material === M.pale).forEach((p) => { p.geometry.scale(1, 1, 0.94); });
        const cap = group(at(box(0.92, 0.07, 0.92, M.body, 0, 0, 0, 0.03), 0, 0, 0, 0, Math.PI / 4, 0), disc(0.33, 0.2, M.dark, 0, -0.13, 0, 0.03), tube([[0, 0.05, 0], [0.34, 0.06, 0.2], [0.44, -0.1, 0.26], [0.45, -0.32, 0.27]], 0.022, M.accent), ball(0.06, M.accent, 0.45, -0.34, 0.27));
        return group(book, at(cap, 0, 1.72, -0.1, 0.2, 0, -0.08), at(box(0.3, 0.5, 0.3, M.dark, 0, 0, 0, 0.05), 0, 0.25, -0.2));
    },
    settings: () => {
        const knobs = [[-0.5, 0.28, M.steel], [0, -0.22, M.accent], [0.5, 0.42, M.steel]];
        const g = group(box(1.7, 1.6, 0.24, M.body, 0, 0, 0, 0.12));
        knobs.forEach(([x, y, m]) => g.add(box(0.1, 1.16, 0.05, M.dark, x, 0, 0.12, 0.024), box(0.32, 0.2, 0.2, m, x, y, 0.2, 0.06), box(0.24, 0.025, 0.03, m === M.accent ? M.pale : M.dark, x, y, 0.3, 0.01)));
        return at(g, 0, 0.92, 0);
    },
};
function gearSeal() { const s = gear(0.36, 14, 0.14, M.accent, 0.001); return s; }
