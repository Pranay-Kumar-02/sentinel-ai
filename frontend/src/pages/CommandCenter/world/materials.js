// What all surfaces of the scene share: the fold for clean bright edges, the colour of
// Sentinel's light, and small helpers.

import { BufferAttribute, BufferGeometry, Color } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const ICE = new Color(0.26, 0.84, 1.0);

/**
 * Before edges are smoothed, bright values are folded below one, with even steps for the eye.
 * So half a pixel of bright metal looks half as bright. The last pass unfolds them.
 */
export const FOLD = `
vec3 fold(vec3 c) { c = min(max(c, 0.0), 60.0); return sqrt(c / (1.0 + max(c.r, max(c.g, c.b)))); }
vec3 unfold(vec3 c) { c *= c; return c / max(1.0 - max(c.r, max(c.g, c.b)), 0.012); }
`;
/** Adds the fold to a material, and `edit(shader)` before it. Materials of one name share a shader. */
export function folded(material, edit) {
    material.onBeforeCompile = (s) => {
        edit?.(s);
        s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${FOLD}`).replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.rgb = fold(gl_FragColor.rgb);");
    };
    material.customProgramCacheKey = () => material.name;
    return material;
}

/** A shape with one point, to build a shader before its real shape is there. */
export function standIn(...attributes) {
    const g = new BufferGeometry();
    for (const name of attributes) g.setAttribute(name, new BufferAttribute(new Float32Array(3), 3));
    return g;
}

/** Many shapes as one, whether they share their corners or not. The parts are thrown away. */
export function merged(list) {
    const flat = list.map((g) => (g.index ? g.toNonIndexed() : g)), all = mergeGeometries(flat);
    for (const g of [...list, ...flat]) g.dispose();
    return all;
}

/** The same chance every time. */
export const seeded = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** A canvas to draw a surface on. */
export function sheet(width, height, draw) {
    const c = Object.assign(document.createElement("canvas"), { width, height });
    draw(c.getContext("2d"), width, height);
    return c;
}
