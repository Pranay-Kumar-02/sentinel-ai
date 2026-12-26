// A flat map of land dots with a button for each place in the feed. The same
// places are listed as text below. Land: Natural Earth 1:110m, public domain.

import { useEffect, useMemo, useRef } from "react";
import LAND from "../../data/landDots.json";
import { useSize } from "../../hooks/useSize";

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const TOP = 76; // latitudes shown: enough for every inhabited place
const BOTTOM = -56;

/** room: [from, to], the part of the width the map may use. Without it, it stands on the right. */
function frame(w, h, room) {
    const phone = w < 960;
    if (room && !phone) { const k = Math.min((room[1] - room[0]) / 344, h / ((TOP - BOTTOM) * 1.12)), x = (room[0] + room[1]) / 2, y = h / 2 + ((TOP + BOTTOM) / 2) * k * 1.12; return { phone, k, at: (lon, lat) => [x + lon * k, y - lat * k * 1.12] }; }
    const k = phone ? w / 352 : Math.min((w * 0.64) / 330, h / ((TOP - BOTTOM) * 1.12));
    const cx = phone ? w / 2 : w - 172 * k;
    const cy = h / 2 + ((TOP + BOTTOM) / 2) * k * 1.12;
    return { phone, k, at: (lon, lat) => [cx + lon * k, cy - lat * k * 1.12] };
}

const box = (side, x, y, r, w) => ({
    right: { left: x + r + 6, top: y - 13, w, h: 26 },
    left: { left: x - r - 6 - w, top: y - 13, w, h: 26 },
    below: { left: x - w / 2, top: y + r + 3, w, h: 26 },
    above: { left: x - w / 2, top: y - r - 29, w, h: 26 },
})[side];
const hits = (a, b) => a.left < b.left + b.w && b.left < a.left + a.w && a.top < b.top + b.h && b.top < a.top + a.h;

/** Names go where they fit. A place whose name fits nowhere keeps its mark. */
function layout(places, w, h, keepOut, room) {
    const { at, phone } = frame(w, h, room), [from, to] = room ?? [0, w];
    const marks = places.map((p) => { const [x, y] = at(p.lon, p.lat); return { ...p, x, y, r: 5 + Math.sqrt(p.count) * (phone ? 1.2 : 1.9) }; });
    const taken = marks.map((m) => ({ left: m.x - m.r - 2, top: m.y - m.r - 2, w: m.r * 2 + 4, h: m.r * 2 + 4, id: m.name }));
    if (keepOut) taken.push(keepOut);
    return marks.map((m) => {
        const width = 16 + String(m.count).length * 10 + m.name.length * 7.2;
        const spot = ["right", "left", "below", "above"].map((s) => box(s, m.x, m.y, m.r, width))
            .find((b) => b.left > from + 2 && b.left + b.w < to - 2 && b.top > 0 && b.top + b.h < h && !taken.some((t) => t.id !== m.name && hits(b, t)));
        if (spot) taken.push({ ...spot, id: m.name });
        return { ...m, spot };
    });
}

export default function FlatMap({ places, chosen, onChoose, label = "Servers by country", unit = "report", room: roomOf, children }) {
    const [ref, { width: w, height: h }] = useSize();
    const canvas = useRef(null);
    const wide = w >= 960;
    const marks = useMemo(() => {
        if (!w || !h) return [];
        const room = roomOf?.(w);
        return layout(places, w, h, wide && !room ? { left: 0, top: 0, w: w * 0.41, h: h * 0.62, id: "" } : null, room);
    }, [places, w, h, wide, roomOf]);

    useEffect(() => {
        if (!w || !h || !canvas.current) return;
        const ratio = window.devicePixelRatio || 1;
        canvas.current.width = Math.round(w * ratio);
        canvas.current.height = Math.round(h * ratio);
        const g = canvas.current.getContext("2d");
        if (!g) return;
        g.scale(ratio, ratio);
        g.fillStyle = css("--map");
        const { at, phone, k } = frame(w, h, roomOf?.(w));
        const size = phone ? 1 : Math.max(1.3, k * 0.5);
        for (let i = 0; i < LAND.length; i += phone ? 6 : 2) {
            const lat = LAND[i + 1] / 10;
            if (lat > TOP + 6 || lat < BOTTOM) continue;
            const [x, y] = at(LAND[i] / 10, lat);
            g.fillRect(x, y, size, size);
        }
    }, [w, h, roomOf]);

    const on = marks.find((m) => m.name === chosen);
    return (
        <div className="intel-map" ref={ref}>
            <canvas ref={canvas} aria-hidden="true" />
            {on && children && wide && <svg className="intel-lead" width={w} height={h} aria-hidden="true"><path pathLength="1" d={`M${on.x} ${on.y + on.r + 4}V${Math.max(on.y + on.r + 4, h - 92)}H${w - 372}`} /></svg>}
            {marks.length > 0 && (
                <ul aria-label={label}>
                    {marks.map((m) => (
                        <li key={m.name}>
                            <button type="button" aria-pressed={m.name === chosen} aria-label={`${m.name}, ${m.count} ${unit}${m.count === 1 ? "" : "s"}`} onClick={() => onChoose(m.name === chosen ? null : m.name)}
                                style={{ left: m.x - 14, top: m.y - 14 }}><i style={{ width: m.r * 2, height: m.r * 2 }} /></button>
                            {m.spot && <span aria-hidden="true" style={{ left: m.spot.left, top: m.spot.top }}><b>{m.count}</b> {m.name}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
