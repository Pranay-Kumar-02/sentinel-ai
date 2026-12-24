// The shield: 2,252 glass cells round the Earth, each a hexagon with bevelled edges (twelve are
// pentagons, a ball cannot do without). All of them are one mesh; the graphics chip lifts,
// turns and lights every cell by itself.

import { BufferAttribute, BufferGeometry, IcosahedronGeometry, Mesh, MeshStandardMaterial, Vector3, Vector4 } from "three";
import { folded } from "./materials";

export const RADIUS = 1.075, THICK = 0.0115, HOLES = 7, WAVES = 4;
/** Where the shield is struck, and where from. */
export const HIT = new Vector3(-0.70, 0.62, 0.36).normalize(), FROM = new Vector3(-0.62, 0.78, 0.10).normalize();
const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** The cells of a ball: { mid, ring } with corners in order. The dual of a finely cut icosahedron. */
export function cells(cut = 15) {
    const g = new IcosahedronGeometry(1, cut - 1), p = g.attributes.position, map = new Map(), key = (v) => `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`;
    for (let i = 0; i < p.count; i += 3) {
        const v = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k).normalize()), c = v[0].clone().add(v[1]).add(v[2]).normalize();
        for (const q of v) { const k = key(q); if (!map.has(k)) map.set(k, { mid: q, ring: [] }); map.get(k).ring.push(c); }
    }
    g.dispose();
    return [...map.values()].map(({ mid, ring }) => {
        const x = ring[0].clone().sub(mid).projectOnPlane(mid).normalize(), y = mid.clone().cross(x), a = (v) => Math.atan2(v.clone().sub(mid).dot(y), v.clone().sub(mid).dot(x));
        return { mid, ring: ring.sort((p1, p2) => a(p1) - a(p2)) };
    });
}

// A cell from the outside in: [how far out, how high, how much it is an edge].
const PROFILE = [[0.955, -1, 0.25], [0.955, 0.70, 0.7], [0.938, 1, 1], [0.900, 1, 1], [0.878, 0.35, 0.4]];

/** position: from the middle of the cell, aMid: that middle, aCell: edge, chance, height. */
export function shieldShape(list = cells()) {
    const rnd = seeded(11), turn = new Vector3(0.3, 0.5, 0.2), quads = list.reduce((n, c) => n + c.ring.length, 0), steps = PROFILE.length - 1;
    const count = quads * steps * 4 + quads + list.length, at = new Float32Array(count * 3), nor = new Int8Array(count * 4), mids = new Int16Array(count * 4), dat = new Uint8Array(count * 4), index = new Uint32Array(quads * (steps * 6 + 3));
    let v = 0, t = 0;
    const put = (off, high, n, mid, edge, rand) => {
        at.set([off.x, off.y, off.z], v * 3); nor.set([n.x * 127, n.y * 127, n.z * 127, 0], v * 4);
        mids.set([mid.x * 32767, mid.y * 32767, mid.z * 32767, 0], v * 4); dat.set([edge * 255, rand * 255, (high * 0.5 + 0.5) * 255, 0], v * 4);
        return v++;
    };
    for (const cell of list) {
        const spin = (q) => q.clone().applyAxisAngle(new Vector3(1, 0, 0), turn.x).applyAxisAngle(new Vector3(0, 1, 0), turn.y).applyAxisAngle(new Vector3(0, 0, 1), turn.z);
        const mid = spin(cell.mid), ring = cell.ring.map((q) => spin(q).sub(mid)), rand = rnd(), n = ring.length;
        for (let i = 0; i < n; i++) {
            const a = ring[i], b = ring[(i + 1) % n], out = a.clone().add(b).projectOnPlane(mid).normalize();
            for (let s = 0; s < steps; s++) {
                const [r0, h0, e0] = PROFILE[s], [r1, h1, e1] = PROFILE[s + 1], wide = a.length() * 0.866 * (r0 - r1), tall = (h1 - h0) * THICK, nrm = out.clone().multiplyScalar(tall).addScaledVector(mid, wide).normalize();
                const k = [put(a.clone().multiplyScalar(r0), h0, nrm, mid, e0, rand), put(b.clone().multiplyScalar(r0), h0, nrm, mid, e0, rand), put(b.clone().multiplyScalar(r1), h1, nrm, mid, e1, rand), put(a.clone().multiplyScalar(r1), h1, nrm, mid, e1, rand)];
                index.set([k[0], k[1], k[2], k[0], k[2], k[3]], t); t += 6;
            }
        }
        const [r, h] = PROFILE[steps], c = put(new Vector3(), h, mid, mid, 0, rand), first = v;
        ring.forEach((q) => put(q.clone().multiplyScalar(r), h, mid, mid, 0, rand));
        for (let i = 0; i < n; i++) { index.set([c, first + i, first + ((i + 1) % n)], t); t += 3; }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(at, 3));
    g.setAttribute("normal", new BufferAttribute(nor, 4, true));
    g.setAttribute("aMid", new BufferAttribute(mids, 4, true));
    g.setAttribute("aCell", new BufferAttribute(dat, 4, true));
    g.setIndex(new BufferAttribute(index, 1));
    return g;
}

/** Up to seven cells near one another, the ones that stand open for new flaws. */
export function holes(list, toward, count = HOLES) {
    const near = list.map((c) => c.mid.clone().applyAxisAngle(new Vector3(1, 0, 0), 0.3).applyAxisAngle(new Vector3(0, 1, 0), 0.5).applyAxisAngle(new Vector3(0, 0, 1), 0.2)).map((m) => ({ m, a: m.angleTo(toward) })).filter((c) => c.a < 0.56).sort((a, b) => a.a - b.a), out = [];
    // No two of them touch.
    for (const { m } of near) { if (out.every((o) => o.angleTo(m) > 0.25)) out.push(m); if (out.length === count) break; }
    return out;
}

export function createShield(toward) {
    const list = cells(), shape = shieldShape(list), open = holes(list, toward);
    const share = {
        uHit: { value: HIT.clone() }, uHold: { value: 0 }, uOpen: { value: 0 }, uBurst: { value: 0 }, uBuild: { value: 1 }, uSee: { value: 1 }, uPoint: { value: new Vector4(0, 0, 1, 0) },
        uWave: { value: Array.from({ length: WAVES }, () => new Vector4(0, 0, 1, 9)) }, uHole: { value: Array.from({ length: HOLES }, (_, i) => new Vector4(...(open[i] ?? HIT).toArray(), 1)) }, uRed: { value: 0 },
    };
    const glass = folded(new MeshStandardMaterial({ color: 0x0a1a20, metalness: 0.25, roughness: 0.13, transparent: true, depthWrite: false }), (s) => {
        Object.assign(s.uniforms, share);
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
          attribute vec4 aMid, aCell; varying vec4 vCell; varying float vFar;
          uniform vec3 uHit; uniform float uHold, uOpen, uBurst, uBuild, uRed; uniform vec4 uPoint, uWave[${WAVES}], uHole[${HOLES}];
          vec3 about(vec3 p, vec3 k, float a) { float c = cos(a), s = sin(a); return p * c + cross(k, p) * s + k * dot(k, p) * (1.0 - c); }
          vec3 gMid, gAxis; float gTilt, gLift, gSize, gAct, gRed;
          void cell() {
            gMid = normalize(aMid.xyz); float chance = aCell.y, a = acos(clamp(dot(gMid, uHit), -1.0, 1.0));
            float near = exp(-a * a * 3.4), held = exp(-(a - 0.52) * (a - 0.52) * 60.0) * 0.8 + exp(-(a - 0.86) * (a - 0.86) * 80.0) * 0.45;
            gAct = min(1.0, near * (0.62 + 0.5 * chance) + held * (0.55 + chance * 0.6)) * uHold;
            float kick = 0.0;
            for (int i = 0; i < ${WAVES}; i++) { float age = uWave[i].w; if (age > 3.0) continue; float d = acos(clamp(dot(gMid, uWave[i].xyz), -1.0, 1.0)) - age * 1.15, w = exp(-d * d * 90.0) * exp(-age * 1.5) * (0.7 + 0.5 * chance); gAct += w; kick += w; }
            float p = acos(clamp(dot(gMid, uPoint.xyz), -1.0, 1.0)); gAct += exp(-p * p * 60.0) * uPoint.w * (0.45 + 0.4 * chance);
            gAxis = normalize(cross(gMid, vec3(chance - 0.5, 1.0, 0.3 - chance)));
            // Opening: the cells near the strike lift first and highest.
            float lift = uOpen * (0.05 + 0.34 * near * (0.35 + chance)) + kick * 0.012;
            gTilt = uOpen * near * (chance - 0.5) * 0.7; gSize = 1.0 - 0.05 * uOpen;
            // Before it is built every cell waits further out, the last ones round the strike.
            float come = smoothstep(0.0, 0.42, uBuild * 1.42 - (1.0 - a / 3.1416) * 0.85 - chance * 0.15); lift += (1.0 - come) * (0.35 + 0.3 * chance); gTilt += (1.0 - come) * (chance - 0.5) * 2.4; gSize *= come;
            // Bursting open: they leave outwards and pass the reader.
            float go = max(0.0, uBurst * (1.25 + 0.5 * chance) - (1.0 - near) * 0.25); lift += go * go * 2.6; gTilt += go * (chance - 0.5) * 5.0;
            gRed = 0.0;
            if (uRed > 0.001) for (int i = 0; i < ${HOLES}; i++) { float d = distance(gMid, uHole[i].xyz), shut = uHole[i].w; if (shut > 1.5) continue; if (d < 0.02) { float left = 1.0 - shut; lift += left * 0.55; gTilt += left * 2.2; gSize *= smoothstep(0.0, 0.12, shut); gAct += smoothstep(0.75, 1.0, shut) * uRed * 0.80; } else { gRed += smoothstep(0.128, 0.084, d) * (1.0 - smoothstep(0.86, 1.0, shut)); gAct += exp(-d * d * 260.0) * smoothstep(0.86, 1.0, shut) * uRed * 0.5; } }
            gRed = min(gRed, 1.0) * uRed; gAct = min(gAct, 1.0); gLift = lift;
          }`)
            .replace("#include <beginnormal_vertex>", "cell(); vec3 objectNormal = about(normal, gAxis, gTilt);")
            .replace("#include <begin_vertex>", `vec3 off = position * gSize + gMid * (aCell.z * 2.0 - 1.0) * ${THICK};
              vec3 transformed = gMid * (${RADIUS} + gLift) + about(off, gAxis, gTilt); vCell = vec4(aCell.x, gAct, aCell.y, gRed); vFar = gLift;`);
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vCell; varying float vFar; uniform float uSee;").replace("#include <opaque_fragment>", `
          float nv = max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), rim = pow(1.0 - nv, 2.2), e = vCell.x, on = vCell.y, bad = vCell.w;
          float pane = 1.0 - step(0.02, e), near = smoothstep(0.03, 0.30, length(vViewPosition));
          outgoingLight = min(outgoingLight, vec3(1.6)) * (0.40 + 0.7 * e) + vec3(0.26, 0.84, 1.0) * (e * (0.012 + 0.78 * on * on) + pane * on * on * (0.012 + 0.07 * vCell.z)) + vec3(1.0) * e * pow(on, 6.0) * 0.55;
          outgoingLight += vec3(0.26, 0.84, 1.0) * e * 0.16 * smoothstep(0.02, 0.4, vFar);
          outgoingLight += vec3(1.0, 0.13, 0.10) * bad * bad * (e * 1.15 + pane * 0.09);
          diffuseColor.a = clamp(0.015 + rim * 0.15 + e * (0.06 + 0.74 * max(on, bad)) + max(on * on, bad * bad * 0.6) * 0.16 + smoothstep(0.0, 0.2, vFar) * e * 0.25, 0.0, 0.94) * uSee * near;
          #include <opaque_fragment>`);
    });
    glass.name = "cells";
    const mesh = new Mesh(shape, glass);
    mesh.renderOrder = 3; mesh.frustumCulled = false;
    let next = 0;
    return {
        mesh, share, open,
        /** A wave of light from a place on the shield. */
        wave(dir) { const w = share.uWave.value[next]; next = (next + 1) % WAVES; w.set(dir.x, dir.y, dir.z, 0); },
        step(dt) { for (const w of share.uWave.value) if (w.w < 9) w.w = w.w > 3 ? 9 : w.w + dt; },
        busy: () => share.uWave.value.some((w) => w.w < 9),
        /** How many cells are open, and how far they have been closed again, 0 to 1. */
        holes(count, fixed) { share.uHole.value.forEach((h, i) => { h.w = i < count ? Math.min(1, Math.max(0, fixed * (count + 0.6) - i)) : 2; }); },
        dispose() { shape.dispose(); glass.dispose(); },
    };
}
