// The rays: one for each real attack, from the country it came from to the country of the decoy it
// hit. The graphics chip moves them; the page only says when one starts. Everything is drawn in
// the globe's own space, so it turns with the Earth and vanishes behind it.

import { AddEquation, BufferAttribute, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, MaxEquation, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from "three";
import { ADDED } from "../../CommandCenter/world/earth";
import { FOLD } from "../../CommandCenter/world/materials";
import { onGlobe } from "../../CommandCenter/world/turn";

/** Low, medium, high: the site's cold light, amber and red. */
export const TONES = [new Color(0.24, 0.78, 1.0), new Color(1.0, 0.56, 0.12), new Color(1.0, 0.11, 0.15)];
/**
 * Dozens of rays meet over the same decoys. Of overlapping light only the brightest counts, so
 * a busy place stays a bundle of rays instead of burning out to white.
 */
export const BRIGHTEST = { ...ADDED, blendEquation: MaxEquation, blendEquationAlpha: AddEquation };
const MOST = 320, STEPS = 72;
/** Seconds a ray leaves a faint line behind after it has landed. */
const TRACE = 5;

// Where a ray is at s (0 to 1): along the shortest way over the ground, lifted, and a little to the
// side so that several attacks between the same two countries can be told apart.
const PATH = `
attribute vec3 aFrom, aTo; attribute vec4 aLook; attribute vec4 aWhen; uniform float uTime;
vec3 path(float s) {
  float a = acos(clamp(dot(aFrom, aTo), -1.0, 1.0)), k = sin(a);
  vec3 d = k < 1e-3 ? mix(aFrom, aTo, s) : (sin((1.0 - s) * a) * aFrom + sin(s * a) * aTo) / k;
  float up = sin(3.14159 * s);
  vec3 side = k < 1e-3 ? vec3(0.0) : normalize(cross(aFrom, aTo));
  d = normalize(d + side * aWhen.w * up * k * 0.09);
  return d * (1.002 + aWhen.z * pow(up, 0.86));
}`;

function attributes(geometry, names) {
    const made = {};
    for (const [name, size] of names) { const a = new InstancedBufferAttribute(new Float32Array(MOST * size), size); a.setUsage(DynamicDrawUsage); geometry.setAttribute(name, a); made[name] = a; }
    return made;
}

export function createRays() {
    const all = new Group(), share = { uTime: { value: 0 }, uSize: { value: new Vector2(1, 1) }, uWide: { value: 1 }, uSee: { value: 1 } };

    // ── The ray: a ribbon that always faces the viewer, a set number of pixels wide ──
    const strip = new InstancedBufferGeometry(), at = new Float32Array((STEPS + 1) * 6), index = [];
    for (let i = 0; i <= STEPS; i++) { at.set([i / STEPS, -1, 0, i / STEPS, 1, 0], i * 6); if (i < STEPS) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
    strip.setAttribute("position", new BufferAttribute(at, 3)); strip.setIndex(index); strip.instanceCount = MOST;
    const ray = attributes(strip, [["aFrom", 3], ["aTo", 3], ["aLook", 4], ["aWhen", 4], ["aFly", 1]]);
    const light = new ShaderMaterial({
        ...BRIGHTEST, uniforms: share, side: 2,
        vertexShader: `${PATH} attribute float aFly; uniform vec2 uSize; uniform float uWide; varying float vS, vAcross, vAge, vFly; varying vec4 vLook;
        void main() {
          float s = position.x, age = uTime - aWhen.x; vS = s; vAcross = position.y; vAge = age; vFly = aFly; vLook = aLook;
          // Nothing to draw before the start and after the last glow: the ribbon folds into a point outside the picture.
          if (age < 0.0 || age > aFly + ${TRACE.toFixed(1)} || aFly <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          mat4 m = projectionMatrix * modelViewMatrix;
          vec4 p = m * vec4(path(s), 1.0), q = m * vec4(path(min(1.0, s + 0.01)), 1.0), r = m * vec4(path(max(0.0, s - 0.01)), 1.0);
          vec2 dir = (q.xy / q.w - r.xy / r.w) * uSize; float l = length(dir); dir = l < 1e-4 ? vec2(1.0, 0.0) : dir / l;
          // Wider at the head than at the tail.
          float head = age / aFly, near = exp(-abs(head - s) * 9.0);
          float w = uWide * aLook.a * (2.6 + 2.8 * near);
          p.xy += vec2(-dir.y, dir.x) * position.y * w * 2.0 / uSize * p.w;
          gl_Position = p;
        }`,
        fragmentShader: `uniform float uSee; varying float vS, vAcross, vAge, vFly; varying vec4 vLook; ${FOLD}
        void main() {
          float head = vAge / vFly, back = head - vS, x = vAcross * vAcross;
          if (back < 0.0) discard;
          float core = exp(-x * 30.0), halo = exp(-x * 4.6) * (1.0 - x);
          float tail = exp(-back * 5.2), tip = exp(-back * back * 2600.0);
          float after = clamp(1.0 - (vAge - vFly) / ${TRACE.toFixed(1)}, 0.0, 1.0);
          vec3 c = vLook.rgb * (tail * (core * 1.7 + halo * 0.16) + core * 0.11 * after * after);
          c += mix(vLook.rgb, vec3(1.0), 0.55) * tip * (core * 5.0 + halo * 0.5) * step(head, 1.02);
          gl_FragColor = vec4(fold(c * uSee), 1.0);
        }`,
    });
    const rays = new Mesh(strip, light);
    rays.frustumCulled = false; rays.renderOrder = 5;

    // ── On the ground: a point that lights up where it starts, rings where it hits ──
    const flat = new InstancedBufferGeometry(), plane = new PlaneGeometry(2, 2);
    flat.setIndex(plane.index); flat.setAttribute("position", plane.attributes.position); flat.instanceCount = MOST * 2;
    const spots = {};
    for (const [name, size] of [["aAt", 3], ["aLook", 4], ["aWhen", 2]]) { const a = new InstancedBufferAttribute(new Float32Array(MOST * 2 * size), size); a.setUsage(DynamicDrawUsage); flat.setAttribute(name, a); spots[name] = a; }
    const mark = new ShaderMaterial({
        ...BRIGHTEST, uniforms: share, side: 2,
        vertexShader: `attribute vec3 aAt; attribute vec4 aLook; attribute vec2 aWhen; uniform float uTime; varying vec2 vAt; varying float vAge, vHit; varying vec3 vTone;
        void main() {
          float age = uTime - aWhen.x; vHit = aWhen.y; vAge = age / mix(1.1, 1.7, vHit); vAt = position.xy; vTone = aLook.rgb;
          if (vAge < 0.0 || vAge > 1.0 || aWhen.x <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 up = normalize(aAt), side = normalize(cross(vec3(0.0, 1.0, 0.0), up)), top = cross(up, side);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(up * 1.004 + (side * position.x + top * position.y) * aLook.a, 1.0);
        }`,
        fragmentShader: `uniform float uSee; varying vec2 vAt; varying float vAge, vHit; varying vec3 vTone; ${FOLD}
        void main() {
          float r = length(vAt); if (r > 1.0) discard;
          float w = fwidth(r) * 1.2, open = 1.0 - pow(1.0 - vAge, 3.0), gone = pow(1.0 - vAge, 1.6);
          // Hit: a flash and two rings that open one after the other. Start: a small light.
          float ring = smoothstep(w + 0.02, 0.0, abs(r - open * 0.96)) + 0.55 * smoothstep(w + 0.02, 0.0, abs(r - open * 0.55));
          float flash = exp(-r * r * 26.0) * pow(1.0 - vAge, 5.0) * 1.7, wash = smoothstep(open, 0.0, r) * 0.05;
          float hit = (ring * 0.8 + wash) * gone + flash;
          float start = exp(-r * r * 9.0) * sin(3.14159 * pow(vAge, 0.45)) * 0.7;
          gl_FragColor = vec4(fold(mix(vTone, vec3(1.0), 0.14) * mix(start, hit, vHit) * uSee), 1.0);
        }`,
    });
    const marks = new Mesh(flat, mark);
    marks.frustumCulled = false; marks.renderOrder = 4;
    all.add(marks, rays);

    let next = 0, over = 0;
    const from = new Vector3(), to = new Vector3();
    /** One attribute may be written many times before a frame; only what changed is sent. */
    const wrote = (a, i, n) => { a.addUpdateRange(i * a.itemSize, n * a.itemSize); a.needsUpdate = true; };

    return {
        all, share, light, mark, TRACE,
        /** Starts one attack. origin, target: [lon, lat]. Returns the seconds until it lands. */
        fire(origin, target, band, { still = false, delay = 0 } = {}) {
            const i = next; next = (next + 1) % MOST;
            onGlobe(origin[0], origin[1], from); onGlobe(target[0], target[1], to);
            const angle = from.angleTo(to), here = angle < 0.01, tone = TONES[band], start = share.uTime.value + delay + 0.0001;
            // Far ways take longer, but not in proportion.
            const fly = here ? 0.35 : 1.05 + Math.pow(angle / Math.PI, 0.7) * 1.9;
            const spread = (n) => { const x = Math.sin((next + over * 7.13) * n) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
            over += 1;
            const high = 0.04 + 0.35 * Math.pow(angle / Math.PI, 1.05);
            ray.aFrom.setXYZ(i, from.x, from.y, from.z); ray.aTo.setXYZ(i, to.x, to.y, to.z);
            ray.aLook.setXYZW(i, tone.r, tone.g, tone.b, band === 2 ? 1.35 : band === 1 ? 1.05 : 0.9);
            // Without motion the ray is shown at once as a whole, already landed.
            ray.aWhen.setXYZW(i, still ? start - fly : start, 0, high * (1 + spread(12.9898) * 0.16), spread(78.233));
            ray.aFly.setX(i, here ? 0 : fly);
            for (const a of Object.values(ray)) wrote(a, i, 1);
            const j = i * 2, size = band === 2 ? 0.115 : band === 1 ? 0.085 : 0.068;
            spots.aAt.setXYZ(j, from.x, from.y, from.z); spots.aAt.setXYZ(j + 1, to.x, to.y, to.z);
            spots.aLook.setXYZW(j, tone.r, tone.g, tone.b, 0.02); spots.aLook.setXYZW(j + 1, tone.r, tone.g, tone.b, size);
            spots.aWhen.setXY(j, start, 0); spots.aWhen.setXY(j + 1, still ? start - 0.5 : start + fly * 0.985, 1);
            for (const a of Object.values(spots)) wrote(a, j, 2);
            return fly;
        },
        /** After a drawn frame: what was sent need not be sent again. */
        sent() { for (const a of [...Object.values(ray), ...Object.values(spots)]) a.clearUpdateRanges(); },
        clear() { ray.aFly.array.fill(0); spots.aWhen.array.fill(0); ray.aFly.clearUpdateRanges(); spots.aWhen.clearUpdateRanges(); ray.aFly.needsUpdate = spots.aWhen.needsUpdate = true; },
        dispose() { strip.dispose(); flat.dispose(); plane.dispose(); light.dispose(); mark.dispose(); },
    };
}
