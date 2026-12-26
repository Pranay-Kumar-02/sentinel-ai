// The steel ring under the plain globe: the same clock and chart as dais.js, 24 hours round it and on each
// hour a bar as tall as the attack events counted in it. The steel is drawn once and then only copied.

const HOURS = 24, STEP = (Math.PI * 2) / HOURS, Y = -1, N = 144, BARS = 1.262, TALL = 0.25;
// The outline of the steel, from the inner edge over the groove to the foot: [radius, height].
const LINE = [[1.10, Y - 0.05], [1.10, Y - 0.006], [1.106, Y], [1.176, Y], [1.182, Y - 0.026], [1.342, Y - 0.026], [1.348, Y + 0.002], [1.372, Y + 0.002], [1.474, Y - 0.072], [1.486, Y - 0.074], [1.492, Y - 0.082], [1.492, Y - 0.112], [1.47, Y - 0.128]];
const FACE = 7;

export function createRing(sheet) {
    let list = [], front = 0, key = "", back = null, fore = null, strip = [0, 0, 1, 1];

    /** Light of the studio on polished steel: two long lamps and a dark floor. */
    const steel = (nx, ny, nz, face) => {
        const a = Math.atan2(nx, nz), up = Math.max(0, ny), lamps = Math.exp(-(((a + 0.75) / 0.2) ** 2)) + 0.75 * Math.exp(-(((a - 0.95) / 0.16) ** 2)) + 0.3 * Math.exp(-(((a - 0.1) / 0.5) ** 2)) + 0.35 * Math.exp(-(((Math.abs(a) - 2.6) / 0.3) ** 2));
        const l = face ? 0.075 + 0.03 * up + 0.13 * lamps : 0.035 + 0.075 * up + 0.95 * lamps * (0.25 + 0.75 * up * up);
        return `rgb(${Math.round(205 * l + 5)}, ${Math.round(224 * l + 8)}, ${Math.round(232 * l + 10)})`;
    };

    const poly = (g, pts, fill) => { g.fillStyle = fill; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); };
    const strength = (see) => 0.25 + 0.75 * see;

    function paint(g, cam, half, see) {
        const at = (r, y, a) => cam.see(Math.sin(a) * r, y, Math.cos(a) * r), mine = (a) => (Math.cos(a) >= 0) === half;
        g.globalAlpha = strength(see);
        if (!half) {
            // The floor: light from the globe, and fine circles that fade into the dark.
            const [x, y] = cam.see(0, Y - 0.13, 0), [rx] = cam.see(2.6, Y - 0.13, 0), [, ry] = cam.see(0, Y - 0.13, 2.6), wide = rx - x, flat = Math.max(0.02, (ry - y) / wide);
            g.save(); g.translate(x, y); g.scale(1, flat);
            const pool = g.createRadialGradient(0, 0, 0, 0, 0, wide); pool.addColorStop(0, "rgba(70, 150, 175, 0.20)"); pool.addColorStop(0.55, "rgba(50, 120, 140, 0.09)"); pool.addColorStop(1, "rgba(50, 120, 140, 0)");
            g.fillStyle = pool; g.beginPath(); g.arc(0, 0, wide, 0, Math.PI * 2); g.fill(); g.restore();
            g.lineWidth = 1;
            for (let i = 0; i < 3; i++) { g.strokeStyle = `rgba(90, 170, 190, ${0.16 * Math.exp(-i * 0.75)})`; g.beginPath(); for (let k = 0; k <= 96; k++) { const p = at(1.86 + i * 0.46, Y - 0.13, (k / 96) * Math.PI * 2); if (p[2] > cam.dist - 0.5) continue; if (k) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); } g.stroke(); }
        }
        const quads = [];
        for (let i = 0; i < LINE.length - 1; i++) {
            const [r0, y0] = LINE[i], [r1, y1] = LINE[i + 1], l = Math.hypot(r1 - r0, y1 - y0), nr = (y0 - y1) / l, ny = (r1 - r0) / l;
            for (let k = 0; k < N; k++) {
                const a0 = (k / N) * Math.PI * 2, a1 = ((k + 1) / N) * Math.PI * 2 + 0.004, a = (a0 + a1) / 2;
                if (!mine(a)) continue;
                const s = Math.sin(a), c = Math.cos(a), eyeY = cam.aim + Math.sin(cam.pitch) * cam.dist, eyeZ = Math.cos(cam.pitch) * cam.dist, rm = (r0 + r1) / 2;
                // Only what is turned to the viewer.
                if (nr * s * (0 - s * rm) + ny * (eyeY - (y0 + y1) / 2) + nr * c * (eyeZ - c * rm) <= 0) continue;
                quads.push([c * rm, at(r0, y0, a0), at(r0, y0, a1), at(r1, y1, a1), at(r1, y1, a0), steel(nr * s, ny, nr * c, i === FACE)]);
            }
        }
        quads.sort((p, q) => p[0] - q[0]);
        for (const [, a, b, c, d, tone] of quads) poly(g, [a, b, c, d], tone);

        // The engraved hours, each laid on the slope of the ring.
        const [r0, y0] = LINE[FACE], [r1, y1] = LINE[FACE + 1];
        g.textAlign = "center"; g.textBaseline = "middle"; g.font = "600 20px 'Archivo Variable', sans-serif";
        for (let k = 0; k < HOURS; k++) for (let m = 0; m < 6; m++) {
            const a = (k + m / 6 - front) * STEP;
            if (!mine(a) || Math.cos(a) < 0.02) continue;
            if (m) { if (m === 1 || m === 5) continue; const p = at(r0 + (r1 - r0) * 0.12, y0 + (y1 - y0) * 0.12, a), long = m === 3 ? 0.5 : 0.32, q = at(r0 + (r1 - r0) * long, y0 + (y1 - y0) * long, a); g.strokeStyle = "rgba(160, 190, 200, 0.55)"; g.lineWidth = 1; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); continue; }
            const mid = at((r0 + r1) / 2, (y0 + y1) / 2, a), side = at((r0 + r1) / 2, (y0 + y1) / 2, a + 0.02), low = at(r1, y1, a), high = at(r0, y0, a), wide = 1.423 * 0.02;
            g.save(); g.transform((side[0] - mid[0]) / wide * 0.0029, (side[1] - mid[1]) / wide * 0.0029, (low[0] - high[0]) / 0.126 * 0.0029, (low[1] - high[1]) / 0.126 * 0.0029, mid[0], mid[1]);
            g.fillStyle = k % 6 === 0 ? "rgb(242, 251, 255)" : "rgb(170, 196, 206)"; g.fillText(`${String(k).padStart(2, "0")}:00`, 0, 0); g.restore();
        }

        g.globalAlpha = 1;
    }

    /** The bars: smoked glass, bright at the top edge. The running hour is not over, so it is outlined. */
    function bars(g, cam, half, { grow, see }) {
        const most = Math.max(1, ...list.map((h) => h.n)), order = [];
        for (let i = 0; i < list.length; i++) { const a = (list[i].hour + 0.5 - front) * STEP; if ((Math.cos(a) >= 0) === half) order.push([Math.cos(a) * BARS, i, a]); }
        g.globalAlpha = strength(see);
        order.sort((p, q) => p[0] - q[0]);
        for (const [, i, a] of order) {
            const k = 1 - Math.pow(1 - Math.max(0, Math.min(1, grow * 1.7 - list[i].hour * 0.028)), 3), tall = (list[i].n / most) * TALL * k;
            if (tall < 0.002) continue;
            const c = Math.cos(a), s = Math.sin(a), put = (x, y, z) => cam.see(s * (BARS + z) + c * x, Y - 0.026 + y, c * (BARS + z) - s * x), z = c >= 0 ? 0.011 : -0.011, now = i === list.length - 1;
            const [p0, p1, p2, p3] = [put(-0.0575, 0, z), put(0.0575, 0, z), put(0.0575, tall, z), put(-0.0575, tall, z)], [t2, t3] = [put(0.0575, tall, -z), put(-0.0575, tall, -z)];
            const light = g.createLinearGradient(p3[0], p3[1], p0[0], p0[1]);
            light.addColorStop(0, now ? "rgba(150, 228, 250, 0.34)" : "rgba(118, 214, 242, 0.92)"); light.addColorStop(0.16, now ? "rgba(70, 150, 175, 0.24)" : "rgba(58, 132, 156, 0.90)"); light.addColorStop(1, now ? "rgba(20, 46, 56, 0.45)" : "rgba(14, 34, 42, 0.92)");
            poly(g, [p0, p1, p2, p3], light); poly(g, [p3, p2, t2, t3], now ? "rgba(190, 240, 252, 0.8)" : "rgb(196, 242, 254)");
            if (now) { g.strokeStyle = "rgba(170, 236, 252, 0.9)"; g.lineWidth = 1; g.beginPath(); for (const [j, p] of [p0, p3, p2, p1].entries()) if (j) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); g.stroke(); }
        }
        g.globalAlpha = 1;
    }

    return {
        /** hours: [{ t (seconds), n }], oldest first; the last one is still running. */
        hours(hours) { list = hours.slice(-HOURS).map((h) => ({ n: h.n, hour: new Date(h.t * 1000).getUTCHours() })); key = ""; },
        /** Brings the time that is shown to the front. */
        turn(t) { const d = new Date(t * 1000); front = d.getUTCHours() + d.getUTCMinutes() / 60; key = ""; },
        changed() { key = ""; },
        /** Everything behind the globe: the room, given as room(g), and the far half of the ring. */
        behind(g, cam, w, h, ratio, view, room) {
            // The light comes up in a few steps, not in a new drawing for every picture.
            const see = Math.round(view.see * 6) / 6, now = [w, h, ratio, cam.dist, cam.pitch, see].join();
            if (now !== key) {
                key = now;
                const cw = Math.round(w * ratio), ch = Math.round(h * ratio);
                back ??= sheet(1, 1, { alpha: false }); fore ??= sheet(1, 1);
                // Only the strip with the near half is kept, so little has to be laid over the globe each time.
                const [x0] = cam.see(-1.6, Y - 0.05, 0.4), [x1] = cam.see(1.6, Y - 0.05, 0.4), y0 = Math.min(cam.see(-1.5, Y + TALL, 0)[1], cam.see(0, Y + TALL, 1.2)[1]) - 6;
                strip = [Math.max(0, Math.floor(x0 * ratio)), Math.max(0, Math.floor(y0 * ratio)), 0, 0];
                strip[2] = Math.max(1, Math.min(cw, Math.ceil(x1 * ratio)) - strip[0]); strip[3] = Math.max(1, ch - strip[1]);
                for (const [[c], a, b] of [[back, cw, ch], [fore, strip[2], strip[3]]]) if (c.width !== a || c.height !== b) { c.width = a; c.height = b; }
                back[1].setTransform(ratio, 0, 0, ratio, 0, 0); room(back[1]); paint(back[1], cam, false, see);
                fore[1].setTransform(1, 0, 0, 1, 0, 0); fore[1].clearRect(0, 0, strip[2], strip[3]); fore[1].setTransform(ratio, 0, 0, ratio, -strip[0], -strip[1]); paint(fore[1], cam, true, see);
            }
            g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(back[0], 0, 0); g.setTransform(ratio, 0, 0, ratio, 0, 0); g.globalCompositeOperation = "source-over"; bars(g, cam, false, view);
        },
        /** The near half, in front of the globe. */
        before(g, cam, ratio, view) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(fore[0], strip[0], strip[1]); g.setTransform(ratio, 0, 0, ratio, 0, 0); bars(g, cam, true, view); },
    };
}
