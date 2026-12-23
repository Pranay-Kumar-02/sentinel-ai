// Renders one object to a transparent picture. The light is the average of many
// single lamps, each with its own shadow, which gives soft studio shadows.

import * as THREE from "three";
import { dusk } from "./dusk.js";
import { M, OBJECTS } from "./objects.js";

const PASSES = 220;
const rand = ((s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; })(7);

/** Large soft boxes for the reflections, built as a small bright room. */
function studio(renderer, cold) {
    const room = new THREE.Scene();
    room.background = new THREE.Color(0x060607);
    // A soft box is brightest in its middle.
    const fall = Object.assign(document.createElement("canvas"), { width: 128, height: 128 }), pen = fall.getContext("2d"), shade = pen.createRadialGradient(64, 64, 6, 64, 64, 88);
    shade.addColorStop(0, "#fff"); shade.addColorStop(0.55, "#9a9a9a"); shade.addColorStop(1, "#151515"); pen.fillStyle = shade; pen.fillRect(0, 0, 128, 128);
    const map = cold ? new THREE.CanvasTexture(fall) : null;
    const panel = (w, h, x, y, z, r, g, b) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), map, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0.5, 0); room.add(m); };
    panel(5, 3, -4, 6, 4, 9, 9, 9.6);
    panel(1.2, 7, -7, 1.5, 0.5, 7, 7.2, 8);
    panel(1.4, 7, 7, 2, -2, ...(cold ? [4, 11, 13] : [10, 5.5, 3]));
    panel(9, 2.4, 1.5, 3.4, 9, 2.2, 2.2, 2.4);
    panel(5, 0.9, 3, 5, -6, ...(cold ? [2, 3.4, 4] : [3, 2, 1.6]));
    // The second one stands where the flat fronts look, so they catch a gradient.
    if (cold) { panel(4.5, 4.5, -2.5, 2.6, 10, 5, 5.6, 6); panel(5.4, 4.4, -8.6, 0.2, 5.4, 0.92, 1.2, 1.36); panel(7, 1.2, 0, -3.5, 7, 0.5, 1.7, 2.1); }
    const pm = new THREE.PMREMGenerator(renderer);
    return pm.fromScene(room, 0.02).texture;
}

function plinth(big) {
    const pts = (r, h, b) => { const p = [new THREE.Vector2(0, -h)]; for (let i = 0; i <= 8; i++) { const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2); p.push(new THREE.Vector2(r - b + Math.cos(a) * b, -h + b + Math.sin(a) * b)); } for (let i = 0; i <= 8; i++) { const a = (i / 8) * (Math.PI / 2); p.push(new THREE.Vector2(r - b + Math.cos(a) * b, -b + Math.sin(a) * b)); } p.push(new THREE.Vector2(0, 0)); return p; };
    const g = new THREE.Group();
    const add = (geo, mat, y) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.castShadow = m.receiveShadow = !mat.userData.glow; g.add(m); };
    const r = big ? 1.42 : 1.3;
    add(new THREE.LatheGeometry(pts(r, 0.14, 0.04), 160), M.base, 0);
    add(new THREE.CylinderGeometry(r * 0.955, r * 0.955, 0.06, 160), M.glow, -0.165);
    add(new THREE.LatheGeometry(pts(r, 0.2, 0.04), 160), M.base, -0.19);
    const inlay = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, 0.008, 8, 160), M.steel);
    inlay.rotation.x = Math.PI / 2; g.add(inlay);
    return g;
}

export async function render(name, size, bare) {
    const big = name === "shield";
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(size, size);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const scene = new THREE.Scene();
    scene.environment = studio(renderer, bare);
    scene.environmentIntensity = bare ? 1.15 : 0.75;
    const thing = OBJECTS[name]();
    const holder = new THREE.Group();
    holder.add(thing);
    holder.rotation.y = -0.42;
    scene.add(holder);
    if (!bare) scene.add(plinth(big));

    const cam = new THREE.PerspectiveCamera(20, 1, 1, 40);
    const target = bare ? new THREE.Box3().setFromObject(thing).getCenter(new THREE.Vector3()).setX(0).setZ(0) : new THREE.Vector3(0, big ? 0.84 : 0.63, 0);
    cam.position.set(0, bare ? 2.2 : 4.1, 9.4).multiplyScalar(bare ? 0.82 : big ? 1.07 : 0.92).add(target);
    cam.lookAt(target);

    const lamp = new THREE.DirectionalLight(0xffffff, 1);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    Object.assign(lamp.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 24 });
    lamp.shadow.bias = -0.0004;
    lamp.shadow.normalBias = 0.012;
    lamp.target.position.set(0, 0.8, 0);
    scene.add(lamp, lamp.target);
    const around = (x, y, z, spread) => lamp.position.set(x + (rand() - 0.5) * spread, y + (rand() - 0.5) * spread * 0.6, z + (rand() - 0.5) * spread);

    const sum = new Float32Array(size * size * 4), buf = new Float32Array(size * size * 4);
    const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.FloatType, colorSpace: THREE.LinearSRGBColorSpace });
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0, 0);
    for (let i = 0; i < PASSES; i++) {
        const k = i % 10;
        if (k < 5) { around(-4.5, 9, 6.5, 4.5); lamp.color.set(bare ? 0xf2f8fb : 0xfff6ee); lamp.intensity = 3.1; }
        else if (k < 7) { around(7, 5, -4.5, 3); lamp.color.set(bare ? 0x86dcea : 0xff7a35); lamp.intensity = bare ? 6 : 4.2; }
        else {
            const a = rand() * Math.PI * 2, h = Math.sqrt(rand()), r = Math.sqrt(1 - h * h);
            lamp.position.set(Math.cos(a) * r * 10, h * 10 + 0.8, Math.sin(a) * r * 10); lamp.color.set(0xdfe4f2); lamp.intensity = 2.4;
        }
        cam.setViewOffset(size, size, rand() - 0.5, rand() - 0.5, size, size);
        renderer.render(scene, cam);
        renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
        for (let j = 0; j < sum.length; j++) sum[j] += buf[j];
        if (i % 20 === 0) await new Promise((r) => setTimeout(r));
    }
    // Only the glowing parts, for a soft bloom.
    const black = new THREE.MeshBasicMaterial({ color: 0 });
    const kept = [];
    scene.traverse((o) => { if (o.isMesh && !o.material.userData.glow) { kept.push([o, o.material]); o.material = black; } });
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
    kept.forEach(([o, m]) => { o.material = m; });

    // Filmic curve, then plain sRGB with straight alpha.
    const film = (x) => { x *= 1.12; return Math.min(1, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)); };
    const srgb = (x) => 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
    const canvas = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const g = canvas.getContext("2d");
    const put = (src, div, ctx, bloom) => {
        const img = ctx.createImageData(size, size);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const s = ((size - 1 - y) * size + x) * 4, d = (y * size + x) * 4, a = src[s + 3] / div;
            const light = bloom ? Math.min(1, src[s]) : a;
            if (light <= 0) continue;
            for (let c = 0; c < 3; c++) img.data[d + c] = srgb(film(src[s + c] / div / (bloom ? 1 : a)));
            img.data[d + 3] = Math.min(1, light) * 255;
        }
        ctx.putImageData(img, 0, 0);
    };
    put(sum, PASSES, g, false);
    const b = Object.assign(document.createElement("canvas"), { width: size, height: size });
    put(buf, 1, b.getContext("2d"), true);
    g.globalCompositeOperation = "lighter";
    for (const [px, o] of [[size / 160, 0.5], [size / 40, 0.4]]) { g.filter = `blur(${px}px)`; g.globalAlpha = o; g.drawImage(b, 0, 0); }
    renderer.dispose();
    return canvas;
}
/** finish "dusk" gives the graphite objects without a plinth. Reload the page to go back. */
window.renderObject = async (name, size, out, quality, finish) => {
    if (finish === "dusk") dusk();
    const big = await render(name, size, finish === "dusk");
    const files = {};
    for (const w of out) {
        const c = Object.assign(document.createElement("canvas"), { width: w, height: w });
        const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(big, 0, 0, w, w);
        files[w] = c.toDataURL("image/webp", quality);
    }
    return files;
};
window.objectNames = Object.keys(OBJECTS);
