// The lamps of the photo studio. The photographed room gives a dim, natural fill; these soft
// boxes are painted into it before it becomes light, so metal has clean shapes to reflect.
// It costs nothing while drawing.

import { DataUtils } from "three";

// az: 0 is in front of the object, 90 to its right. el: height. w, h: size, all in degrees.
// edge: how soft the border is. fall: how much darker the far side is, [across, up].
const LAMPS = [
    { az: -66, el: 40, w: 62, h: 40, edge: 0.10, fall: [0.55, 0.2], color: [1.0, 0.965, 0.92], power: 7.5 },
    { az: -24, el: -6, w: 56, h: 62, edge: 0.55, fall: [0.7, 0], color: [0.86, 0.94, 1.0], power: 0.95 },
    { az: 171, el: 14, w: 34, h: 96, edge: 0.85, fall: [0, 0.35], color: [0.66, 0.88, 1.0], power: 7 },
    { az: 104, el: 30, w: 7, h: 70, edge: 0.2, fall: [0, 0.3], color: [0.90, 0.97, 1.0], power: 4.5 },
    { az: -142, el: 16, w: 12, h: 90, edge: 0.18, fall: [0, 0.4], color: [0.62, 0.88, 1.0], power: 6 },
    { az: 34, el: 22, w: 4, h: 78, edge: 0.3, fall: [0, 0.5], color: [1.0, 0.98, 0.95], power: 5 },
    { az: 10, el: 80, w: 200, h: 26, edge: 0.6, fall: [0, 0], color: [0.92, 0.96, 1.0], power: 1.0 },
];
const ROOM = 0.30, TURN = 0.34, COOL = [0.92, 1.0, 1.06];
const soft = (x, e) => { const t = Math.min(1, Math.max(0, (1 - Math.abs(x)) / e)); return t * t * (3 - 2 * t); };

/** data: half floats, four a pixel, the top line first. */
export function softBoxes(data, width, height) {
    const out = new Float32Array(width * 3), line = new Uint16Array(width * 4), shift = Math.round(width * TURN);
    for (let y = 0; y < height; y++) {
        const el = 90 - ((y + 0.5) / height) * 180, wide = 1 / Math.max(0.12, Math.cos((el * Math.PI) / 180)), at = y * width * 4;
        for (let x = 0; x < width; x++) {
            const from = at + ((x + shift) % width) * 4, r = [0, 1, 2].map((c) => Math.min(6, DataUtils.fromHalfFloat(data[from + c]))), grey = r[0] * 0.3 + r[1] * 0.59 + r[2] * 0.11;
            // Most of the room's own colour goes; what is left is cool.
            for (let c = 0; c < 3; c++) out[x * 3 + c] = (r[c] * 0.2 + grey * COOL[c] * 0.8) * ROOM;
        }
        for (const l of LAMPS) {
            const v = ((el - l.el) / l.h) * 2;
            if (Math.abs(v) >= 1) continue;
            const half = Math.min(180, (l.w / 2) * wide), mid = (0.75 - l.az / 360) * width, reach = Math.ceil((half / 360) * width), up = soft(v, l.edge) * (1 - l.fall[1] * (0.5 - v / 2));
            for (let k = -reach; k <= reach; k++) {
                const u = k / Math.max(1, (half / 360) * width);
                if (Math.abs(u) >= 1) continue;
                // Columns run against the angle, so the far side is at u = -1.
                const p = l.power * up * soft(u, l.edge) * (1 - l.fall[0] * (0.5 - u / 2)), i = ((Math.round(mid + k) % width) + width) % width;
                for (let c = 0; c < 3; c++) out[i * 3 + c] += l.color[c] * p;
            }
        }
        for (let x = 0; x < width; x++) { for (let c = 0; c < 3; c++) line[x * 4 + c] = DataUtils.toHalfFloat(out[x * 3 + c]); line[x * 4 + 3] = 15360; }
        data.set(line, at);
    }
}
