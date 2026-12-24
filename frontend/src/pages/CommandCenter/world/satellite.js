// The satellite that looks down on names and domains. Modelled in code: foil, radiators, a
// telescope, a dish, star trackers and two wings of solar cells.

import { BoxGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, RepeatWrapping, ShaderMaterial, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ADDED } from "./earth";
import { FOLD, folded, merged, seeded, sheet } from "./materials";

/** Crinkled foil: many small facets, each leaning its own way. */
const crinkles = (sharp) => {
    const rnd = seeded(5), t = new CanvasTexture(sheet(512, 512, (g, w, h) => {
        g.fillStyle = "#808080"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) {
            const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 120, a = rnd() * 6.28, d = g.createLinearGradient(x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r), k = 0.05 + rnd() * 0.13;
            d.addColorStop(0, `rgba(0,0,0,${k})`); d.addColorStop(1, `rgba(255,255,255,${k})`); g.fillStyle = d;
            for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.beginPath(); for (let j = 0; j < 4; j++) { const b = a + j * 1.57 + (((i * 7 + j * 13) % 10) / 10 - 0.5); g.lineTo(x + ox + Math.cos(b) * r, y + oy + Math.sin(b) * r * 0.7); } g.fill(); }
        }
    }));
    t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(1.7, 1.7); t.anisotropy = sharp;
    return t;
};
/** One panel: 9 by 6 cells with cut corners, silver fingers and three bus bars each. */
const cellSheet = (sharp) => {
    const rnd = seeded(9), t = new CanvasTexture(sheet(1152, 768, (g, w, h) => {
        g.fillStyle = "#4d565d"; g.fillRect(0, 0, w, h);
        const c = 128;
        for (let y = 0; y < h; y += c) for (let x = 0; x < w; x += c) {
            const k = rnd(), cut = 14; g.fillStyle = `rgb(${7 + k * 5}, ${15 + k * 9}, ${40 + k * 20})`;
            g.beginPath(); g.moveTo(x + 3 + cut, y + 3); g.lineTo(x + c - 3 - cut, y + 3); g.lineTo(x + c - 3, y + 3 + cut); g.lineTo(x + c - 3, y + c - 3 - cut); g.lineTo(x + c - 3 - cut, y + c - 3); g.lineTo(x + 3 + cut, y + c - 3); g.lineTo(x + 3, y + c - 3 - cut); g.lineTo(x + 3, y + 3 + cut); g.fill();
            g.fillStyle = "rgba(130,155,185,0.10)"; for (let i = 8; i < c - 6; i += 5) g.fillRect(x + 4, y + i, c - 8, 1);
            g.fillStyle = "rgba(170,182,192,0.55)"; for (const i of [0.22, 0.5, 0.78]) g.fillRect(x + c * i - 1, y + 3, 2, c - 6);
        }
    }));
    t.colorSpace = SRGBColorSpace; t.anisotropy = sharp;
    return t;
};

const Q = (axis, a) => new Quaternion().setFromAxisAngle(axis, a), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const at = (g, x, y, z, q = new Quaternion()) => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(1, 1, 1)));
const rod = (a, b, r, n = 8) => { const d = b.clone().sub(a), l = d.length(); return at(new CylinderGeometry(r, r, l, n), ...a.clone().addScaledVector(d, 0.5).toArray(), new Quaternion().setFromUnitVectors(Y, d.normalize())); };
const V = (...a) => new Vector3(...a);

export function createSatellite(wear, sharp) {
    const all = new Group(), foil = crinkles(sharp), cells = cellSheet(sharp), parts = {}, made = [], shapes = [];
    const material = (name, m) => { m.name = `sat-${name}`; folded(m); made.push(m); return m; };
    const M = {
        foil: material("foil", new MeshStandardMaterial({ color: 0x1c2125, metalness: 1, roughness: 0.36, bumpMap: foil, bumpScale: 2.2 })),
        gold: material("gold", new MeshStandardMaterial({ color: 0x9a7238, metalness: 1, roughness: 0.34, bumpMap: foil, bumpScale: 2.4 })),
        steel: material("steel", new MeshStandardMaterial({ color: 0x9aa4aa, metalness: 1, roughness: 0.26, roughnessMap: wear })),
        black: material("black", new MeshStandardMaterial({ color: 0x0b0e10, metalness: 0.7, roughness: 0.46 })),
        white: material("white", new MeshStandardMaterial({ color: 0xb8bfc3, metalness: 0.1, roughness: 0.5, side: DoubleSide })),
        cells: material("cells", new MeshPhysicalMaterial({ map: cells, metalness: 0.2, roughness: 0.38, specularIntensity: 0.22, envMapIntensity: 0.8 })),
        lens: material("lens", new MeshPhysicalMaterial({ color: 0x05131a, metalness: 0.2, roughness: 0.03, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.6, emissive: new Color(0.02, 0.10, 0.13) })),
    };
    const add = (name, ...list) => (parts[name] ??= []).push(...list);

    // The body, with its frame, and a screw every few centimetres.
    add("foil", new RoundedBoxGeometry(1.0, 1.25, 1.0, 3, 0.03));
    add("gold", at(new RoundedBoxGeometry(0.82, 0.24, 0.82, 3, 0.03), 0, 0.74, 0));
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
        add("steel", at(new BoxGeometry(0.055, 1.29, 0.055), a * 0.495, 0, b * 0.495), at(new BoxGeometry(1.0, 0.05, 0.05), 0, a * 0.62, b * 0.5), at(new BoxGeometry(0.05, 0.05, 1.0), a * 0.5, b * 0.62, 0));
        for (let i = 0; i < 9; i++) add("black", at(new CylinderGeometry(0.010, 0.010, 0.012, 6), a * 0.495, -0.56 + i * 0.14, b * 0.525, Q(X, Math.PI / 2)));
    }
    // Radiators with their slats, front and back.
    for (const s of [-1, 1]) {
        add("steel", at(new BoxGeometry(0.76, 0.98, 0.02), 0, 0.02, s * 0.515));
        for (let i = 0; i < 16; i++) add("white", at(new BoxGeometry(0.68, 0.036, 0.012), 0, -0.42 + i * 0.058, s * 0.532, Q(X, s * -0.5)));
    }
    // The telescope looks straight down.
    add("black", at(new CylinderGeometry(0.36, 0.36, 0.62, 64), 0, -0.93, 0), at(new LatheGeometry([[0.36, 0], [0.40, 0.02], [0.40, -0.30], [0.385, -0.31], [0.375, -0.30], [0.36, 0.0], [0.33, 0.02]].map((p) => new Vector2(...p)), 64), 0, -1.22, 0));
    for (const h of [-0.70, -0.80, -1.02, -1.18]) add("steel", at(new TorusGeometry(0.368, 0.012, 10, 72), 0, h, 0, Q(X, Math.PI / 2)));
    for (let i = 0; i < 12; i++) add("steel", at(new BoxGeometry(0.018, 0.34, 0.03), Math.sin(i * 0.5236) * 0.372, -0.91, Math.cos(i * 0.5236) * 0.372, Q(Y, i * 0.5236)));
    for (let i = 0; i < 4; i++) add("black", at(new TorusGeometry(0.33 - i * 0.02, 0.012, 8, 64), 0, -1.47 + i * 0.05, 0, Q(X, Math.PI / 2)));
    add("lens", at(new SphereGeometry(0.62, 64, 24, 0, Math.PI * 2, 0, 0.53), 0, -0.76, 0, Q(X, Math.PI)));
    // Two star trackers, boxes, cables, small nozzles.
    for (const s of [-1, 1]) {
        const q = new Quaternion().setFromUnitVectors(Y, V(s * 0.6, 1, 0.35).normalize());
        add("black", at(new CylinderGeometry(0.095, 0.062, 0.20, 32, 1, true), s * 0.30, 0.98, 0.18, q), at(new CylinderGeometry(0.06, 0.07, 0.12, 24), s * 0.24, 0.88, 0.145, q));
        add("steel", at(new TorusGeometry(0.095, 0.007, 8, 40), s * 0.352, 1.064, 0.21, q.clone().multiply(Q(X, Math.PI / 2))));
        add("steel", at(new RoundedBoxGeometry(0.22, 0.13, 0.10, 2, 0.015), s * 0.20, -0.30, 0.56), at(new RoundedBoxGeometry(0.10, 0.26, 0.10, 2, 0.015), s * 0.54, -0.36, 0.26));
        for (const z of [-1, 1]) add("steel", at(new CylinderGeometry(0.022, 0.05, 0.10, 20, 1, true), s * 0.44, -0.68, z * 0.44), at(new CylinderGeometry(0.03, 0.03, 0.05, 16), s * 0.44, -0.63, z * 0.44));
        add("steel", rod(V(s * 0.38, 0.86, -0.36), V(s * 0.62, 1.95, -0.52), 0.006));
    }
    // The dish on its arm.
    const dish = Array.from({ length: 22 }, (_, i) => { const r = (i / 21) * 0.44; return new Vector2(r, r * r * 0.62); }), lean = Q(X, 0.95).multiply(Q(Z, -0.3)), hub = V(0.05, 1.12, 0.52), out = V(0, 1, 0).applyQuaternion(lean);
    add("white", at(new LatheGeometry(dish, 72), ...hub.toArray(), lean));
    add("steel", at(new TorusGeometry(0.44, 0.008, 8, 80), ...hub.clone().addScaledVector(out, 0.12).toArray(), lean.clone().multiply(Q(X, Math.PI / 2))), rod(V(0.05, 0.82, 0.30), hub, 0.028, 16));
    const feed = hub.clone().addScaledVector(out, 0.40);
    for (let i = 0; i < 3; i++) add("steel", rod(V(Math.sin(i * 2.094) * 0.36, 0.08, Math.cos(i * 2.094) * 0.36).applyQuaternion(lean).add(hub), feed, 0.006));
    add("black", at(new CylinderGeometry(0.035, 0.05, 0.09, 20), ...feed.toArray(), lean));

    // Wings: three panels each, with hinges, a frame and ribs on the back.
    const face = [];
    for (const s of [-1, 1]) {
        const q = Q(X, -0.42), turn = (g) => at(g, 0, 0.18, 0, q);
        for (const z of [-1, 1]) add("steel", turn(rod(V(s * 0.5, 0, 0), V(s * 0.86, 0, z * 0.30), 0.016, 12)));
        add("steel", turn(at(new CylinderGeometry(0.05, 0.05, 0.12, 24), s * 0.55, 0, 0, Q(Z, Math.PI / 2))));
        for (let i = 0; i < 3; i++) {
            const x = s * (1.46 + i * 1.23);
            const g = new BoxGeometry(1.16, 0.022, 0.80); face.push(turn(at(new BoxGeometry(1.13, 0.002, 0.77), x, 0.0125, 0)));
            add("black", turn(at(g, x, 0, 0)));
            for (const z of [-1, 1]) add("steel", turn(at(new BoxGeometry(1.18, 0.034, 0.018), x, 0, z * 0.405)), turn(at(new CylinderGeometry(0.018, 0.018, 0.09, 14), x - s * 0.615, 0, z * 0.26, Q(X, Math.PI / 2))));
            for (const e of [-1, 1]) add("steel", turn(at(new BoxGeometry(0.018, 0.034, 0.80), x + e * 0.585, 0, 0)));
            for (let k = 0; k < 5; k++) add("steel", turn(at(new BoxGeometry(0.012, 0.03, 0.78), x - 0.46 + k * 0.23, -0.022, 0)));
        }
    }
    add("cells", ...face);
    for (const [name, list] of Object.entries(parts)) {
        const g = merged(list), m = new Mesh(g, M[name]);
        m.castShadow = m.receiveShadow = true; shapes.push(g); all.add(m);
    }
    // What it looks at: a cone of faint light.
    const cone = new Mesh(new ConeGeometry(1, 1, 96, 1, true).translate(0, -0.5, 0), new ShaderMaterial({
        ...ADDED, side: DoubleSide, uniforms: { uSee: { value: 1 } }, vertexShader: "varying vec3 vN, vV; varying float vY; void main() { vY = -position.y; vec4 w = modelViewMatrix * vec4(position, 1.0); vV = -normalize(w.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * w; }",
        fragmentShader: `varying vec3 vN, vV; varying float vY; uniform float uSee; ${FOLD} void main() { float e = 1.0 - abs(dot(normalize(vN), vV)); gl_FragColor = vec4(fold(vec3(0.26, 0.84, 1.0) * (pow(e, 5.0) * 0.045 + 0.0004) * smoothstep(0.02, 0.12, vY) * pow(max(1.0 - vY, 0.0), 1.3) * 1.6 * uSee), 1.0); }`,
    }));
    cone.renderOrder = 6; shapes.push(cone.geometry); made.push(cone.material);
    return { all, cone, dispose() { shapes.forEach((g) => g.dispose()); made.forEach((m) => m.dispose()); foil.dispose(); cells.dispose(); } };
}
