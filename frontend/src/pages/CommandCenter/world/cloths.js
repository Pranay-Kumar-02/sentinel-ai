// The four draped sheets and the live cover. The shapes come from clothWorker.js;
// here they get a satin surface: long threads that draw every light out across them.

import { BufferAttribute, BufferGeometry, DoubleSide, Group, InterleavedBuffer, InterleavedBufferAttribute, Mesh, MeshPhysicalMaterial } from "three";
import { FLOOR, SIZES } from "../cloth";
import { folded, standIn } from "./materials";

const f = (x) => Number(x).toFixed(4);
const INKS = [[0.0050, 0.0062, 0.0074], [0.0016, 0.0105, 0.0140], [0.0170, 0.0195, 0.0220], [0.0090, 0.0104, 0.0120], [0.0100, 0.0115, 0.0132]];

function satin(share) {
    const m = new MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.46, ior: 1.62, anisotropy: 0.82, sheen: 1, sheenRoughness: 0.42, sheenColor: 0x27343a, side: DoubleSide });
    m.name = "satin";
    return folded(m, (s) => {
        Object.assign(s.uniforms, share);
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
            attribute vec3 aTan; attribute vec4 aAt; attribute float aSheet;
            uniform float uTime, uGust;
            varying vec3 vTan, vHere; varying vec4 vAt; varying float vSheet;`)
            .replace("#include <begin_vertex>", `vec3 transformed = position;
            if (aSheet < 3.5) {
              // Only what hangs free may sway: not the top, and not what lies on the floor.
              float free = smoothstep(-0.10, -0.70, transformed.y) * smoothstep(${f(FLOOR + 0.03)}, ${f(FLOOR + 0.40)}, transformed.y), a = atan(transformed.z, transformed.x);
              float w = sin(uTime * 0.7 + a * 3.0) * 0.6 + sin(uTime * 1.13 - a * 5.0 + transformed.y * 2.0) * 0.4;
              transformed.xz += normalize(transformed.xz + 1e-5) * free * w * 0.034 * uGust;
            }
            vTan = normalize(normalMatrix * aTan); vAt = aAt; vSheet = aSheet; vHere = transformed;`);
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
            varying vec3 vTan, vHere; varying vec4 vAt; varying float vSheet;
            uniform float uShow, uDim; uniform vec3 uInks[5];
            float hash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
            float noise1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }`)
            .replace("#include <normal_fragment_begin>", `
            float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
            vec3 normal = normalize(vNormal); if (dot(normal, vViewPosition) < 0.0) normal = -normal;
            vec3 t = normalize(vTan - normal * dot(normal, vTan)), b = cross(normal, t);
            int sheet = int(vSheet + 0.5);
            float size = sheet == 0 ? ${f(SIZES[0])} : sheet == 1 ? ${f(SIZES[1])} : sheet == 2 ? ${f(SIZES[2])} : sheet == 3 ? ${f(SIZES[3])} : ${f(SIZES[4])};
            vec2 at = vAt.xy * size;
            float slub = noise1(vec2(at.x * 7.0 + vSheet * 5.0, at.y * 240.0)) * 0.55 + noise1(vec2(at.x * 19.0, at.y * 560.0)) * 0.45;
            float dense = at.y * 300.0, near1 = 1.0 - smoothstep(0.22, 0.60, fwidth(dense));
            normal = normalize(normal + b * sin(dense * 6.2832) * near1 * 0.07 + b * (slub - 0.5) * 0.016);
            // The hem: turned over once and sewn down with a visible stitch.
            vec2 q = min(at, size - at); float edge = min(q.x, q.y), px = fwidth(edge) * 1.2, along = q.x < q.y ? at.y : at.x;
            vec3 outward = q.x < q.y ? t * (at.x < size * 0.5 ? -1.0 : 1.0) : b * (at.y < size * 0.5 ? -1.0 : 1.0);
            float ditch = smoothstep(0.006 + px, 0.0, abs(edge - 0.030)), hem = smoothstep(0.010, 0.0, edge), step1 = fract(along * 58.0);
            float stitch = smoothstep(0.0017 + px, 0.0006, abs(edge - 0.026)) * smoothstep(0.0, 0.12, step1) * smoothstep(0.74, 0.62, step1) / (1.0 + px * 260.0);
            normal = normalize(normal - outward * ditch * 0.24 + outward * hem * 0.7);
            mat3 tbn = mat3(t, b, normal);
            vec3 nonPerturbedNormal = normal;
            diffuseColor.rgb = uInks[sheet] * (1.0 - 0.3 * ditch) + stitch * 0.02;
            float sky = vAt.z, key = vAt.w;
            if (sheet == 4) { sky = mix(sky, 1.0, uShow); key = mix(key, 1.0, uShow); }`)
            .replace("#include <aomap_fragment>", `
            sky *= sky * 0.55 + 0.45;
            reflectedLight.indirectDiffuse *= sky * 0.42;
            reflectedLight.indirectSpecular *= mix(sky, 1.0, 0.12) * (0.66 + 0.14 * slub);
            reflectedLight.directDiffuse *= mix(key, 1.0, 0.25);
            reflectedLight.directSpecular *= mix(key, 1.0, 0.15) * (0.92 + 0.16 * slub);
            #ifdef USE_SHEEN
              sheenSpecularIndirect *= sky * 0.4; sheenSpecularDirect *= mix(key, 1.0, 0.2);
            #endif`)
            .replace("#include <opaque_fragment>", `outgoingLight *= uDim;
            diffuseColor.a = sheet == 4 ? 1.0 - smoothstep(1.75, 2.35, vHere.y) : 1.0;
            #include <opaque_fragment>`);
    });
}

const net = (m) => { const o = new Uint32Array((m - 1) ** 2 * 6); for (let j = 0, k = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++, k += 6) { const a = j * m + i, b = a + m; o.set([a, b, a + 1, a + 1, b, b + 1], k); } return new BufferAttribute(o, 1); };

/** file: a promise of the packed sheets. `ready` resolves once the worker has unfolded them. */
export function createCloths(file, onError) {
    const share = { uTime: { value: 0 }, uGust: { value: 0 }, uShow: { value: 0 }, uDim: { value: 1 }, uInks: { value: INKS.flat() } };
    share.uInks.value = Float32Array.from(INKS.flat());
    const group = new Group(), under = satin(share), over = satin(share);
    over.transparent = true;
    const veil = { on: true, phase: "rest", show: 0 }, worker = new Worker(new URL("../clothWorker.js", import.meta.url), { type: "module" });
    let cover, buffer, room, asked = false, owed = 0;

    const cloth = (values, index, material) => {
        const g = new BufferGeometry(), shared = new InterleavedBuffer(values, 14);
        [["position", 3, 0], ["normal", 3, 3], ["aTan", 3, 6], ["aAt", 4, 9], ["aSheet", 1, 13]].forEach(([n, size, at]) => g.setAttribute(n, new InterleavedBufferAttribute(shared, size, at)));
        g.setIndex(index);
        const m = new Mesh(g, material);
        m.frustumCulled = false; m.receiveShadow = true;
        group.add(m);
        return [m, shared];
    };
    const ready = new Promise((resolve) => {
        worker.onerror = () => onError("The cloth could not be worked out.");
        worker.onmessage = ({ data }) => {
            if (data.error) { onError(data.error); return; }
            if (data.sheets) {
                const mesh = net(data.fine);
                group.remove(...early);
                data.sheets.forEach((s, i) => { cloth(s, mesh, under)[0].renderOrder = 4 - i; });
                [cover, buffer] = cloth(data.cover, net(data.coverFine), over);
                cover.castShadow = true; cover.renderOrder = 6;
                room = new Float32Array(data.cover.length);
                resolve(data.ground);
                return;
            }
            asked = false;
            room = data.room;
            if (data.moved) { buffer.array.set(room); buffer.needsUpdate = true; veil.moved = true; }
            // The answer of a step sent before the cover was thrown again is out of date.
            if (veil.stale) veil.stale = false;
            else Object.assign(veil, { on: data.on, phase: data.phase, show: data.show });
        };
    });
    file.then((b) => worker.postMessage({ file: b }), () => onError("The cloth could not be loaded."));
    // Stand-ins, so the satin can be prepared before the sheets are there.
    const early = [under, over].map((m) => new Mesh(standIn("position", "normal"), m));
    group.add(...early);

    return {
        group, veil, ready,
        step(dt, time, gust, dim) {
            Object.assign(share.uTime, { value: time }); share.uGust.value = gust; share.uDim.value = dim; share.uShow.value = veil.show;
            if (cover) cover.visible = veil.on;
            if (!veil.on || !room) return;
            owed = Math.min(owed + dt, 0.05);
            if (!asked) { asked = true; const r = room; room = null; worker.postMessage({ dt: owed, room: r }, [r.buffer]); owed = 0; }
        },
        /** Throws the cover over the lock again; it is pulled away after a moment. */
        throwOver() { if (veil.on) return; worker.postMessage({ cover: true }); Object.assign(veil, { on: true, phase: "fall", show: 1, stale: asked }); },
        dispose() { worker.terminate(); group.children.forEach((m) => m.geometry.dispose()); under.dispose(); over.dispose(); },
    };
}
