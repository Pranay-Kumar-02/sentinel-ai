// What is cut into and printed on the lock, drawn once into small pictures: the
// maker's name on the front plate, the scale of the dial, and fine wear for all of it.

import { LOCK } from "./cloth.js";
import { DIAL } from "./lock.js";

const FONT = "'Archivo Variable', Arial, sans-serif";
function sheet(w, h, fill = "#000") {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
    g.fillStyle = fill; g.fillRect(0, 0, w, h);
    return [c, g];
}
/** Letters set apart by hand; canvas letter spacing is not in every browser. */
function spaced(g, text, x, y, gap) {
    const wide = [...text].map((t) => g.measureText(t).width), all = wide.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    let at = x - all / 2;
    [...text].forEach((t, i) => { g.fillText(t, at, y); at += wide[i] + gap; });
}

/** The front plate: red is how deep it is cut, green where the cut is filled with paint. */
export function plateMap() {
    const W = 1024, H = Math.round((W * LOCK.h) / (LOCK.w * 2)), k = W / (LOCK.w * 2), [c, g] = sheet(W, H);
    const X = (x) => (x + LOCK.w) * k, Y = (y) => (LOCK.h - y) * k;
    g.fillStyle = g.strokeStyle = "#fff"; g.textBaseline = "alphabetic"; g.textAlign = "left";
    g.font = `600 ${0.043 * k}px ${FONT}`;
    spaced(g, "SENTINEL", X(0), Y(0.297), 0.0145 * k);
    g.fillStyle = "#f00";
    // The mark the dial is read against.
    const tip = DIAL.y + DIAL.r + 0.030;
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(X(-0.008), Y(tip + 0.011)); g.lineTo(X(0.008), Y(tip + 0.011)); g.lineTo(X(0), Y(tip)); g.fill(); g.fillStyle = "#f00";
    // Vents milled at both sides.
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const y = DIAL.y - 0.044 + i * 0.022; g.beginPath(); g.roundRect(X(s * 0.228) - 0.022 * k, Y(y) - 0.0036 * k, 0.044 * k, 0.0072 * k, 0.0036 * k); g.fill(); }
    return c;
}

/** The printed scale of the dial. */
export function faceMap() {
    const S = 1024, [c, g] = sheet(S, S), R = (S / 2) * ((DIAL.r - 0.021) / DIAL.r);
    g.translate(S / 2, S / 2); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = 0; i < 60; i++) {
        const big = i % 5 === 0;
        g.save(); g.rotate((i / 60) * Math.PI * 2); g.globalAlpha = big ? 1 : 0.55;
        g.fillRect(big ? -3.5 : -2, -R + 14, big ? 7 : 4, big ? 48 : 28);
        if (i % 10 === 0) { g.font = `600 50px ${FONT}`; g.fillText(String(i), 0, -R + 98); }
        g.restore();
    }
    return c;
}

/** Red and blue tilt the surface along fine scratches; green is how dull a spot is. */
export function wearMap() {
    const S = 512, [c, g] = sheet(S, S, "rgb(128,128,128)");
    let s = 5; const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const wrapped = (paint) => { for (const x of [-S, 0, S]) for (const y of [-S, 0, S]) { g.save(); g.translate(x, y); paint(); g.restore(); } };
    for (let i = 0; i < 46; i++) {
        const x = rand() * S, y = rand() * S, r = 30 + rand() * 90, v = rand() < 0.5 ? 90 : 170;
        const blot = g.createRadialGradient(x, y, 0, x, y, r); blot.addColorStop(0, `rgba(128,${v},128,0.35)`); blot.addColorStop(1, `rgba(128,${v},128,0)`);
        wrapped(() => { g.fillStyle = blot; g.fillRect(x - r, y - r, r * 2, r * 2); });
    }
    for (let i = 0; i < 260; i++) {
        const x = rand() * S, y = rand() * S, a = rand() * 6.283, l = 8 + rand() * rand() * 130, up = rand() < 0.5 ? 210 : 46;
        g.strokeStyle = `rgba(${up},150,${255 - up},${0.10 + rand() * 0.30})`; g.lineWidth = 0.6 + rand() * 0.5;
        wrapped(() => { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rand() * 0.01, y + Math.sin(a) * l * 0.5, x + Math.cos(a + 0.12) * l, y + Math.sin(a + 0.12) * l); g.stroke(); });
    }
    return c;
}
