import { beforeAll, describe, expect, it } from "vitest";
import { AXIS, buildLock, VENTS } from "./layers.js";

let lock;
beforeAll(() => {
    const make = buildLock({});
    for (;;) { const { value, done } = make.next(); if (done) { lock = value; break; } }
});

/** Is there a surface at x, y, between two heights, when seen from the front? */
function covered(mesh, x, y, from = -9, to = 9) {
    const g = mesh.geometry, p = g.attributes.position, n = g.index ? g.index.count : p.count, at = (i) => (g.index ? g.index.getX(i) : i);
    for (let i = 0; i < n; i += 3) {
        const t = [at(i), at(i + 1), at(i + 2)], z = t.reduce((s, k) => s + p.getZ(k), 0) / 3;
        if (z < from || z > to) continue;
        const [a, b, c] = t.map((k) => [p.getX(k), p.getY(k)]), side = (u, v) => (v[0] - u[0]) * (y - u[1]) - (v[1] - u[1]) * (x - u[0]), s = [side(a, b), side(b, c), side(c, a)];
        if (s.every((q) => q > 0) || s.every((q) => q < 0)) return true;
    }
    return false;
}

describe("the lock", () => {
    it("has only whole numbers of real triangles, with a light direction for each point", () => {
        let count = 0;
        lock.all.traverse((o) => {
            if (!o.geometry) return;
            const { position, normal } = o.geometry.attributes;
            count += (o.geometry.index?.count ?? position.count) / 3;
            expect(position.array.every(Number.isFinite)).toBe(true);
            expect(normal.array.every(Number.isFinite)).toBe(true);
        });
        expect(Number.isInteger(count)).toBe(true);
        expect(count).toBeLessThan(400000);
    });
    it("keeps every vent and the bore of the front open", () => {
        const front = lock.layers.front.children, face = front.at(-1), panel = front[0], grilles = front[3];
        expect(covered(face, 0.2, 0.2)).toBe(true);
        for (const [x, y] of VENTS) {
            expect(covered(face, x + 0.001, y + 0.0007), `face at ${x}, ${y}`).toBe(false);
            expect(covered(panel, x + 0.001, y + 0.0007, 0.2112, 0.3), `panel at ${x}, ${y}`).toBe(false);
            expect(covered(grilles, x + 0.001, y + 0.0007, 0.2142, 0.3), `grille at ${x}, ${y}`).toBe(false);
        }
        expect(covered(face, 0.001, AXIS + 0.001)).toBe(false);
    });
});
