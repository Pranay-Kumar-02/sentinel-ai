// The steel ring the globe floats over. It is a clock and a chart: 24 hours engraved round it, and on
// each hour a bar as tall as the number of attack events counted in it. The running hour is in front.

import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, ShaderMaterial, SRGBColorSpace, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ADDED } from "../../CommandCenter/world/earth";
import { FOLD, folded, sheet } from "../../CommandCenter/world/materials";

const HOURS = 24, STEP = (Math.PI * 2) / HOURS, N = 360, Y = -1.0, BARS = 1.262, TALL = 0.25;
// The engraved face leans towards the viewer: [radius, height] of its upper and lower edge.
const TOP = [1.372, Y + 0.002], LOW = [1.474, Y - 0.072];

function engraving(sharp, big) {
    const w = big, h = Math.round(big / 72);
    const draw = (paint) => (g) => {
        g.fillStyle = paint ? "#1d2327" : "#ffffff"; g.fillRect(0, 0, w, h);
        const unit = w / HOURS;
        g.textAlign = "center"; g.textBaseline = "middle";
        for (let k = 0; k < HOURS; k++) {
            const x = k * unit;
            for (const o of [0, w]) {
                g.fillStyle = paint ? (k % 6 === 0 ? "#f2fbff" : "#a9bcc4") : "#000000";
                g.font = `600 ${h * 0.46}px 'Archivo Variable', sans-serif`;
                g.fillText(`${String(k).padStart(2, "0")}:00`, x + o, h * 0.56);
            }
            // Ten minutes between two lines; the half hour is longer.
            for (let m = 1; m < 6; m++) { g.fillStyle = paint ? "#6f8088" : "#202020"; const mx = x + (m / 6) * unit; if (m === 1 || m === 5) continue; g.fillRect(mx - w / 8192, h * 0.12, (w / 8192) * 2, h * (m === 3 ? 0.4 : 0.22)); }
        }
    };
    const make = (paint) => { const t = new CanvasTexture(sheet(w, h, draw(paint))); t.anisotropy = sharp; if (paint) t.colorSpace = SRGBColorSpace; return t; };
    return { paint: make(true), deep: make(false) };
}

/** The steel body: each edge keeps its own light, so the steps stay sharp. */
function body(line) {
    const sharp = line.flatMap((p, i) => (i === 0 || i === line.length - 1 ? [p] : [p, p])), g = new LatheGeometry(sharp.map((p) => new Vector2(...p)), N), p = g.attributes.position, nor = g.attributes.normal, per = sharp.length;
    for (let i = 0; i < p.count; i++) { const seg = Math.floor((i % per) / 2), a = line[seg], b = line[seg + 1], n = new Vector2(a[1] - b[1], b[0] - a[0]).normalize(), r = Math.hypot(p.getX(i), p.getZ(i)); nor.setXYZ(i, (n.x * p.getX(i)) / r, n.y, (n.x * p.getZ(i)) / r); }
    // The lathe winds its triangles by the direction of the outline; they must face outwards.
    const ix = g.index, [t0, t1, t2] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, ix.getX(k)));
    if (t1.sub(t0).cross(t2.sub(t0)).dot(new Vector3().fromBufferAttribute(nor, ix.getX(0))) < 0) for (let i = 0; i < ix.count; i += 3) { const k = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, k); }
    return g;
}

export function createDais(wear, sharp, most) {
    const all = new Group(), ring = new Group(), cut = engraving(sharp, Math.min(8192, most)), made = [], shapes = [];
    const metal = (name, m) => { m.name = `dais-${name}`; folded(m); made.push(m); return m; };
    all.add(ring);

    // ── The engraved face ──
    const at = new Float32Array((N + 1) * 6), uv = new Float32Array((N + 1) * 4), up = new Float32Array((N + 1) * 6), index = [], lean = new Vector2(TOP[1] - LOW[1], LOW[0] - TOP[0]).normalize();
    for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        [[TOP, 1], [LOW, 0]].forEach(([[r, y], v], k) => { const j = i * 2 + k; at.set([s * r, y, c * r], j * 3); up.set([s * lean.x, lean.y, c * lean.x], j * 3); uv.set([i / N, v], j * 2); });
        if (i < N) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const face = new BufferGeometry();
    face.setAttribute("position", new BufferAttribute(at, 3)); face.setAttribute("normal", new BufferAttribute(up, 3)); face.setAttribute("uv", new BufferAttribute(uv, 2)); face.setIndex(index);
    const paint = metal("face", new MeshPhysicalMaterial({ color: 0xffffff, map: cut.paint, bumpMap: cut.deep, bumpScale: 2, metalness: 0.7, roughness: 0.42, emissive: new Color(0x9fdcec), emissiveMap: cut.paint, emissiveIntensity: 1.25 }));

    // ── The body: a groove for the bars between two raised edges, and a foot ──
    const steel = body([[1.10, Y - 0.10], [1.10, Y - 0.006], [1.106, Y], [1.176, Y], [1.182, Y - 0.006], [1.182, Y - 0.026], [1.342, Y - 0.026], [1.342, Y - 0.004], [1.348, Y + 0.002], TOP, LOW, [1.486, Y - 0.074], [1.492, Y - 0.082], [1.492, Y - 0.112], [1.47, Y - 0.128], [1.12, Y - 0.128]]);
    const shine = metal("steel", new MeshStandardMaterial({ color: 0x6b757b, metalness: 1, roughness: 0.34, roughnessMap: wear }));
    ring.add(new Mesh(face, paint)); all.add(new Mesh(steel, shine));

    // ── The bars ──
    const block = new RoundedBoxGeometry(0.115, 1, 0.022, 3, 0.005).translate(0, 0.5, 0), tall = new InstancedBufferAttribute(new Float32Array(HOURS * 2), 2);
    block.setAttribute("aTall", tall);
    const share = { uGrow: { value: 0 }, uSee: { value: 1 } };
    // Smoked glass with light in it: bright at the top edge, dim at the foot. aTall: height, and 1 for the running hour.
    const glass = new ShaderMaterial({
        uniforms: share,
        vertexShader: `attribute vec2 aTall; uniform float uGrow; varying vec2 vTall; varying vec3 vN, vW; varying float vY; void main() {
          float k = clamp(uGrow * 1.7 - float(gl_InstanceID) * 0.028, 0.0, 1.0); k = 1.0 - pow(1.0 - k, 3.0);
          vTall = aTall; vec3 p = position; p.y *= max(aTall.x * k, 0.0001); vY = position.y;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying vec2 vTall; varying vec3 vN, vW; varying float vY; uniform float uSee; ${FOLD} void main() {
          vec3 v = normalize(cameraPosition - vW), n = normalize(vN); float edge = pow(1.0 - max(dot(n, v), 0.0), 2.5), top = smoothstep(0.55, 1.0, n.y);
          float far = (1.0 - vY) * vTall.x, tip = exp(-far * 60.0);
          vec3 cold = vec3(0.20, 0.70, 0.92), c = vec3(0.008, 0.016, 0.020) + cold * (0.025 + 0.13 * vY * vY) + mix(cold, vec3(1.0), 0.45) * (top * 0.9 + tip * 0.45) + cold * edge * 0.12;
          // The running hour is not over: it is outlined, not filled.
          if (vTall.y > 0.5) c = mix(cold, vec3(1.0), 0.55) * (0.03 + top * 1.5 + tip * 0.9 + 0.14 * step(0.5, fract(vW.y * 70.0)));
          gl_FragColor = vec4(fold(c * uSee), 1.0); }`,
    });
    // A bar stands between the mark of its hour and the next.
    const bars = new InstancedMesh(block, glass, HOURS), m = new Matrix4(), q = new Quaternion(), y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
    for (let k = 0; k < HOURS; k++) bars.setMatrixAt(k, m.compose(new Vector3(Math.sin((k + 0.5) * STEP) * BARS, Y - 0.026, Math.cos((k + 0.5) * STEP) * BARS), q.setFromAxisAngle(y, (k + 0.5) * STEP), one));
    bars.frustumCulled = false; bars.visible = false; ring.add(bars);

    // ── The floor: light from the globe falls on it and fades into the dark ──
    const ground = new ShaderMaterial({
        transparent: true, depthWrite: false, blending: AdditiveBlending, ...ADDED, uniforms: share,
        vertexShader: "varying vec2 vAt; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: `varying vec2 vAt; uniform float uSee; ${FOLD} void main() {
          float r = length(vAt), w = fwidth(r), a = atan(vAt.x, vAt.y);
          float pool = exp(-r * r * 0.34) * 0.052, shade = smoothstep(1.46, 1.72, r) * 0.75 + 0.25 * step(r, 1.1);
          float line = 0.0; for (int i = 0; i < 4; i++) { float at = 1.86 + float(i) * 0.46; line += smoothstep(w * 1.3, 0.0, abs(r - at)) * exp(-float(i) * 0.75); }
          float spoke = smoothstep(0.004 / max(r, 0.5) + fwidth(a), 0.0, abs(fract(a / 6.28318 * 24.0 + 0.5) - 0.5) * 6.28318 / 24.0) * smoothstep(1.86, 1.9, r) * exp(-(r - 1.86) * 2.6);
          vec3 c = vec3(0.10, 0.36, 0.46) * (pool * shade + (line * 0.05 + spoke * 0.035) * smoothstep(3.6, 1.6, r));
          gl_FragColor = vec4(fold(c * uSee), 1.0); }`,
    });
    const disc = new CircleGeometry(4.6, 96).rotateX(-Math.PI / 2), floor = new Mesh(disc, ground);
    floor.position.y = Y - 0.13; floor.renderOrder = -1; all.add(floor);
    shapes.push(face, steel, block, disc);

    let front = 0;
    return {
        all, ring, share, STEP,
        /** hours: [{ t (seconds), n }], oldest first; the last one is still running. */
        hours(list) {
            const last = list.slice(-HOURS), most = Math.max(1, ...last.map((h) => h.n));
            tall.array.fill(0);
            last.forEach((h, i) => { const k = new Date(h.t * 1000).getUTCHours(); tall.setXY(k, (h.n / most) * TALL, i === last.length - 1 ? 1 : 0); });
            tall.needsUpdate = true; bars.visible = last.length > 0;
        },
        /** Brings the time that is shown to the front. */
        turn(t) { const d = new Date(t * 1000); front = d.getUTCHours() + d.getUTCMinutes() / 60; ring.rotation.y = -front * STEP; },
        dispose() { shapes.forEach((g) => g.dispose()); made.forEach((x) => x.dispose()); glass.dispose(); ground.dispose(); bars.dispose(); cut.paint.dispose(); cut.deep.dispose(); },
    };
}
