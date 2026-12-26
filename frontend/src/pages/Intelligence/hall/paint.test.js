import { Euler, PerspectiveCamera, Vector3 } from "three";
import { expect, it } from "vitest";
import { aimDisc, camera, createDisc, drawDisc, lightRows, onGlobe } from "./paint";

const W = 256, H = 128;
const view = { lon: 12, lat: 24, zoom: 1, far: 6.6, pitch: 0.17, aim: -0.15, sx: 0, see: 1 };
const lens = (h) => h / 2 / Math.tan((12.5 * Math.PI) / 180);

it("lights the side of the sun and shows town lights only on the other", () => {
    const a = new Uint8Array(W * H * 4), b = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { a.set([90, 90, 90, 0], i * 4); b.set([200, 128, 128, 0], i * 4); }
    const out = new Uint32Array(W * H), red = (lon) => out[(H / 2) * W + Math.round((lon / 360 + 0.5) * W)] & 255;
    lightRows(out, { a, b }, null, [0, 0], 0, H, W, H);
    // Under the sun the ground is lit, evenly on both sides. Opposite there are only the lamps, which are warmer.
    expect(red(0)).toBeGreaterThan(90);
    expect(Math.abs(red(40) - red(-40))).toBeLessThan(4);
    const night = out[(H / 2) * W + 4];
    expect(night & 255).toBeGreaterThan((night >> 16) & 255);
    b.fill(0); for (let i = 0; i < W * H; i++) b.set([0, 128, 128, 0], i * 4);
    lightRows(out, { a, b }, null, [0, 0], 0, H, W, H);
    expect(out[(H / 2) * W + 4] & 255).toBeLessThan(red(0) / 2);
});

it("puts every point where the 3D camera puts it, so names and rays stay on their places", () => {
    const cam = camera(view, 1500, 600, lens(600)), real = new PerspectiveCamera(25, 2.5, 0.1, 100);
    real.position.set(0, view.aim + Math.sin(view.pitch) * view.far, Math.cos(view.pitch) * view.far); real.lookAt(0, view.aim, 0); real.updateMatrixWorld();
    for (const p of [[0, 0, 0], [1.3, -1, 0.4], [-0.6, 0.7, 0.2]]) {
        const v = new Vector3(...p).project(real), [x, y] = cam.see(...p);
        expect(x).toBeCloseTo((v.x + 1) * 750, 3); expect(y).toBeCloseTo((1 - v.y) * 300, 3);
    }
});

it("shows at each point of the disc the place of the map that is there", () => {
    // A map whose colours are its own coordinates.
    const map = new Uint32Array(W * H).map((_, i) => 0xff000000 | ((i / W | 0) << 8) | (i % W));
    const cam = camera(view, 1500, 600, lens(600)), disc = createDisc(cam, 1), out = new Uint32Array(disc.size * disc.size);
    aimDisc(disc, (view.lat * Math.PI) / 180 + cam.pitch, W, H); drawDisc(out, disc, map, view.lon, [0, 0, 1], W);
    for (const [lon, lat] of [[12, 24], [30, 10], [-10, 40]]) {
        const v = new Vector3(...onGlobe(lon, lat)).applyEuler(new Euler((view.lat * Math.PI) / 180, (-view.lon * Math.PI) / 180, 0, "XYZ")), [x, y] = cam.see(v.x, v.y, v.z);
        const c = out[Math.floor(y - (cam.cy + disc.cy) + disc.half) * disc.size + Math.floor(x - cam.cx + disc.half)];
        expect(Math.abs((c & 255) - (lon / 360 + 0.5) * W)).toBeLessThan(2.5);
        expect(Math.abs(((c >> 8) & 255) - (0.5 - lat / 180) * H)).toBeLessThan(2.5);
    }
});
