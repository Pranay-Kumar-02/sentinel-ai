// The world inside the lock: land as points, the real line between day and night, and
// a red needle on every place in the live feed. It turns only to show a chosen report.
// Land: Natural Earth 1:110m, public domain.

import { BackSide, BufferAttribute, BufferGeometry, Color, CustomBlending, CylinderGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OneFactor, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3, ZeroFactor } from "three";
import LAND from "../../../data/landDots.json";
import { sunAt } from "../../../utils/watch";
import { FOLD, folded } from "./materials";

const RAD = Math.PI / 180, MOST = 60;
/** From longitude and latitude to a place on the unit globe; 0, 0 faces +z. */
export const onGlobe = (lon, lat, out = new Vector3()) => out.set(Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD));

export function createEarth() {
    const share = { uSun: { value: new Vector3(0, 0, 1) }, uShow: { value: 0 }, uSize: { value: 6 }, uTime: { value: 0 } };
    const all = new Group(), globe = new Group();
    all.add(globe);

    const VARY = "varying vec3 vN, vP, vV;";
    const shell = `${VARY} void main() { vN = normalize(mat3(modelMatrix) * normal); vP = normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`;
    const sea = new ShaderMaterial({
        uniforms: share, vertexShader: shell,
        fragmentShader: `${VARY} ${FOLD} uniform vec3 uSun; uniform float uShow;
        float rule(float v, float every) { float x = abs(fract(v / every - 0.5) - 0.5) * every, w = fwidth(v); return w > every * 0.5 ? 0.0 : smoothstep(w * 1.3, 0.0, x); }
        void main() {
          float day = dot(normalize(vP), uSun), nv = max(dot(vN, vV), 0.0), rim = pow(1.0 - nv, 3.2);
          vec3 c = mix(vec3(0.0022, 0.0040, 0.0052), vec3(0.010, 0.032, 0.040), smoothstep(-0.18, 0.75, day));
          float lat = asin(clamp(vP.y, -1.0, 1.0)) * 57.2958, lon = atan(vP.x, vP.z) * 57.2958;
          float net = max(rule(lat, 15.0), abs(lat) < 75.0 ? rule(lon, 15.0) : 0.0);
          c += vec3(0.10, 0.22, 0.26) * net * 0.16 * (0.35 + 0.65 * smoothstep(-0.2, 0.5, day)) * smoothstep(0.0, 0.35, nv);
          c += vec3(0.16, 0.62, 0.78) * rim * (0.10 + 0.85 * smoothstep(-0.35, 0.65, day));
          // Between day and night the light comes in flat.
          c += vec3(0.20, 0.55, 0.66) * exp(-day * day * 90.0) * 0.045;
          gl_FragColor = vec4(fold(c * uShow), 1.0);
        }`,
    });
    globe.add(new Mesh(new SphereGeometry(1, 96, 64), sea));

    const n = LAND.length / 2, at = new Float32Array(n * 3), seed = new Float32Array(n), v = new Vector3();
    for (let i = 0; i < n; i++) { onGlobe(LAND[i * 2] / 10, LAND[i * 2 + 1] / 10, v).toArray(at, i * 3); seed[i] = (i * 0.61803) % 1; }
    const spots = new BufferGeometry();
    spots.setAttribute("position", new BufferAttribute(at, 3));
    spots.setAttribute("aSeed", new BufferAttribute(seed, 1));
    const land = new ShaderMaterial({
        uniforms: share, transparent: true, depthWrite: false,
        vertexShader: `attribute float aSeed; uniform vec3 uSun; uniform float uShow, uSize; varying vec3 vC; varying float vA;
        void main() {
          // The land settles onto the globe as it comes near.
          float come = smoothstep(aSeed * 0.55, aSeed * 0.55 + 0.45, uShow);
          vec4 w = modelMatrix * vec4(position * (1.006 + (1.0 - come) * (0.18 + aSeed * 0.5)), 1.0);
          vec3 nrm = normalize(mat3(modelMatrix) * position), eye = normalize(cameraPosition - w.xyz);
          float day = dot(position, uSun), face = dot(nrm, eye);
          vC = mix(vec3(0.045, 0.095, 0.115), vec3(0.34, 0.74, 0.86), smoothstep(-0.12, 0.35, day));
          vA = come * smoothstep(-0.02, 0.30, face);
          vec4 mv = viewMatrix * w; gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * (0.62 + 0.38 * face) / -mv.z;
        }`,
        fragmentShader: `${FOLD} varying vec3 vC; varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5), w = fwidth(d) + 0.02, a = smoothstep(0.5, 0.5 - w * 1.6, d) * vA; if (a < 0.01) discard; gl_FragColor = vec4(fold(vC), a); }`,
    });
    globe.add(new Points(spots, land));

    const air = new ShaderMaterial({
        uniforms: share, side: BackSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor, vertexShader: shell,
        fragmentShader: `${VARY} ${FOLD} uniform vec3 uSun; uniform float uShow; void main() { float e = max(-dot(vN, vV), 0.0), day = dot(normalize(vP), uSun); float a = pow(e, 3.4) * 1.5 * smoothstep(-0.55, 0.6, day); gl_FragColor = vec4(fold(vec3(0.12, 0.52, 0.70) * a * uShow), 1.0); }`,
    });
    globe.add(new Mesh(new SphereGeometry(1.16, 64, 48), air));

    const red = folded(new MeshBasicMaterial({ color: new Color(1, 0.16, 0.20).multiplyScalar(3.2) }));
    red.name = "needle";
    const needles = new InstancedMesh(new CylinderGeometry(0.0034, 0.0058, 1, 8).translate(0, 0.5, 0), red, MOST), heads = new InstancedMesh(new SphereGeometry(0.0155, 16, 12), red, MOST);
    needles.count = heads.count = 0; needles.frustumCulled = heads.frustumCulled = false;
    globe.add(needles, heads);
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), size = new Vector3();
    let places = [], grown = -1;
    function grow(k) {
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
        places(list) { places = list.slice(0, MOST).map((p) => ({ ...p, dir: onGlobe(p.lon, p.lat), tall: 0.035 + Math.min(0.17, Math.sqrt(p.count) * 0.026) })); needles.count = heads.count = places.length; grown = -1; },
        /** The turn that brings a place to the front, a little below the middle. */
        facing: (lon, lat) => new Quaternion().setFromEuler(new Euler(Math.max(-50, Math.min(50, lat)) * RAD * 0.72, -lon * RAD, 0, "XYZ")),
        step(show, wide) { share.uShow.value = show; share.uSize.value = wide; onGlobe(...sunAt(Date.now()), share.uSun.value); grow(show); },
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
        dispose() { globe.traverse((o) => { o.geometry?.dispose(); }); sea.dispose(); land.dispose(); air.dispose(); red.dispose(); },
    };
}
