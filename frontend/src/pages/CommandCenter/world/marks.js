// What is cut into and printed on the lock, drawn once into small pictures.

import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import { LOCK } from "../cloth";
import { AXIS, CHIPS } from "./layers";

const FONT = "'Archivo Variable', Arial, sans-serif";
function sheet(w, h, fill) {
    const c = Object.assign(document.createElement("canvas"), { width: w, height: h }), g = c.getContext("2d");
    g.fillStyle = fill; g.fillRect(0, 0, w, h);
    return [c, g];
}
function spaced(g, text, x, y, gap) {
    const wide = [...text].map((t) => g.measureText(t).width), all = wide.reduce((a, b) => a + b, 0) + gap * (text.length - 1);
    let at = x - all / 2;
    [...text].forEach((t, i) => { g.fillText(t, at, y); at += wide[i] + gap; });
}
const W = 2048, K = W / (LOCK.w * 2), H = Math.round(LOCK.h * K), X = (x) => (x + LOCK.w) * K, Y = (y) => (LOCK.h - y) * K;
function texture(canvas, sharp, color = false) {
    const t = new CanvasTexture(canvas);
    if (color) t.colorSpace = SRGBColorSpace;
    t.anisotropy = sharp;
    return t;
}

/** The front plate: how deep it is cut, and the pale paint in the cuts. */
export function engraving(sharp) {
    // bare: where the metal shows. Paint is not metal, so it does not mirror the lamps.
    const [deep, g] = sheet(W, H, "#fff"), [paint, p] = sheet(W, H, "#464d52"), [bare, m] = sheet(W, H, "#fff");
    for (const [c, ink] of [[g, "#000"], [p, "#c9d6db"], [m, "#000"]]) {
        c.fillStyle = ink; c.textBaseline = "alphabetic";
        c.font = `600 ${0.044 * K}px ${FONT}`;
        spaced(c, "SENTINEL", X(0), Y(0.150), 0.0150 * K);
        const tip = AXIS + 0.166;
        c.beginPath(); c.moveTo(X(-0.009), Y(tip + 0.014)); c.lineTo(X(0.009), Y(tip + 0.014)); c.lineTo(X(0), Y(tip)); c.fill();
    }
    // Sixty fine marks round the dial, every fifth one longer.
    for (const [c, ink] of [[g, "#000"], [p, "#8d999f"], [m, "#000"]]) {
        c.strokeStyle = ink; c.lineWidth = 0.0013 * K;
        for (let i = 0; i < 60; i++) { if (i === 0) continue; const a = (i / 60) * Math.PI * 2, x = Math.sin(a), y = Math.cos(a), to = i % 5 ? 0.1695 : 0.1745; c.beginPath(); c.moveTo(X(x * 0.1650), Y(AXIS + y * 0.1650)); c.lineTo(X(x * to), Y(AXIS + y * to)); c.stroke(); }
    }
    return { deep: texture(deep, sharp), paint: texture(paint, sharp, true), bare: texture(bare, sharp) };
}

/** The printed scale of the dial. */
export function scale(sharp) {
    const S = 1024, [c, g] = sheet(S, S, "#4d555a"), R = (S / 2) * (0.119 / 0.122);
    g.translate(S / 2, S / 2); g.fillStyle = "#eef8fb"; g.textAlign = "center"; g.textBaseline = "middle";
    for (let i = 0; i < 60; i++) {
        const big = i % 5 === 0;
        g.save(); g.rotate((i / 60) * Math.PI * 2); g.globalAlpha = big ? 1 : 0.6;
        g.fillRect(big ? -3.5 : -2, -R + 16, big ? 7 : 4, big ? 52 : 30);
        if (i % 10 === 0) { g.font = `600 58px ${FONT}`; g.fillText(String(i), 0, -R + 112); }
        g.restore();
    }
    return texture(c, sharp, true);
}

/** Copper paths that lead from chip to chip and to the ring in the middle, always at right or half right angles. */
export function traces(sharp) {
    const [c, g] = sheet(W, H, "#000");
    g.lineJoin = "round"; g.lineCap = "round"; g.strokeStyle = g.fillStyle = "#fff";
    const line = (x0, y0, x1, y1, w) => { const dx = x1 - x0, dy = y1 - y0, d = Math.min(Math.abs(dx), Math.abs(dy)); g.lineWidth = w * 2; g.beginPath(); g.moveTo(X(x0), Y(y0)); if (Math.abs(dx) > Math.abs(dy)) g.lineTo(X(x1 - Math.sign(dx) * d), Y(y0)); else g.lineTo(X(x0), Y(y1 - Math.sign(dy) * d)); g.lineTo(X(x1), Y(y1)); g.stroke(); };
    CHIPS.forEach(([x, y, w, h], i) => {
        const n = Math.max(3, Math.round(Math.max(w, h) / 0.014)), tall = h > w;
        for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n - 0.5, px = tall ? x - Math.sign(x || 1) * w * 0.5 : x + t * w, py = tall ? y + t * h : y + (y > AXIS ? -1 : 1) * h * 0.5;
            const a = Math.atan2(py - AXIS, px) + t * 0.5, rx = Math.cos(a) * 0.142, ry = AXIS + Math.sin(a) * 0.142;
            g.globalAlpha = 0.55 + 0.45 * ((k + i) % 2); line(px, py, rx, ry, 2.6);
            g.beginPath(); g.arc(X(rx), Y(ry), 10, 0, 7); g.fill();
        }
        g.globalAlpha = 0.5; g.lineWidth = 4; g.strokeRect(X(x - w / 2) - 12, Y(y + h / 2) - 12, w * K + 24, h * K + 24);
    });
    g.globalAlpha = 0.9; g.lineWidth = 6; g.beginPath(); g.arc(X(0), Y(AXIS), 0.128 * K, 0, 7); g.stroke(); g.globalAlpha = 0.35; g.beginPath(); g.arc(X(0), Y(AXIS), 0.142 * K, 0, 7); g.stroke();
    return texture(c, sharp, true);
}

/** Lines of a brush, for steel. */
export function brushed(sharp) {
    const S = 512, [c, g] = sheet(S, S, "#808080"); let s = 7; const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < 5200; i++) { const v = Math.round(96 + rand() * 64); g.fillStyle = `rgba(${v},${v},${v},0.5)`; const x = rand() * S, w = 60 + rand() * 420, y = rand() * S; for (const o of [0, -S]) g.fillRect(x + o, y, w, 0.6 + rand()); }
    const t = texture(c, sharp); t.wrapS = t.wrapT = RepeatWrapping;
    return t;
}
