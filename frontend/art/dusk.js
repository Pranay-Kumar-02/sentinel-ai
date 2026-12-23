// The second finish of the objects, used on Dashboard 2: brushed gunmetal and dark
// anodised metal like the lock of the opening scene, lit by cold light. Changes the
// shared materials in place.

import * as THREE from "three";
import { glass, M } from "./objects.js";

const NOISE = `
varying vec3 vSpot, vOwn, vSide;
float hash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y); }`;

/** Adds what a real piece of metal has: fine lines from the brush and an uneven polish. */
function work(mat, { brush = 0, uneven = 0, ice = 0 }) {
    mat.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot, vOwn, vSide;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = (modelMatrix * vec4(position, 1.0)).xyz; vOwn = position; vSide = normal;");
        let f = s.fragmentShader.replace("#include <common>", `#include <common>\n${NOISE}`)
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
                roughnessFactor = clamp(roughnessFactor + (grain(vSpot.xy * 3.1 + vSpot.z) * 0.6 + grain(vSpot.yx * 9.0) * 0.4 - 0.5) * ${uneven.toFixed(3)}, 0.04, 1.0);`)
            .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
                { vec3 an = abs(vSide); vec2 g = an.z > 0.6 ? vOwn.xy : an.y > 0.6 ? vOwn.xz : vOwn.zy;
                  float line = grain(vec2(g.x * 5.0, g.y * 170.0)) * 0.6 + grain(vec2(g.x * 13.0, g.y * 380.0)) * 0.4 - 0.5;
                  normal = normalize(normal + vec3(0.12, 1.0, 0.0) * line * ${brush.toFixed(3)}); }`);
        if (ice) f = f.replace("#include <color_fragment>", `#include <color_fragment>
            float k = clamp(0.5 + (vSpot.y - 0.95) * 0.42 - vSpot.x * 0.34, 0.0, 1.0);
            vec3 cold = mix(vec3(0.004, 0.030, 0.042), vec3(0.018, 0.150, 0.195), smoothstep(0.0, 0.55, k));
            diffuseColor.rgb = mix(cold, vec3(0.200, 0.560, 0.660), smoothstep(0.45, 1.0, k)) * ${ice.toFixed(2)};`);
        s.fragmentShader = f;
    };
    mat.customProgramCacheKey = () => `work${brush}|${uneven}|${ice}`;
    mat.needsUpdate = true;
}

export function dusk() {
    const set = (m, color, metalness, roughness, more = {}) => { m.color.set(color); Object.assign(m, { metalness, roughness, clearcoat: 0, ...more }); };
    set(M.body, 0x5a666d, 0.86, 0.34);
    set(M.dark, 0x1d2427, 0.8, 0.28);
    set(M.steel, 0xb4c0c6, 1, 0.17);
    set(M.pale, 0xa9b9c0, 0.85, 0.36);
    set(M.accent, 0xffffff, 0.92, 0.22, { clearcoat: 0.6, clearcoatRoughness: 0.08 });
    set(M.deep, 0xffffff, 0.85, 0.34);
    set(glass, 0x0e2a31, 0.1, 0.04);
    work(M.body, { brush: 0.10, uneven: 0.16 });
    work(M.dark, { brush: 0.05, uneven: 0.14 });
    work(M.steel, { brush: 0.04, uneven: 0.10 });
    work(M.pale, { brush: 0.12, uneven: 0.14 });
    work(M.accent, { brush: 0.09, uneven: 0.12, ice: 1.25 });
    work(M.deep, { brush: 0.10, uneven: 0.12, ice: 0.6 });
    M.glow.color = new THREE.Color(0.55, 2.2, 2.8);
}
