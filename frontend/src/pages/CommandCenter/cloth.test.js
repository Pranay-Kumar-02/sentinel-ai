import { expect, test } from "vitest";
import { createCloth, createPile, FLOOR, LOCK, pack, SOLID, unpack } from "./cloth.js";
import { buildLock } from "./lock.js";

test("the packed file gives the same places and shadows back", () => {
    const n = 12, at = Float32Array.from({ length: n * n * 3 }, (_, i) => Math.sin(i * 0.011) * 2.6 + Math.sin(i * 1.7) * 0.2), shade = Uint8Array.from({ length: n * n * 2 }, (_, i) => (i * 37) % 256);
    const back = unpack(pack(at, shade, n), 0, n);
    at.forEach((v, i) => expect(back.at[i]).toBeCloseTo(v, 3));
    shade.forEach((v, i) => expect(Math.round(back.shade[i] * 255)).toBe(v));
});

test("falling cloth comes to rest on the lock and the floor, not inside them", () => {
    const solids = [SOLID.stand, SOLID.body, SOLID.bow, SOLID.floor], n = 24;
    const cloth = createCloth({ n, size: 2.4, solids, place: (u, v) => [u * 2.4, 1.45, v * 2.4] });
    for (let i = 0; i < 90; i++) cloth.step(1 / 60, 8, { drag: 3 });
    let deepest = 0;
    for (let i = 0; i < cloth.p.length; i += 3) {
        expect(Number.isFinite(cloth.p[i])).toBe(true);
        for (const s of solids) deepest = Math.min(deepest, s(cloth.p[i], cloth.p[i + 1], cloth.p[i + 2]));
        expect(cloth.p[i + 1]).toBeGreaterThan(FLOOR);
    }
    expect(deepest).toBeGreaterThan(-0.01);
    cloth.step(0, 8);
    expect(cloth.p.every(Number.isFinite)).toBe(true);
});

test("a sheet is held above the one that already lies there", () => {
    const n = 16, flat = new Float32Array(n * n * 3), pile = createPile();
    for (let i = 0; i < n * n; i++) flat.set([((i % n) / (n - 1) - 0.5) * 1.2, 0.05, (Math.floor(i / n) / (n - 1) - 0.5) * 1.2], i * 3);
    pile.add(flat, n);
    let pushed = 0;
    pile.touch([0.1, 0.02, 0.1], 0, (d, x, y) => { pushed = d; expect(y).toBe(1); });
    expect(pushed).toBeLessThan(-0.02);
    pile.touch([0.1, 0.12, 0.1], 0, () => { throw new Error("nothing to push here"); });
});

test("the lock is a closed set of triangles with unit normals", () => {
    const { data, index } = buildLock(), points = data.length / 7;
    expect(points).toBeLessThan(65536);
    expect(Math.max(...index)).toBeLessThan(points);
    for (let i = 0; i < data.length; i += 7) {
        expect(Math.hypot(data[i + 3], data[i + 4], data[i + 5])).toBeCloseTo(1, 3);
        expect(Math.abs(data[i])).toBeLessThan(LOCK.w + 0.02);
    }
});
