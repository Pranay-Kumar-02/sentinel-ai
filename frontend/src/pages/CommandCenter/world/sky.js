// What is behind the Earth: the sun, and the real stars, each where it stands right now.
// Stars: Yale Bright Star Catalogue, public domain.

import { BufferAttribute, BufferGeometry, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3 } from "three";
import { ADDED } from "./earth";
import { FOLD } from "./materials";
import { onGlobe } from "./turn";

/** Right ascension, declination, brightness and warmth of each star, in hundredths. */
export function readStars(buffer) {
    const raw = new Int16Array(buffer), n = raw.length / 4, out = [];
    for (let i = 0; i < n; i++) out.push({ ra: (raw[i * 4] < 0 ? raw[i * 4] + 65536 : raw[i * 4]) / 100, dec: raw[i * 4 + 1] / 100, bright: raw[i * 4 + 2] / 100, kelvin: raw[i * 4 + 3] * 10 });
    return out;
}

export function createSky(buffer) {
    const list = readStars(buffer), at = new Float32Array(list.length * 3), look = new Float32Array(list.length * 4), v = new Vector3();
    list.forEach((s, i) => {
        onGlobe(s.ra, s.dec, v).multiplyScalar(50).toArray(at, i * 3);
        const warm = Math.min(1, Math.max(0, (9500 - s.kelvin) / 6000));
        look.set([0.72 + warm * 0.28, 0.86 - warm * 0.08, 1.0 - warm * 0.38, Math.pow(10, -0.4 * (s.bright - 1.2) * 0.62)], i * 4);
    });
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(at, 3));
    shape.setAttribute("aLook", new BufferAttribute(look, 4));
    const share = { uSize: { value: 1 }, uSee: { value: 1 }, uPower: { value: 1 } };
    const dots = new ShaderMaterial({
        ...ADDED, uniforms: share,
        vertexShader: "attribute vec4 aLook; uniform float uSize; varying vec4 vLook; void main() { vLook = aLook; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize * (1.7 + 1.9 * min(1.0, aLook.a)); }",
        fragmentShader: `varying vec4 vLook; uniform float uSee; ${FOLD} void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(fold(vLook.rgb * min(1.6, vLook.a * 1.5 + 0.03) * exp(-d * d * 3.2) * smoothstep(1.0, 0.7, d) * uSee), 1.0); }`,
    });
    const stars = new Points(shape, dots);
    stars.renderOrder = -3; stars.frustumCulled = false;

    const disc = new ShaderMaterial({
        ...ADDED, uniforms: share,
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; vec4 m = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); m.xy += position.xy; gl_Position = projectionMatrix * m; }",
        fragmentShader: `varying vec2 vUv; uniform float uPower; ${FOLD} void main() { vec2 q = (vUv - 0.5) * 2.0; float d = length(q), a = atan(q.y, q.x);
          float rays = pow(abs(sin(a * 3.0 + 0.4)), 90.0) * 0.5 + pow(abs(sin(a * 7.0 + 1.9)), 60.0) * 0.18;
          vec3 c = vec3(1.0, 0.97, 0.92) * (smoothstep(0.040, 0.032, d) * 50.0 + exp(-d * 26.0) * 5.0) + vec3(1.0, 0.86, 0.70) * (exp(-d * 8.0) * 0.36 + rays * exp(-d * 9.0) * 0.9);
          gl_FragColor = vec4(fold(c * uPower * smoothstep(1.0, 0.55, d)), 1.0); }`,
    });
    const sun = new Mesh(new PlaneGeometry(20, 20), disc);
    sun.renderOrder = -2; sun.frustumCulled = false;
    return { stars, sun, share, dispose() { shape.dispose(); dots.dispose(); sun.geometry.dispose(); disc.dispose(); } };
}
