// A globe of land dots with a mark for each place in the feed. It turns only
// when a report is chosen, and stands still otherwise. The lit side is where it
// is day right now. Land: Natural Earth 1:110m, public domain.

import { useEffect, useRef } from "react";
import LAND from "../../data/landDots.json";
import { useMotionReduced } from "../../hooks/useMotionReduced";
import { useSize } from "../../hooks/useSize";
import { useTheme } from "../../hooks/useTheme";
import { sunAt } from "../../utils/watch";

const RAD = Math.PI / 180;

/** `fit` puts the globe in the middle of its box; without it, between the lists of the home page. */
function paint(canvas, w, h, view, places, fit) {
    const style = getComputedStyle(canvas);
    const css = (name) => style.getPropertyValue(name).trim();
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
    const g = canvas.getContext("2d");
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);

    const phone = window.innerWidth <= 1000;
    const R = fit ? Math.min(w * 0.4, h * 0.44) : phone ? Math.min(w * 0.42, 158) : Math.max(Math.min((w - 868) / 2, h * 0.4, 430), 165);
    const cx = fit ? w / 2 : phone ? w / 2 : w < 1200 ? w * 0.355 + (w * 0.645 - 250) / 2 : (490 + w - 330) / 2 + 6;
    const cy = fit ? h / 2 : phone ? h / 2 : R + 30;
    const sun = sunAt(Date.now());
    const [sinV, cosV] = [Math.sin(view[1] * RAD), Math.cos(view[1] * RAD)];
    const at = (lon, lat) => {
        const a = (lon - view[0]) * RAD;
        const b = lat * RAD;
        return [
            cx + R * Math.cos(b) * Math.sin(a),
            cy - R * (cosV * Math.sin(b) - sinV * Math.cos(b) * Math.cos(a)),
            sinV * Math.sin(b) + cosV * Math.cos(b) * Math.cos(a),
        ];
    };
    const light = (lon, lat) => Math.sin(lat * RAD) * Math.sin(sun[1] * RAD) + Math.cos(lat * RAD) * Math.cos(sun[1] * RAD) * Math.cos((lon - sun[0]) * RAD);

    // Sea: shaded from the point under the sun, or fully dark when that is behind.
    const s = at(...sun);
    const away = s[2] < 0 ? 1.6 : 1;
    const [sx, sy] = [cx + (s[0] - cx) * away, cy + (s[1] - cy) * away];
    const sea = g.createRadialGradient(sx, sy, 0, sx, sy, R * 1.75);
    if (s[2] < -0.35) { sea.addColorStop(0, css("--globe-2")); sea.addColorStop(1, css("--globe-3")); }
    else [0, 0.5, 0.8, 1].forEach((stop, i) => sea.addColorStop(stop, css(`--globe-${i}`)));
    g.fillStyle = sea;
    g.strokeStyle = css("--control");
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, R, 0, 7);
    g.fill();
    g.stroke();

    const land = [0, 1, 2].map((i) => css(`--land-${i}`));
    for (let i = 0; i < LAND.length; i += 2) {
        const [lon, lat] = [LAND[i] / 10, LAND[i + 1] / 10];
        const p = at(lon, lat);
        if (p[2] < 0.04) continue;
        const l = light(lon, lat);
        const z = (phone ? 0.75 : 1.25) * (0.65 + 0.55 * p[2]) * 1.3;
        g.globalAlpha = 0.35 + 0.65 * p[2];
        g.fillStyle = land[l > 0.12 ? 0 : l > -0.08 ? 1 : 2];
        g.fillRect(p[0] - z / 2, p[1] - z / 2, z, z);
    }
    g.globalAlpha = 1;

    // Marks and names. The same places are listed as text beside the globe.
    const [red, deck, ink, soft] = ["--red", "--bg", "--text", "--text-sub"].map(css);
    const family = css("--font-body");
    const used = [];
    const seen = places.map((q) => ({ ...q, p: at(q.lon, q.lat) })).filter((q) => q.p[2] > 0.08).sort((a, b) => a.p[1] - b.p[1]);
    g.textBaseline = "middle";
    for (const { name, count, p } of seen) {
        const dir = p[0] < cx ? 1 : -1;
        const ex = p[0] + dir * (phone ? 16 : 26);
        g.font = `700 16px ${family}`;
        const n = String(count);
        const nw = g.measureText(n).width;
        g.font = `400 13px ${family}`;
        const width = nw + 7 + g.measureText(name).width + 16;
        const left = dir > 0 ? ex + 12 : ex - 12 - width;
        let y = p[1] - (phone ? 14 : 22);
        for (const u of used) if (Math.abs(u.y - y) < 27 && left < u.left + u.width && u.left < left + width) y = u.y + 28;
        used.push({ y, left, width });

        g.strokeStyle = red;
        g.lineWidth = 1.2;
        g.beginPath();
        g.moveTo(p[0], p[1]);
        g.lineTo(ex, y);
        g.lineTo(ex + dir * 10, y);
        g.stroke();
        const size = 4 + Math.sqrt(count) * 1.6;
        g.fillStyle = deck;
        g.beginPath(); g.arc(p[0], p[1], size + 2, 0, 7); g.fill();
        g.fillStyle = red;
        g.beginPath(); g.arc(p[0], p[1], size, 0, 7); g.fill();

        g.fillStyle = deck;
        g.globalAlpha = 0.84;
        g.fillRect(left, y - 12, width, 24);
        g.globalAlpha = 1;
        g.fillStyle = ink;
        g.font = `700 16px ${family}`;
        g.fillText(n, left + 8, y + 1);
        g.fillStyle = soft;
        g.font = `400 13px ${family}`;
        g.fillText(name, left + 15 + nw, y + 1);
    }
}

/** `target` is [lon, lat]: where to turn. */
export default function Globe({ places, target, fit = false }) {
    const [box, { width, height }] = useSize();
    const canvas = useRef(null);
    const view = useRef(null);
    const still = useMotionReduced();
    const { colors } = useTheme();
    const [lon, lat] = target ?? [];

    useEffect(() => {
        if (!width || !height) return undefined;
        const draw = () => canvas.current && paint(canvas.current, width, height, view.current, places, fit);
        const to = lon === undefined ? [10, 16] : [lon, Math.max(-50, Math.min(50, lat))];
        const from = view.current;
        // The first view is simply there; later choices turn to it.
        if (!from || still || (from[0] === to[0] && from[1] === to[1])) {
            view.current = to;
            draw();
            return undefined;
        }
        const turn = ((to[0] - from[0] + 540) % 360 + 360) % 360 - 180;
        const start = performance.now();
        let frame = requestAnimationFrame(function step(t) {
            const k = Math.min(1, Math.max(0, (t - start) / 700));
            const e = 1 - (1 - k) ** 3;
            view.current = k === 1 ? to : [from[0] + turn * e, from[1] + (to[1] - from[1]) * e];
            draw();
            if (k < 1) frame = requestAnimationFrame(step);
        });
        return () => cancelAnimationFrame(frame);
    }, [width, height, places, lon, lat, still, colors, fit]);

    const words = places.length ? `Servers in the latest reports: ${places.map((p) => `${p.count} in ${p.name}`).join(", ")}.` : "No report locations to show.";
    return <div className="watch-globe" ref={box}><canvas ref={canvas} role="img" aria-label={`Globe. ${words}`} /></div>;
}
