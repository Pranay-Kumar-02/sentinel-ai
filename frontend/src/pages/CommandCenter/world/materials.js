// The surfaces of the lock: Three.js physical materials, lit by the studio picture,
// with real wear from Poly Haven and engraving from marks.js.

import { BufferAttribute, BufferGeometry, Color, DoubleSide, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, RepeatWrapping } from "three";

export const ICE = new Color(0.26, 0.84, 1.0);

/** Bright values are folded below one before the edges are smoothed, and unfolded by the last pass. */
export const FOLD = `
vec3 fold(vec3 c) { c = min(max(c, 0.0), 60.0); return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unfold(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.012); }
`;
/** Adds the fold to a material, and `edit(shader)` before it. */
export function folded(material, edit) {
    material.onBeforeCompile = (s) => {
        edit?.(s);
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${FOLD}`).replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = fold(gl_FragColor.rgb);");
    };
    material.customProgramCacheKey = () => material.name;
    return material;
}

/**
 * A shape with one point, to build a shader before its real shape is there. three.js builds a
 * second shader for a shape with other attributes, so it needs the same ones: name them.
 */
export function standIn(...attributes) {
    const g = new BufferGeometry();
    for (const name of attributes) g.setAttribute(name, new BufferAttribute(new Float32Array(3), 3));
    return g;
}

export function createMaterials({ wear, name, dial, paths, brush }) {
    wear.wrapS = wear.wrapT = RepeatWrapping;
    wear.repeat.set(1.35, 1.35);
    brush.repeat.set(1.6, 1.6);
    const made = [];
    const worn = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= mix(0.86, 1.30, smoothstep(0.35, 0.80, texture2D(roughnessMap, vRoughnessMapUv).g));
        #endif`); };
    const metal = (label, color, roughness, more = {}) => { const m = folded(new MeshStandardMaterial({ color, metalness: 1, roughness, roughnessMap: wear, ...more }), worn); m.name = label; made.push(m); return m; };
    const physical = (label, options, edit) => { const m = folded(new MeshPhysicalMaterial(options), (s) => { worn(s); edit?.(s); }); m.name = label; made.push(m); return m; };

    const light = folded(new MeshBasicMaterial({ color: ICE.clone().multiplyScalar(4) }));
    light.name = "light"; made.push(light);

    return {
        steel: metal("steel", 0x454c51, 0.42, { bumpMap: brush, bumpScale: 0.25 }),
        chrome: metal("chrome", 0xb9c3c9, 0.17),
        bright: metal("bright", 0x8d979d, 0.32),
        warm: metal("warm", 0xa39a8a, 0.34),
        black: metal("black", 0x15191c, 0.55, { metalness: 0.75 }),
        rubber: metal("rubber", 0x07090a, 1, { metalness: 0, roughnessMap: null, roughness: 0.6 }),
        leaf: metal("leaf", 0x30373b, 0.36, { side: DoubleSide }),
        name: physical("name", { color: 0xffffff, map: name.paint, metalness: 1, roughness: 0.40, roughnessMap: wear, bumpMap: name.deep, bumpScale: 6, anisotropy: 0.75, anisotropyRotation: Math.PI / 2 }),
        face: physical("face", { color: 0xffffff, map: Object.assign(dial, { channel: 1 }), metalness: 1, roughness: 0.34, anisotropy: 0.85, anisotropyRotation: Math.PI / 2 }),
        // Light runs along the copper from the middle outwards as the plate is reached.
        paths: Object.assign(physical("paths", { color: 0x1a2024, metalness: 0.9, roughness: 0.55, map: null, emissive: ICE, emissiveMap: paths, emissiveIntensity: 1, roughnessMap: wear }, (s) => {
            s.uniforms.uRun = paths.userData.run;
            s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uRun;")
                .replace("#include <emissivemap_fragment>", `
                float trace = texture2D(emissiveMap, vEmissiveMapUv).r;
                vec2 off = (vEmissiveMapUv - vec2(0.5, 0.5676)) * vec2(0.86, 0.74);
                float far = length(off), front = uRun * 0.62;
                float wave = smoothstep(front, front - 0.10, far) * (0.22 + 1.9 * smoothstep(front - 0.16, front, far) * step(0.001, 1.0 - uRun));
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.33, 0.28), trace * 0.8);
                totalEmissiveRadiance *= trace * wave * 2.4;`);
        })),
        light,
        dispose() { made.forEach((m) => m.dispose()); },
    };
}
