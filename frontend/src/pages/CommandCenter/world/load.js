// Loading and preparing for the 3D scenes: pictures, the light of the studio, and shaders that
// are built beside the page. The home page and the live globe both use it.

import { DataTexture, EquirectangularReflectionMapping, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, PerspectiveCamera, PMREMGenerator, RedFormat, RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture } from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { standIn } from "./materials";
import { softBoxes } from "./softboxes";

const SKY = 1024;

export async function light(blob) {
    const file = await blob;
    const { data, width, height, type } = new HDRLoader().parse(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
    softBoxes(data, width, height);
    const t = new DataTexture(data, width, height, RGBAFormat, type, EquirectangularReflectionMapping);
    t.minFilter = t.magFilter = LinearFilter; t.flipY = true; t.needsUpdate = true;
    return t;
}

/** An empty texture that can already be put on a material. fill() gives it the picture. */
export function picture(blob, sharp, { color = false, grey = false, wrap = RepeatWrapping } = {}) {
    const t = new Texture();
    t.flipY = false; t.anisotropy = sharp; t.wrapS = wrap; t.minFilter = LinearMipmapLinearFilter;
    // A grey picture needs one channel, a quarter of the memory.
    if (color) t.colorSpace = SRGBColorSpace;
    if (grey) t.format = RedFormat;
    const image = blob.then((b) => createImageBitmap(b, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
    image.catch(() => {});
    t.userData.fill = async () => { t.image = await image; t.needsUpdate = true; };
    return t;
}

export const kind = (name) => (name === "day" ? { color: true } : { grey: true });
export const breath = () => new Promise((r) => { setTimeout(r); });

const flat = new PerspectiveCamera();

/**
 * Turns the studio picture into light for every roughness. Building that shader takes about a
 * second, so it is begun at once and in the background; the picture is filled in when it arrives.
 */
export function studioLight(renderer) {
    const pmrem = new PMREMGenerator(renderer);
    let target = null, built;
    // These are internals of three.js 0.185. Without them the light still works, only later.
    if (pmrem._setSize && pmrem._allocateTargets) {
        pmrem._setSize(SKY / 4);
        target = pmrem._allocateTargets();
        if (pmrem._ggxMaterial) built = prepare(renderer, [pmrem._ggxMaterial], target);
    }
    return {
        early: target?.texture ?? null, built,
        fill(sky) { target = pmrem.fromEquirectangular(sky, target); sky.dispose(); pmrem.dispose(); return target.texture; },
        dispose() { target?.dispose(); pmrem.dispose(); },
    };
}

/** Builds shaders beside the page, for the target they will draw into. */
export function prepare(renderer, materials, target, scene = null) {
    const box = new Group();
    box.add(...materials.map((m) => new Mesh(standIn("position"), m)));
    renderer.setRenderTarget(target);
    const done = renderer.compileAsync(box, flat, scene);
    renderer.setRenderTarget(null);
    return done;
}

/**
 * three.js 0.185 keeps one small table of light for the whole visit, and that table keeps every
 * renderer that ever used it, with its canvas and scene. Released first, the old ones can go.
 */
export function release(renderer, scene) {
    scene.traverse((o) => { for (const m of [o.material ?? []].flat()) renderer.properties?.get(m)?.uniforms?.dfgLUT?.value?.dispose(); });
}
