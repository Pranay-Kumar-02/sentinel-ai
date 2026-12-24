// What lies on the Earth: thin borders and coasts, a light where attacks come from, and a marked
// station over each country in which decoys were hit. Lines: Natural Earth, public domain.

import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, LineSegments, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from "three";
import { ADDED } from "../../CommandCenter/world/earth";
import { FOLD } from "../../CommandCenter/world/materials";
import { onGlobe } from "../../CommandCenter/world/turn";
import { BRIGHTEST } from "./rays";

const PLACES = 200;

/** The packed lines: kind (0 border, 1 disputed, 2 coast), number of points, then points in hundredths of a degree. */
export function readLines(buffer) {
    const raw = new Int16Array(buffer), at = [], tone = [], a = new Vector3(), b = new Vector3();
    for (let i = 0; i < raw.length;) {
        const kind = raw[i], n = raw[i + 1]; i += 2;
        for (let k = 0; k < n - 1; k++) {
            // Disputed borders are dotted: every second piece is left out.
            if (kind === 1 && k % 2) continue;
            onGlobe(raw[i + k * 2] / 100, raw[i + k * 2 + 1] / 100, a); onGlobe(raw[i + k * 2 + 2] / 100, raw[i + k * 2 + 3] / 100, b);
            // A long piece would cut through the ground.
            const parts = Math.max(1, Math.ceil(a.angleTo(b) / 0.05));
            for (let p = 0; p < parts; p++) for (const t of [p / parts, (p + 1) / parts]) { const v = a.clone().lerp(b, t).normalize(); at.push(v.x, v.y, v.z); tone.push(kind === 2 ? 0.62 : kind === 1 ? 0.7 : 1); }
        }
        i += n * 2;
    }
    return { at: new Float32Array(at), tone: new Float32Array(tone) };
}

export function createGround(buffer, earth) {
    const all = new Group(), { at, tone } = readLines(buffer), share = { uSun: earth.share.uSun, uSee: { value: 1 }, uTime: { value: 0 } };
    const shape = new BufferGeometry();
    shape.setAttribute("position", new BufferAttribute(at, 3)); shape.setAttribute("aTone", new BufferAttribute(tone, 1));
    const ink = new ShaderMaterial({
        ...ADDED, uniforms: share,
        vertexShader: `attribute float aTone; varying float vTone, vFace, vDay; uniform vec3 uSun; void main() { vec4 w = modelMatrix * vec4(position * 1.0012, 1.0); vec3 up = normalize(mat3(modelMatrix) * position); vTone = aTone; vFace = dot(up, normalize(cameraPosition - w.xyz)); vDay = dot(up, uSun); gl_Position = projectionMatrix * viewMatrix * w; }`,
        // Fainter towards the edge, where the lines crowd together, and stronger by day, against the bright ground.
        fragmentShader: `varying float vTone, vFace, vDay; uniform float uSee; ${FOLD} void main() { gl_FragColor = vec4(fold(vec3(0.09, 0.25, 0.32) * vTone * uSee * smoothstep(0.02, 0.5, vFace) * (0.30 + 0.35 * smoothstep(-0.1, 0.4, vDay))), 1.0); }`,
    });
    const lines = new LineSegments(shape, ink); lines.renderOrder = 1; lines.frustumCulled = false;

    // Lights at the origins and stations at the targets share one drawing call.
    const flat = new InstancedBufferGeometry(), plane = new PlaneGeometry(2, 2);
    flat.setIndex(plane.index); flat.setAttribute("position", plane.attributes.position); flat.instanceCount = 0;
    const where = new InstancedBufferAttribute(new Float32Array(PLACES * 3), 3), what = new InstancedBufferAttribute(new Float32Array(PLACES * 3), 3);
    flat.setAttribute("aAt", where); flat.setAttribute("aWhat", what);
    const spot = new ShaderMaterial({
        ...BRIGHTEST, uniforms: share, side: 2,
        vertexShader: `attribute vec3 aAt, aWhat; varying vec2 vAt; varying vec3 vWhat; void main() { vAt = position.xy; vWhat = aWhat; vec3 up = normalize(aAt), side = normalize(cross(vec3(0.0, 1.0, 0.0), up)), top = cross(up, side); gl_Position = projectionMatrix * modelViewMatrix * vec4(up * 1.003 + (side * position.x + top * position.y) * aWhat.y, 1.0); }`,
        // aWhat: is it a station, how large, how busy (0 to 1).
        fragmentShader: `varying vec2 vAt; varying vec3 vWhat; uniform float uSee, uTime; ${FOLD}
        void main() {
          float r = length(vAt); if (r > 1.0) discard; float w = fwidth(r) * 1.1;
          vec3 cold = vec3(0.26, 0.84, 1.0), c;
          if (vWhat.x < 0.5) c = cold * (exp(-r * r * 7.0) * 0.16 + exp(-r * r * 90.0) * 0.8) * (0.35 + 0.65 * vWhat.z);
          else {
            float a = atan(vAt.y, vAt.x), six = cos(3.14159 / 6.0) / cos(mod(a, 3.14159 / 3.0) - 3.14159 / 6.0);
            float hex = smoothstep(w, 0.0, abs(r - 0.42 * six)), outer = smoothstep(w, 0.0, abs(r - 0.86)) * step(0.42, abs(fract(a / 6.28318 * 6.0 + 0.5) - 0.5) + 0.12);
            float ticks = step(0.86, r) * step(r, 0.97) * smoothstep(0.035, 0.02, abs(fract(a / 6.28318 * 36.0) - 0.5) * 0.12 + 0.012);
            c = mix(cold, vec3(1.0), 0.35) * (hex * 1.0 + outer * 0.6 + ticks * 0.2 + exp(-r * r * 60.0) * (0.6 + 0.6 * vWhat.z));
          }
          gl_FragColor = vec4(fold(c * uSee), 1.0);
        }`,
    });
    const spots = new Mesh(flat, spot); spots.renderOrder = 3; spots.frustumCulled = false;
    all.add(lines, spots);
    const v = new Vector3();
    let n = 0;
    return {
        all, share, ink, spot,
        /** sources, stations: [{ lon, lat, count }]. The count of the last minute sets size and light. */
        places(sources, stations) {
            const most = Math.max(1, ...sources.map((s) => s.count), ...stations.map((s) => s.count));
            n = 0;
            for (const [list, kind] of [[stations, 1], [sources, 0]]) for (const p of list) {
                if (n >= PLACES) break;
                onGlobe(p.lon, p.lat, v); where.setXYZ(n, v.x, v.y, v.z);
                const busy = Math.sqrt(p.count / most);
                what.setXYZ(n, kind, kind ? 0.062 : 0.026 + 0.05 * busy, busy); n += 1;
            }
            flat.instanceCount = n; where.needsUpdate = what.needsUpdate = true;
        },
        dispose() { shape.dispose(); ink.dispose(); flat.dispose(); plane.dispose(); spot.dispose(); },
    };
}
