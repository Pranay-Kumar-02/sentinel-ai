// The ring of days: the last 31 days engraved round the Earth, today in front. A day on
// which something was checked in this browser carries a light.

import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Quaternion, SRGBColorSpace, Vector2, Vector3 } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { DAYS } from "./days";
import { folded, sheet } from "./materials";

const STEP = (Math.PI * 2) / DAYS, IN = 1.30, OUT = 1.50, HIGH = 0.022, N = 372;

function engraving(sharp, big, now) {
    const w = big, h = big / 48, date = (i) => { const d = new Date(now); d.setDate(d.getDate() - i); return d; };
    const draw = (paint) => (g) => {
        g.fillStyle = paint ? "#23292d" : "#ffffff"; g.fillRect(0, 0, w, h);
        const mark = paint ? "#c9dbe2" : "#000000", soft = paint ? "#5c6a72" : "#303030";
        g.textAlign = "center"; g.textBaseline = "middle";
        for (let i = 0; i < DAYS; i++) {
            const x = (((-i * STEP) / (Math.PI * 2) + 1) % 1) * w, unit = w / DAYS, d = date(i);
            for (const o of [-w, 0, w]) {
                g.fillStyle = mark;
                g.font = `560 ${h * 0.36}px 'Archivo Variable', sans-serif`; g.fillText(String(d.getDate()), x + o, h * 0.54);
                if (i === 0 || i === DAYS - 1 || d.getDate() === 1) { g.fillStyle = "#8fa3ac"; g.font = `500 ${h * 0.19}px 'Archivo Variable', sans-serif`; g.fillText(d.toLocaleDateString("en-GB", { month: "short" }), x + o, h * 0.88); }
                // Every hour of the day has its own line, every sixth a longer one.
                for (let k = 0; k < 24; k++) { const hx = x + o + (k / 24 - 0.5) * unit, six = k % 6 === 0; g.fillStyle = k === 0 ? mark : soft; g.fillRect(hx - (k === 0 ? 1.6 : 0.8) * (w / 8192), h * 0.06, (k === 0 ? 3.2 : 1.6) * (w / 8192), h * (k === 0 ? 0.20 : six ? 0.13 : 0.07)); }
            }
        }
        g.fillStyle = soft; g.fillRect(0, h * 0.035, w, Math.max(1, h * 0.008));
    };
    const make = (paint) => { const t = new CanvasTexture(sheet(w, h, draw(paint))); t.anisotropy = sharp; if (paint) t.colorSpace = SRGBColorSpace; return t; };
    return { paint: make(true), deep: make(false) };
}

export function createRing(wear, sharp, most, now = Date.now()) {
    const all = new Group(), cut = engraving(sharp, Math.min(8192, most), now), shapes = [], made = [];
    const metal = (name, m) => { m.name = `ring-${name}`; folded(m); made.push(m); return m; };
    // The face that carries the days, then the body with its steps and bevels.
    const at = new Float32Array((N + 1) * 6), uv = new Float32Array((N + 1) * 4), up = new Float32Array((N + 1) * 6), tan = new Float32Array((N + 1) * 8), index = [];
    const r0 = IN + 0.022, r1 = OUT - 0.052;
    for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        [[r0, 1], [r1, 0]].forEach(([r, v], k) => { const j = i * 2 + k; at.set([Math.sin(a) * r, HIGH, Math.cos(a) * r], j * 3); up.set([0, 1, 0], j * 3); uv.set([i / N, v], j * 2); tan.set([Math.cos(a), 0, -Math.sin(a), 1], j * 4); });
        if (i < N) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const face = new BufferGeometry();
    face.setAttribute("position", new BufferAttribute(at, 3)); face.setAttribute("normal", new BufferAttribute(up, 3)); face.setAttribute("uv", new BufferAttribute(uv, 2)); face.setAttribute("tangent", new BufferAttribute(tan, 4)); face.setIndex(index);
    const line = [[IN, -0.020], [IN, 0.028], [IN + 0.004, 0.032], [IN + 0.018, 0.032], [r0, 0.028], [r0, HIGH - 0.004], [r1, HIGH - 0.004], [r1, 0.012], [r1 + 0.026, 0.012], [r1 + 0.026, 0.024], [r1 + 0.030, 0.028], [OUT - 0.006, 0.020], [OUT, 0.013], [OUT, -0.010], [OUT - 0.008, -0.018], [IN, -0.020]];
    // Each edge keeps its own light, so the steps stay sharp.
    const sharpLine = line.flatMap((p, i) => (i === 0 || i === line.length - 1 ? [p] : [p, p])), body = new LatheGeometry(sharpLine.map((p) => new Vector2(...p)), N);
    const p = body.attributes.position, nor = body.attributes.normal, per = sharpLine.length;
    for (let i = 0; i < p.count; i++) { const seg = Math.floor((i % per) / 2), [a, b] = [line[seg], line[seg + 1]], n = new Vector2(a[1] - b[1], b[0] - a[0]).normalize(), r = Math.hypot(p.getX(i), p.getZ(i)); nor.setXYZ(i, (n.x * p.getX(i)) / r, n.y, (n.x * p.getZ(i)) / r); }
    // The lathe winds its triangles by the direction of the outline; they must face outwards.
    const ix = body.index, [t0, t1, t2] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, ix.getX(k)));
    if (t1.sub(t0).cross(t2.sub(t0)).dot(new Vector3().fromBufferAttribute(nor, ix.getX(0))) < 0) for (let i = 0; i < ix.count; i += 3) { const k = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, k); }
    const steel = metal("steel", new MeshStandardMaterial({ color: 0x737d83, metalness: 1, roughness: 0.27, roughnessMap: wear }));
    all.add(new Mesh(face, metal("face", new MeshPhysicalMaterial({ color: 0xffffff, map: cut.paint, bumpMap: cut.deep, bumpScale: 2.4, metalness: 0.85, roughness: 0.36, anisotropy: 0.6 }))), new Mesh(body, steel));
    // One light in the groove for each day.
    const lamp = new RoundedBoxGeometry(0.17, 0.011, 0.015, 2, 0.004), off = metal("off", new MeshStandardMaterial({ color: 0x14191c, metalness: 0.6, roughness: 0.3 })), on = metal("on", new MeshBasicMaterial({ color: new Color(0.26, 0.84, 1.0).multiplyScalar(3.2) }));
    const dark = new InstancedMesh(lamp, off, DAYS), lit = new InstancedMesh(lamp, on, DAYS), m = new Matrix4(), q = new Quaternion(), y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
    dark.frustumCulled = lit.frustumCulled = false;
    all.add(dark, lit); shapes.push(face, body, lamp);
    const place = (mesh, i, slot) => { const a = -slot * STEP; mesh.setMatrixAt(i, m.compose(new Vector3(Math.sin(a) * (r1 + 0.013), 0.0165, Math.cos(a) * (r1 + 0.013)), q.setFromAxisAngle(y, a), one)); };
    let counts = [];
    function days(list) {
        counts = list; let a = 0, b = 0;
        for (let i = 0; i < DAYS; i++) { if (list[i] > 0) place(lit, a++, i); else place(dark, b++, i); }
        lit.count = a; dark.count = b; lit.instanceMatrix.needsUpdate = dark.instanceMatrix.needsUpdate = true;
    }
    days(new Array(DAYS).fill(0));
    return { all, days, counts: () => counts, step: STEP, dispose() { shapes.forEach((g) => g.dispose()); made.forEach((x) => x.dispose()); lit.dispose(); dark.dispose(); cut.paint.dispose(); cut.deep.dispose(); } };
}
