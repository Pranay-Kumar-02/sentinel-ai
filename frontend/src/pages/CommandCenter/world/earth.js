// The Earth, from NASA's pictures: ground, relief, water, clouds and city lights, with the
// day and the night where they really are. A red needle stands on every place in the live feed.

import { BackSide, Color, CustomBlending, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OneFactor, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Vector4, ZeroFactor, Euler } from "three";
import { sunAt } from "../../../utils/watch";
import { FOLD, folded } from "./materials";
import { onGlobe } from "./turn";

const RAD = Math.PI / 180, MOST = 60;
/** Light that is added to what is behind it and leaves the coverage alone. */
export const ADDED = { transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor };

export function createEarth(maps) {
    const share = {
        uDay: { value: maps.day }, uNight: { value: maps.night }, uCloud: { value: maps.clouds }, uEast: { value: maps.east }, uNorth: { value: maps.north }, uWater: { value: maps.water },
        uSun: { value: new Vector3(0, 0, 1) }, uAxis: { value: new Vector3(0, 1, 0) }, uTouch: { value: new Vector4(0, 0, 1, 0) }, uLook: { value: new Vector4(0, 0, 1, 0) }, uWide: { value: 0.2 }, uSweep: { value: 0 }, uLamps: { value: 1 }, uDay1: { value: 1 },
    };
    const all = new Group(), globe = new Group();
    all.add(globe);
    const VARY = "varying vec3 vN, vW; varying vec2 vUv;";
    const shell = `${VARY} void main() { vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
    const ground = new ShaderMaterial({
        uniforms: share, vertexShader: shell,
        fragmentShader: `${VARY} ${FOLD}
        uniform sampler2D uDay, uNight, uCloud, uEast, uNorth, uWater; uniform vec3 uSun, uAxis; uniform vec4 uTouch, uLook; uniform float uWide, uSweep, uLamps, uDay1;
        float cover(vec2 at) { return texture2D(uCloud, at).r; }
        void main() {
          vec3 up = normalize(vN), v = normalize(cameraPosition - vW), east = normalize(cross(uAxis, up)), north = cross(up, east);
          float flat_ = dot(up, uSun), nv = max(dot(up, v), 0.0);
          // Mountains lean the light. The low sun near the evening makes them long.
          vec2 lean = vec2(texture2D(uEast, vUv).r, texture2D(uNorth, vUv).r) * 2.0 - 1.004;
          vec3 n = normalize(up - (east * lean.x + north * lean.y) * 0.85);
          float nl = dot(n, uSun);
          float wet = texture2D(uWater, vUv).r;
          vec3 land = texture2D(uDay, vUv).rgb; float lum = dot(land, vec3(0.3, 0.6, 0.1)); land = mix(vec3(lum), land, 0.86);
          land = mix(land, land * vec3(0.55, 0.72, 0.92), wet * 0.5);
          // Clouds, their own shaded side, and the shadow they throw on the ground.
          vec2 low = vec2(dot(uSun, east) / max(0.2, length(cross(uAxis, up))) * 0.5, dot(uSun, north)) / 3.14159;
          float cl = cover(vUv), thick = cover(vUv + low * 0.0042), sh = cover(vUv + low * 0.0085);
          float puff = clamp(0.5 + (cl - thick) * 1.5, 0.0, 1.0);
          cl = smoothstep(0.04, 0.92, cl);
          float light = smoothstep(-0.10, 0.55, nl) * smoothstep(-0.16, 0.05, flat_);
          vec3 warm = mix(vec3(1.0, 0.40, 0.17), vec3(1.0, 0.97, 0.92), smoothstep(-0.02, 0.34, flat_));
          vec3 c = land * light * warm * 3.0 * (1.0 - sh * 0.55);
          vec3 hv = normalize(uSun + v); float gloss = max(dot(up, hv), 0.0);
          c += (pow(gloss, 180.0) * 2.4 + pow(gloss, 26.0) * 0.34) * wet * warm * light * (1.0 - cl);
          c = mix(c, vec3(1.25 + 1.45 * puff) * smoothstep(-0.12, 0.5, flat_) * warm, cl * 0.92);
          c *= uDay1;
          // Night: starlight on the ground and the clouds, and the lamps of the towns.
          float dark = 1.0 - smoothstep(-0.16, 0.10, flat_);
          vec3 moon = land * vec3(0.10, 0.19, 0.25) * 0.62 * (1.0 + (lean.x * -0.8 + lean.y * 0.5) * 1.6) + vec3(0.0010, 0.0030, 0.0042); moon = mix(vec3(dot(moon, vec3(0.33))) * vec3(0.72, 1.05, 1.2), moon, 0.35);
          moon = mix(moon, vec3(0.015, 0.027, 0.035) * (0.45 + 1.1 * puff), cl * 0.92);
          c += moon * (0.35 + 0.65 * max(dot(up, normalize(vec3(-0.5, 0.45, 0.75))), 0.0)) * (0.4 + 0.6 * dark);
          float t = texture2D(uNight, vUv).r;
          vec3 lamps = vec3(1.0, 0.62, 0.30) * pow(t, 1.25) * 1.5 + vec3(1.0, 0.90, 0.76) * pow(t, 3.2) * 3.4;
          // Where the satellite looks, the towns stand out and a frame of light lies on the ground.
          float at = acos(clamp(dot(up, uLook.xyz), -1.0, 1.0)) / uWide, seen = smoothstep(1.0, 0.94, at) * uLook.w;
          c += lamps * dark * (1.0 - cl * 0.72) * (0.35 + 0.65 * nv) * uLamps * (1.0 + seen * 1.1);
          if (uLook.w > 0.001) {
            vec3 side = normalize(cross(uLook.xyz, vec3(0.0, 1.0, 0.0))), top = cross(side, uLook.xyz); vec2 q = vec2(dot(up, side), dot(up, top)) / uWide; float w = fwidth(at) * 1.1;
            float ring = smoothstep(w, 0.0, abs(at - 1.0)) + smoothstep(w, 0.0, abs(at - 0.62)) * 0.22;
            float turn = atan(q.y, q.x), ticks = step(0.5, fract(turn / 6.28318 * 72.0)) * smoothstep(w, 0.0, abs(at - 1.055)) * 0.8;
            float line = q.y - (1.0 - 2.0 * uSweep), sweep = smoothstep(w * 1.4, 0.0, abs(line)) * 1.2 + exp(-max(line, 0.0) * 9.0) * step(0.0, line) * 0.10;
            float cross_ = (smoothstep(w, 0.0, abs(q.x)) * step(abs(q.y), 0.07) + smoothstep(w, 0.0, abs(q.y)) * step(abs(q.x), 0.07));
            c += vec3(0.26, 0.84, 1.0) * uLook.w * step(0.0, dot(up, uLook.xyz)) * (ring * 0.9 + ticks * 0.5 + cross_ * 0.9 + (sweep + 0.022) * step(at, 1.0));
          }
          // Air: thicker and bluer towards the edge, red where the light has come a long way.
          float air = pow(1.0 - nv, 3.0), lit = smoothstep(-0.42, 0.55, flat_);
          c = mix(c, c * 0.55, air * 0.8);
          c += vec3(0.05, 0.26, 0.42) * air * (0.08 + 2.0 * lit) + vec3(0.02, 0.07, 0.11) * lit * (0.5 + nv * 0.2);
          c += vec3(1.0, 0.36, 0.12) * air * smoothstep(0.30, 0.0, abs(flat_ + 0.02)) * 0.6;
          float a = acos(clamp(dot(up, uTouch.xyz), -1.0, 1.0)); c += vec3(0.05, 0.22, 0.28) * exp(-a * a * 14.0) * 0.55 * uTouch.w;
          gl_FragColor = vec4(fold(c), 1.0);
        }`,
    });
    globe.add(new Mesh(new SphereGeometry(1, 256, 128).rotateY(-Math.PI / 2), ground));

    // The air above the edge. For every line of sight: how low it comes, and whether the sun is there.
    const sky = new ShaderMaterial({
        ...ADDED, uniforms: share, side: BackSide, vertexShader: shell,
        fragmentShader: `${VARY} ${FOLD} uniform vec3 uSun; void main() {
          vec3 d = normalize(vW - cameraPosition), q = cameraPosition + d * dot(-cameraPosition, d); float r = length(q), h = max(r - 1.0, 0.0), s = dot(q / r, uSun), lit = smoothstep(-0.50, 0.70, s), glow = pow(max(dot(d, uSun), 0.0), 90.0);
          vec3 c = vec3(0.10, 0.48, 0.80) * exp(-h * 42.0) * (0.035 + 1.15 * lit * lit) * smoothstep(0.34, 0.2, h) + vec3(0.65, 0.88, 1.0) * exp(-h * 130.0) * lit * lit * 1.5 + vec3(0.03, 0.11, 0.16) * exp(-h * 13.0) * lit * lit * 0.30 * smoothstep(0.34, 0.1, h);
          c += vec3(1.0, 0.45, 0.18) * exp(-h * 90.0) * smoothstep(0.35, 0.0, abs(s)) * 0.35;
          c += (vec3(0.9, 0.96, 1.0) * exp(-h * 120.0) * 1.5 + vec3(1.0, 0.52, 0.24) * exp(-h * 40.0) * 0.34) * glow * smoothstep(0.34, 0.1, h);
          gl_FragColor = vec4(fold(c), 1.0); }`,
    });
    const air = new Mesh(new SphereGeometry(1.35, 96, 48), sky);
    air.renderOrder = -1;
    all.add(air);

    const red = folded(new MeshBasicMaterial({ color: new Color(1, 0.16, 0.20).multiplyScalar(3.2) }));
    red.name = "needle";
    const needles = new InstancedMesh(new CylinderGeometry(0.0028, 0.0052, 1, 8).translate(0, 0.5, 0), red, MOST), heads = new InstancedMesh(new SphereGeometry(0.0135, 16, 12), red, MOST);
    needles.count = heads.count = 0; needles.frustumCulled = heads.frustumCulled = false;
    globe.add(needles, heads);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), size = new Vector3(), v = new Vector3(), real = new Vector3();
    let places = [], grown = -1;
    function grow(k) {
        needles.visible = heads.visible = k > 0.001;
        if (Math.abs(k - grown) < 0.002) return;
        grown = k;
        places.forEach(({ dir, tall }, i) => {
            const h = tall * Math.min(1, Math.max(0, k * 1.6 - i * 0.04));
            q.setFromUnitVectors(up, dir);
            needles.setMatrixAt(i, m.compose(dir, q, size.set(1, Math.max(h, 1e-4), 1)));
            heads.setMatrixAt(i, m.compose(v.copy(dir).multiplyScalar(1 + h), q, size.setScalar(h > 0.001 ? 1 : 0)));
        });
        needles.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    }

    return {
        all, globe, share,
        places(list) { places = list.slice(0, MOST).map((p) => ({ ...p, dir: onGlobe(p.lon, p.lat), tall: 0.03 + Math.min(0.15, Math.sqrt(p.count) * 0.023) })); needles.count = heads.count = places.length; grown = -1; },
        /** The turn that brings a place to the front, a little below the middle. */
        facing: (lon, lat) => new Quaternion().setFromEuler(new Euler(Math.max(-50, Math.min(50, lat)) * RAD * 0.72, -lon * RAD, 0, "XYZ")),
        /** After every turn of the globe: the sun stays over the place where it is noon now. */
        step(show) { onGlobe(...sunAt(Date.now()), real); share.uSun.value.copy(real).applyQuaternion(globe.quaternion); share.uAxis.value.set(0, 1, 0).applyQuaternion(globe.quaternion); grow(show); },
        /** Finer pictures take the place of the first ones. */
        finer(name, map) { const u = share[{ day: "uDay", night: "uNight", clouds: "uCloud", east: "uEast", north: "uNorth", water: "uWater" }[name]], old = u.value; u.value = map; old.dispose(); },
        /** Each place on the screen: [x, y, how much it faces the viewer]. */
        marks(camera, width, height, each) {
            globe.updateWorldMatrix(true, false);
            const center = new Vector3().setFromMatrixPosition(globe.matrixWorld);
            places.forEach((p, i) => {
                const w = v.copy(p.dir).multiplyScalar(1 + p.tall).applyMatrix4(globe.matrixWorld), face = w.clone().sub(center).normalize().dot(camera.position.clone().sub(w).normalize());
                w.project(camera);
                each(i, (w.x * 0.5 + 0.5) * width, (0.5 - w.y * 0.5) * height, face);
            });
        },
        dispose() { all.traverse((o) => { o.geometry?.dispose(); }); ground.dispose(); sky.dispose(); red.dispose(); for (const k of ["uDay", "uNight", "uCloud", "uEast", "uNorth", "uWater"]) share[k].value.dispose(); },
    };
}
