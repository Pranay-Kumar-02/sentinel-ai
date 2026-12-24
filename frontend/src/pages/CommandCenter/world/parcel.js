// What someone sent: a sealed black box with a red-hot trail. The shield catches it. Light then
// passes through it from top to bottom, and what was hidden inside can be seen.

import { BoxGeometry, Color, CylinderGeometry, Group, IcosahedronGeometry, LineCurve3, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RingGeometry, ShaderMaterial, TorusGeometry, TubeGeometry, Vector3, DoubleSide } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ADDED } from "./earth";
import { FOLD, folded, ICE, merged } from "./materials";
import { FROM, HIT, RADIUS } from "./shield";

export const SIDE = 0.074;
const TRAIL = 1.7;

export function createParcel(wear) {
    const group = new Group(), box = new Group(), made = [], shapes = [];
    const share = { uCut: { value: 9 }, uHeat: { value: 1 }, uLong: { value: 1 }, uGlow: { value: 1 } };
    const add = (shape, material, order = 0) => { const m = new Mesh(shape, material); m.renderOrder = order; shapes.push(shape); if (!made.includes(material)) made.push(material); box.add(m); return m; };
    // Above the cut only a trace is left of the walls.
    const cut = (name, options, ghost) => {
        const m = folded(new MeshStandardMaterial({ roughnessMap: wear, ...options, ...(ghost ? { ...ADDED, side: DoubleSide } : {}) }), (s) => {
            Object.assign(s.uniforms, share);
            s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz - modelMatrix[3].xyz;");
            s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; uniform float uCut, uHeat;")
                .replace("#include <clipping_planes_fragment>", ghost ? "if (vAt.y < uCut) discard;" : "if (vAt.y > uCut) discard;")
                .replace("#include <opaque_fragment>", ghost ? `float nv = abs(dot(normalize(vNormal), normalize(vViewPosition))); outgoingLight = vec3(0.26, 0.84, 1.0) * (0.0005 + pow(1.0 - nv, 4.0) * 0.05) + vec3(0.6, 0.95, 1.0) * exp(-(vAt.y - uCut) * 420.0) * 0.02; diffuseColor.a = 1.0;\n#include <opaque_fragment>`
                    : `float hot = uHeat * smoothstep(${(SIDE * 0.62).toFixed(4)}, ${(-SIDE * 0.86).toFixed(4)}, dot(vAt, vec3(${FROM.toArray().map((x) => x.toFixed(4)).join()}))); outgoingLight += vec3(1.0, 0.20, 0.05) * pow(hot, 3.0) * 1.6 + vec3(0.6, 0.95, 1.0) * exp(-(uCut - vAt.y) * 900.0) * 1.1;\n#include <opaque_fragment>`);
        });
        m.name = `parcel-${name}${ghost ? "-ghost" : ""}`;
        return m;
    };
    const put = (g, x, y, z, q) => g.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), q ?? new Quaternion(), new Vector3(1, 1, 1)));
    const half = SIDE / 2, faces = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((v) => new Vector3(...v));
    // Four plates on each side, with a seam between them, and a lid of screws on each corner.
    const plates = [], trim = [], z = new Vector3(0, 0, 1), y = new Vector3(0, 1, 0);
    for (const f of faces) {
        const q = new Quaternion().setFromUnitVectors(z, f), move = (g, a, b, c) => put(put(g, a, b, c), 0, 0, 0, q);
        for (const a of [-1, 1]) for (const b of [-1, 1]) plates.push(move(new RoundedBoxGeometry(half * 0.83, half * 0.83, SIDE * 0.07, 3, SIDE * 0.012), a * half * 0.44, b * half * 0.44, half * 0.955));
        trim.push(move(new CylinderGeometry(half * 0.20, half * 0.22, SIDE * 0.03, 40).rotateX(Math.PI / 2), 0, 0, half * 1.03), move(new TorusGeometry(half * 0.27, SIDE * 0.006, 10, 48), 0, 0, half * 1.02));
        for (const a of [-1, 1]) for (const b of [-1, 1]) trim.push(move(new CylinderGeometry(SIDE * 0.016, SIDE * 0.018, SIDE * 0.016, 6).rotateX(Math.PI / 2), a * half * 0.72, b * half * 0.72, half * 1.05), move(new BoxGeometry(half * 0.34, SIDE * 0.006, SIDE * 0.004), a * half * 0.44, b * half * 0.24, half * 1.026));
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) trim.push(put(new RoundedBoxGeometry(half * 0.26, half * 0.26, half * 0.26, 3, half * 0.05), a * half * 0.93, b * half * 0.93, c * half * 0.93));
    const body = new RoundedBoxGeometry(SIDE * 0.94, SIDE * 0.94, SIDE * 0.94, 3, SIDE * 0.03), plate = merged(plates), metal = merged(trim);
    const dark = { color: 0x0d1114, metalness: 0.9, roughness: 0.42 };
    const solid = [add(body, cut("body", { color: 0x050607, metalness: 0.6, roughness: 0.6 })), add(plate, cut("plate", dark)), add(metal, cut("trim", { color: 0x59646b, metalness: 1, roughness: 0.24 }))];
    solid.forEach((m) => { m.castShadow = m.receiveShadow = true; });
    const ghost = cut("shell", {}, true);
    add(plate, ghost, 6); add(metal, ghost, 6);
    // Inside: a red core in a cage.
    const red = folded(new MeshBasicMaterial({ color: new Color(1, 0.10, 0.10).multiplyScalar(5) })), cage = folded(new MeshStandardMaterial({ color: 0x7c868c, metalness: 1, roughness: 0.22 }));
    red.name = "parcel-core"; cage.name = "parcel-cage";
    const core = add(new IcosahedronGeometry(SIDE * 0.115, 0), red), bars = [];
    for (let i = 0; i < 3; i++) bars.push(new TorusGeometry(SIDE * (0.215 + i * 0.035), SIDE * 0.009, 10, 72).applyQuaternion(new Quaternion().setFromAxisAngle(new Vector3(i === 0, i === 1, i === 2).normalize(), 1.1 + i * 0.7)));
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) { const d = new Vector3(a, b, c).normalize(), long = SIDE * 0.42; bars.push(put(new CylinderGeometry(SIDE * 0.008, SIDE * 0.012, long, 8), ...d.clone().multiplyScalar(SIDE * 0.14 + long / 2).toArray(), new Quaternion().setFromUnitVectors(y, d))); }
    add(merged(bars), cage);
    // It came corner first.
    box.quaternion.setFromUnitVectors(new Vector3(1, 1, 1).normalize(), FROM);
    group.add(box);

    // The plane of light.
    const beam = new Mesh(new RingGeometry(SIDE * 0.985, SIDE * 1.0, 96).rotateX(-Math.PI / 2), new MeshBasicMaterial({ ...ADDED, side: DoubleSide, color: ICE.clone().multiplyScalar(0.9) }));
    const pane = new Mesh(new RingGeometry(0, SIDE * 0.985, 96).rotateX(-Math.PI / 2), new MeshBasicMaterial({ ...ADDED, side: DoubleSide, color: ICE.clone().multiplyScalar(0.0012) }));
    for (const m of [beam, pane]) { m.renderOrder = 7; shapes.push(m.geometry); made.push(m.material); group.add(m); }

    // The trail, and the spark where it is stopped.
    const path = new LineCurve3(new Vector3(), FROM.clone().multiplyScalar(TRAIL)), trail = new Group();
    for (const [r, power] of [[0.0034, 1.7], [0.016, 0.10]]) {
        const g = new TubeGeometry(path, 40, r, 12), m = new ShaderMaterial({
            ...ADDED, uniforms: share, vertexShader: "varying vec2 vUv; varying vec3 vN, vV; void main() { vUv = uv; vec4 w = modelViewMatrix * vec4(position, 1.0); vV = -normalize(w.xyz); vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * w; }",
            fragmentShader: `varying vec2 vUv; varying vec3 vN, vV; uniform float uLong, uGlow; ${FOLD} void main() { float s = vUv.x / max(uLong, 0.001); float k = pow(max(1.0 - s, 0.0), 2.6) * pow(max(dot(vN, vV), 0.0), 2.0) * smoothstep(0.0, 0.012, vUv.x); gl_FragColor = vec4(fold(mix(vec3(1.0, 0.10, 0.03), vec3(1.0, 0.42, 0.20), k) * k * uGlow * ${power.toFixed(2)}), 1.0); }`,
        });
        const t = new Mesh(g, m); t.renderOrder = 4; shapes.push(g); made.push(m); trail.add(t);
    }
    const spark = new Mesh(new PlaneGeometry(0.62, 0.62), new ShaderMaterial({
        ...ADDED, uniforms: { uFire: { value: 1 } }, vertexShader: "varying vec2 vUv; void main() { vUv = uv; vec4 m = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); m.xy += position.xy; gl_Position = projectionMatrix * m; }",
        fragmentShader: `varying vec2 vUv; uniform float uFire; ${FOLD} void main() { float d = length(vUv - 0.5) * 2.0; gl_FragColor = vec4(fold((vec3(1.0, 0.72, 0.52) * exp(-d * d * 420.0) * 6.0 + vec3(1.0, 0.30, 0.12) * exp(-d * 13.0) * 0.55 * smoothstep(1.0, 0.5, d)) * uFire), 1.0); }`,
    }));
    spark.position.copy(HIT).multiplyScalar(RADIUS + 0.012); spark.renderOrder = 5; shapes.push(spark.geometry); made.push(spark.material);
    group.add(trail);
    const rest = HIT.clone().multiplyScalar(RADIUS + 0.012).addScaledVector(FROM, SIDE * 0.80), all = new Group();
    all.add(group, spark);
    return {
        all, group, rest, core,
        /** away: how far it still is. trail and fire: how bright. scan: how far the light has gone through. */
        step({ away, trail: bright, fire, heat, scan, see }) {
            all.visible = see > 0.01;
            group.position.copy(rest).addScaledVector(FROM, away);
            box.visible = see > 0.01;
            trail.visible = bright > 0.004; share.uGlow.value = bright * see; share.uHeat.value = heat;
            spark.visible = fire > 0.004; spark.material.uniforms.uFire.value = fire * see;
            const at = SIDE * 0.93 * (1 - scan * 2); share.uCut.value = scan > 0.001 ? at : 9;
            beam.visible = pane.visible = scan > 0.001 && scan < 0.999; beam.position.y = pane.position.y = at;
            const wide = Math.sqrt(Math.max(0.05, 1 - (at / (SIDE * 1.05)) ** 2)); beam.scale.set(wide, 1, wide); pane.scale.set(wide, 1, wide);
            red.color.setRGB(1, 0.10, 0.10).multiplyScalar(1.0 + 1.6 * scan);
        },
        dispose() { shapes.forEach((g) => g.dispose()); made.forEach((m) => m.dispose()); },
    };
}
