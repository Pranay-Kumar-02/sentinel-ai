// Drapes the sheets of the home page and works out their soft shadows, once.
//   node art/drape.mjs          writes src/assets/drape.bin, a few minutes
//   QUICK=1 node art/drape.mjs  the same with coarse shadows, for trying things out

import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { gzipSync } from "node:zlib";
import { COVER, createCloth, createPile, FLOOR, GRID, GROUND, normals, pack, REACH, SIZES, SOLID } from "../src/pages/CommandCenter/cloth.js";
import { buildLock } from "../src/pages/CommandCenter/lock.js";

const quick = Boolean(process.env.QUICK), SKY = quick ? 24 : 80, KEY = quick ? 16 : 48;
const random = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** Rays against every triangle, sorted into boxes. */
function solid(list) {
    const flat = [], cell = 0.07, box = new Map(), key = (x, y, z) => (x + 64) * 65536 + (y + 64) * 256 + z + 64;
    for (const { p, index } of list) for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((e) => [p[index[i + e] * 3], p[index[i + e] * 3 + 1], p[index[i + e] * 3 + 2]]);
        const lo = [0, 1, 2].map((k) => Math.floor(Math.min(a[k], b[k], c[k]) / cell)), hi = [0, 1, 2].map((k) => Math.floor(Math.max(a[k], b[k], c[k]) / cell));
        for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z); if (!box.has(k)) box.set(k, []); box.get(k).push(flat.length); }
        flat.push(Float64Array.of(...a, b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]));
    }
    return (ox, oy, oz, dx, dy, dz, far) => {
        let x = Math.floor(ox / cell), y = Math.floor(oy / cell), z = Math.floor(oz / cell);
        const sx = Math.sign(dx) || 1, sy = Math.sign(dy) || 1, sz = Math.sign(dz) || 1, ix = Math.abs(cell / (dx || 1e-9)), iy = Math.abs(cell / (dy || 1e-9)), iz = Math.abs(cell / (dz || 1e-9));
        let tx = ((x + (sx > 0 ? 1 : 0)) * cell - ox) / (dx || 1e-9), ty = ((y + (sy > 0 ? 1 : 0)) * cell - oy) / (dy || 1e-9), tz = ((z + (sz > 0 ? 1 : 0)) * cell - oz) / (dz || 1e-9), t = 0;
        while (t < far) {
            const near = box.get(key(x, y, z));
            if (near) for (const i of near) {
                const f = flat[i], px = dy * f[8] - dz * f[7], py = dz * f[6] - dx * f[8], pz = dx * f[7] - dy * f[6], det = f[3] * px + f[4] * py + f[5] * pz;
                if (Math.abs(det) < 1e-12) continue;
                const g = 1 / det, qx = ox - f[0], qy = oy - f[1], qz = oz - f[2], u = g * (qx * px + qy * py + qz * pz);
                if (u < 0 || u > 1) continue;
                const rx = qy * f[5] - qz * f[4], ry = qz * f[3] - qx * f[5], rz = qx * f[4] - qy * f[3], v = g * (dx * rx + dy * ry + dz * rz);
                if (v < 0 || u + v > 1) continue;
                const hit = g * (f[6] * rx + f[7] * ry + f[8] * rz);
                if (hit > 1e-4 && hit < far) return true;
            }
            if (tx < ty && tx < tz) { t = tx; tx += ix; x += sx; } else if (ty < tz) { t = ty; ty += iy; y += sy; } else { t = tz; tz += iz; z += sz; }
        }
        return false;
    };
}

if (!isMainThread) {
    // One job: how much open sky and key light reaches each point.
    const { list, p, nor, seed } = workerData, hit = solid(list), rand = random(seed), n = p.length / 3, out = new Uint8Array(n * 2);
    for (let i = 0; i < n; i++) {
        const nx = nor[i * 3], ny = nor[i * 3 + 1], nz = nor[i * 3 + 2], ox = p[i * 3] + nx * 0.016, oy = p[i * 3 + 1] + ny * 0.016, oz = p[i * 3 + 2] + nz * 0.016;
        let sky = 0, key = 0;
        for (let r = 0; r < SKY; r++) {
            const t = rand() * Math.PI * 2, u = rand() * 2 - 1, s = Math.sqrt(1 - u * u), dx = nx + s * Math.cos(t), dy = ny + u, dz = nz + s * Math.sin(t), l = Math.hypot(dx, dy, dz) || 1;
            if (dy < 0 && oy + (dy / l) * 1.2 < FLOOR && rand() < 0.75) continue;
            if (!hit(ox, oy, oz, dx / l, dy / l, dz / l, 1.5)) sky += 1;
        }
        for (let r = 0; r < KEY; r++) {
            const dx = -0.62 + (rand() - 0.5) * 0.6, dy = 1 + (rand() - 0.5) * 0.3, dz = 0.42 + (rand() - 0.5) * 0.6, l = Math.hypot(dx, dy, dz);
            if (!hit(ox, oy, oz, dx / l, dy / l, dz / l, 3)) key += 1;
        }
        out[i * 2] = (sky / SKY) * 255; out[i * 2 + 1] = (key / KEY) * 255;
    }
    parentPort.postMessage(out);
} else {
    /** Takes out the finest ripples without shrinking the cloth (Taubin, 1995). */
    const iron = (p, n) => {
        for (let pass = 0; pass < 12; pass++) {
            const old = p.slice(), f = pass % 2 ? -0.53 : 0.5;
            for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
                const near = [], at = j * n + i, side = i === 0 || i === n - 1, end = j === 0 || j === n - 1;
                if (side && end) continue;
                if (!side) near.push(-1, 1);
                if (!end) near.push(-n, n);
                if (side || end) near.splice(0, 9, ...(side ? [-n, n] : [-1, 1]));
                for (let a = 0; a < 3; a++) p[at * 3 + a] += f * (near.reduce((s, o) => s + old[(at + o) * 3 + a], 0) / near.length - old[at * 3 + a]);
            }
        }
    };
    const rand = random(11), pile = createPile(), done = [], below = (p, i, push) => pile.touch(p, i, push), clock = Date.now();
    [0.30, 1.02, 0.12, 0.80].forEach((turn, k) => {
        const c = Math.cos(turn), s = Math.sin(turn), a = rand() * 6, b = rand() * 6, size = SIZES[k];
        const cloth = createCloth({
            n: GRID, size, solids: [SOLID.stand, SOLID.floor], grip: 0.10, extra: k ? below : undefined,
            place: (u, v) => { const x = u * size * 0.985, z = v * size * 0.985; return [x * c - z * s, 0.05 + 0.02 * k + 0.02 * Math.sin(x * 5 + a) * Math.sin(z * 4.3 + b) + 0.012 * rand(), x * s + z * c]; },
        });
        for (let i = 0; i < 150; i++) cloth.step(1 / 60, 14, { drag: i < 80 ? 3.5 : 7 });
        iron(cloth.p, GRID);
        pile.add(cloth.p, GRID);
        done.push({ p: cloth.p, n: GRID });
        console.log("sheet", k, `${Math.round((Date.now() - clock) / 1000)} s`);
    });
    {
        const c = Math.cos(0.32), s = Math.sin(0.32), size = SIZES[4];
        const cloth = createCloth({ n: COVER, size, solids: [SOLID.stand, SOLID.body, SOLID.bow, SOLID.floor], grip: 0.2, extra: below, thick: 0.02, place: (u, v) => { const x = u * size, z = v * size; return [x * c - z * s, 1.42 + 0.01 * rand(), x * s + z * c]; } });
        for (let i = 0; i < 190; i++) cloth.step(1 / 60, 12, { drag: i < 60 ? 2 : 5 });
        done.push({ p: cloth.p, n: COVER, cover: true });
    }

    const net = (n) => { const o = []; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; o.push(a, b, a + 1, a + 1, b, b + 1); } return o; };
    const lock = buildLock(), lp = new Float32Array((lock.data.length / 7) * 3);
    for (let i = 0; i < lp.length / 3; i++) lp.set(lock.data.subarray(i * 7, i * 7 + 3), i * 3);
    const still = done.filter((c) => !c.cover).map(({ p, n }) => ({ p, index: net(n) }));
    const open = [...still, { p: lp, index: Array.from(lock.index) }], under = [...still, { p: done.at(-1).p, index: net(COVER) }];
    const ground = { p: new Float32Array(GROUND * GROUND * 3), nor: new Float32Array(GROUND * GROUND * 3) };
    for (let i = 0; i < GROUND * GROUND; i++) { ground.p.set([((i % GROUND) / (GROUND - 1) - 0.5) * 2 * REACH, FLOOR, (Math.floor(i / GROUND) / (GROUND - 1) - 0.5) * 2 * REACH], i * 3); ground.nor[i * 3 + 1] = 1; }

    const jobs = [...done.map(({ p, n, cover }) => ({ p, nor: normals(p, n), list: cover ? under : open })), { ...ground, list: open }], shade = [];
    let next = 0;
    await Promise.all([0, 1, 2].map(async () => { while (next < jobs.length) { const k = next++; shade[k] = await new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { ...jobs[k], seed: 77 + k } }).on("message", ok).on("error", no)); } }));

    const file = gzipSync(Buffer.concat([...done.map(({ p, n }, k) => pack(p, shade[k], n)), shade.at(-1)]), { level: 9 });
    writeFileSync(new URL("../src/assets/drape.bin", import.meta.url), file);
    console.log("drape.bin", Math.round(file.length / 1024), "KB", `${Math.round((Date.now() - clock) / 1000)} s`);
}
