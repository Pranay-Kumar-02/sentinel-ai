// The globe and its canvas: starts the hall, plays each attack at its moment, and answers the
// hand. It is drawn only while it can be seen. The names over the countries are plain text.

import { useEffect, useImperativeHandle, useRef } from "react";
import { gsap } from "../../../motion/clock";
import { sceneFiles } from "../../CommandCenter/world/files";
import { bandOf, matches } from "../../../utils/attacks";
import { countryName } from "../../../utils/watch";

const secs = () => Date.now() / 1000;

/** Does this browser give the page its graphics chip? Chrome takes it away until its next start after the driver has failed a few times. */
function hasGraphics() {
    try {
        const g = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
        g?.getExtension("WEBGL_lose_context")?.loseContext();
        return Boolean(g);
    } catch { return false; }
}

/** The names go beside their light, and move down where two would meet. */
function nameTags(box, world, width, [first, last]) {
    const used = [], tags = [...box.querySelectorAll("button")];
    let lines = "";
    for (const tag of tags) {
        const [x, y, face] = world.spot(+tag.dataset.lon, +tag.dataset.lat), near = face > 0.2;
        tag.style.opacity = near ? 1 : 0;
        tag.style.pointerEvents = near ? "auto" : "none";
        if (!near) continue;
        const wide = tag.offsetWidth, dir = x < width / 2 ? -1 : 1, end = x + dir * 24, left = Math.max(first, Math.min(last - wide, dir > 0 ? end + 6 : end - 6 - wide));
        let ty = y - 18;
        for (const u of used) if (Math.abs(u.y - ty) < 28 && left < u.left + u.wide && u.left < left + wide) ty = u.y + 29;
        used.push({ y: ty, left, wide });
        tag.style.transform = `translate(${left.toFixed(1)}px, ${(ty - 14).toFixed(1)}px)`;
        const to = dir > 0 ? left : left + wide;
        lines += `M${x.toFixed(1)} ${y.toFixed(1)}L${(to - dir * 6).toFixed(1)} ${ty.toFixed(1)}H${to.toFixed(1)}`;
    }
    box.querySelector("path").setAttribute("d", lines);
}

/**
 * player: the attacks. minute: the last minute in numbers. filter: { place, band }.
 * onShown gets the attacks as their moment comes; onState hears "live", "plain" (the same globe drawn
 * without the graphics chip) or "failed".
 */
export default function Globe({ ref, player, minute, hours, filter, spinning, still, layout, names: most = 3, onShown, onChoose, onState }) {
    const box = useRef(null), names = useRef(null), live = useRef(null);
    const latest = useRef({});
    const spots = (list) => list.filter(([c]) => player.places[c]).map(([code, count]) => ({ code, count, lon: player.places[code][0], lat: player.places[code][1] }));
    const stations = spots(minute.to), hit = new Set(stations.map((s) => s.code)), sources = spots(minute.from);
    useEffect(() => { latest.current = { filter, onShown, onChoose, spinning, hours, layout, lights: [sources, stations] }; });

    useImperativeHandle(ref, () => ({
        /** Brings a country to the front. */
        face(lon, lat) {
            const w = live.current;
            if (!w) return;
            const k = { v: 0 }, a = w.view.lon, b = w.view.lat, far = ((lon - a + 540) % 360) - 180, high = Math.max(-40, Math.min(46, lat * 0.8 + 6));
            w.hold();
            gsap.to(k, { v: 1, duration: still ? 0 : 1.25, ease: "power3.inOut", onUpdate: () => { w.view.lon = a + far * k.v; w.view.lat = b + (high - b) * k.v; w.touch(); }, onComplete: () => w.release() });
        },
        zoom(by) { const w = live.current; if (!w) return; const k = { v: w.view.zoom }; gsap.to(k, { v: Math.max(w.ZOOM[0], Math.min(w.ZOOM[1], w.view.zoom * by)), duration: still ? 0 : 0.6, ease: "power2.out", onUpdate: () => w.zoom(k.v), onComplete: () => w.zoom(k.v) }); },
        clear() { live.current?.clear(); },
    }), [still]);

    useEffect(() => {
        const el = box.current, stop = new AbortController(), undo = [() => stop.abort()];
        const on = (type, fn, more) => el.addEventListener(type, fn, { signal: stop.signal, ...more });
        let world = null, seen = true, age = 0, free = [0, 0], close = () => {};
        undo.push(() => close());

        // The attacks go on by the clock, whether or not the picture is ready or on the screen.
        const tick = (time, delta) => {
            const now = secs(), due = player.take(now);
            const show = due.filter((a) => matches(a, latest.current.filter));
            if (show.length) latest.current.onShown(show);
            if (!world || !seen) return;
            for (const a of show) world.fire(player.places[a.from], player.places[a.to], bandOf(a.level));
            age += delta;
            world.frame(delta / 1000, age > 1500);
            const near = String(world.view.zoom < 0.9);
            if (el.dataset.near !== near) el.dataset.near = near;
            if (names.current) nameTags(names.current, world, el.clientWidth, free);
        };
        gsap.ticker.add(tick);
        undo.push(() => gsap.ticker.remove(tick));

        /** Builds the globe. When the 3D one cannot start, or gives up later, the plain one takes its place. */
        const begin = async (plain) => {
            const over = new AbortController(), undo = [() => over.abort()];
            const canvas = el.insertBefore(document.createElement("canvas"), el.firstChild);
            undo.push(() => canvas.remove());
            close = () => { close = () => {}; world = live.current = null; undo.forEach((f) => f()); };
            const fail = () => { if (over.signal.aborted) return; close(); if (plain) { onState("failed"); return; } onState("loading"); begin(true); };
            try { await build(plain, canvas, over.signal, undo, fail); } catch (e) { if (e.name !== "AbortError") fail(); }
        };
        const build = async (plain, canvas, signal, undo, fail) => {
            if (!plain) sceneFiles(["studio", "wear", "stars", "day", "night", "clouds", "east", "north", "water"]);
            const make = plain ? (await import("./plain")).createPlainHall : (await import("./stage")).createHall;
            if (signal.aborted) return;
            const made = await make(canvas, { signal, still, onFail: fail });
            const fit = () => { const { free: room, ...stand } = latest.current.layout(el.clientWidth, el.clientHeight); free = room; made.size(el.clientWidth, el.clientHeight, stand); };
            fit();
            const size = new ResizeObserver(fit); size.observe(el);
            const eye = new IntersectionObserver(([e]) => { seen = e.isIntersecting; made.touch(); }); eye.observe(el);
            undo.unshift(() => size.disconnect(), () => eye.disconnect());
            made.places(...latest.current.lights); made.hours(latest.current.hours ?? []); made.clock(secs()); made.spin(latest.current.spinning);
            world = live.current = made;
            // What landed in the last seconds before the picture was ready is drawn as it stands.
            for (const a of player.minute(secs(), still ? 12 : 3)) if (matches(a, latest.current.filter)) made.fire(player.places[a.from], player.places[a.to], bandOf(a.level), still ? {} : { delay: 0.6 });
            onState(plain ? "plain" : "live");
            // One arrival: the light comes up, the globe comes closer, the hours rise.
            if (!still) { const come = gsap.timeline().to(made.view, { see: 1, duration: 2.2, ease: "power2.out" }).to(made.view, { grow: 1, duration: 1.8, ease: "none" }, 0.9); undo.unshift(() => come.kill()); }
            const clock = setInterval(() => made.clock(secs()), 30_000), later = setTimeout(() => made.finer().catch(() => {}), 3000);
            undo.unshift(() => clearInterval(clock), () => clearTimeout(later));
        };
        begin(!hasGraphics());

        // ── The hand ──
        let grip = null;
        const turn = (px) => (px / Math.max(200, el.clientHeight)) * 100 * (world?.view.zoom ?? 1);
        on("pointerdown", (e) => {
            if (!world || e.button || e.target.closest("button, a")) return;
            grip = { id: e.pointerId, x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], t: e.timeStamp, vx: 0, vy: 0, touch: e.pointerType === "touch" };
            world.hold();
            if (!grip.touch) el.setPointerCapture(e.pointerId);
        });
        on("pointermove", (e) => {
            if (!grip || e.pointerId !== grip.id) return;
            const dx = e.clientX - grip.x, dy = grip.touch ? 0 : e.clientY - grip.y, dt = Math.max(1, e.timeStamp - grip.t) / 1000;
            // A finger that moves up or down scrolls the page, so only the mouse tilts the globe.
            world.drag(-turn(dx), turn(dy));
            grip.vx += (-turn(dx) / dt - grip.vx) * 0.35; grip.vy += (turn(dy) / dt - grip.vy) * 0.35;
            Object.assign(grip, { x: e.clientX, y: e.clientY, t: e.timeStamp });
        });
        const end = (e) => {
            if (!grip || e.pointerId !== grip.id) return;
            const still2 = Math.hypot(e.clientX - grip.from[0], e.clientY - grip.from[1]) < 6, late = e.timeStamp - grip.t > 90;
            world.release(late || still2 ? 0 : grip.vx, late || still2 ? 0 : grip.vy);
            if (still2 && e.type === "pointerup") {
                // A tap takes the nearest light, if one is close.
                const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
                let best = null, near = 26;
                for (const [code, at] of Object.entries(player.places)) { const [px, py, face] = world.spot(...at), d = Math.hypot(px - x, py - y); if (face > 0.1 && d < near) { near = d; best = code; } }
                latest.current.onChoose(best);
            }
            grip = null;
        };
        on("pointerup", end); on("pointercancel", end);
        on("keydown", (e) => {
            const by = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 9], ArrowDown: [0, -9] }[e.key];
            if (!by || !world || e.target !== el) return;
            e.preventDefault(); world.drag(...by);
        });
        return () => undo.forEach((f) => f());
    }, [player, still, onState]);

    useEffect(() => { live.current?.spin(spinning); }, [spinning]);
    useEffect(() => { if (hours) live.current?.hours(hours); }, [hours]);

    const tags = [...stations.map((s) => ({ ...s, station: true })), ...sources.filter((s) => !hit.has(s.code)).slice(0, most)];
    const key = [...stations, ...sources].map((s) => `${s.code}${s.count}`).join();
    useEffect(() => {
        const w = live.current;
        if (!w) return;
        w.places(sources, stations);
        // In the quiet version the rays are drawn anew with each count.
        if (still) { w.clear(); for (const a of player.minute(secs(), 12)) if (matches(a, latest.current.filter)) w.fire(player.places[a.from], player.places[a.to], bandOf(a.level)); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key, still]);

    return (
        <div ref={box} className="hall-globe" tabIndex={0} role="group" aria-label="Globe with the live attacks. The arrow keys turn it. The same facts are listed as text beside it.">
            <div ref={names} className="hall-names">
                <svg aria-hidden="true"><path /></svg>
                {tags.map((t) => (
                    <button key={t.code} type="button" tabIndex={-1} data-lon={t.lon} data-lat={t.lat} data-station={t.station || undefined} data-on={filter.place === t.code || undefined}
                        aria-label={`${countryName(t.code)}, ${t.count} ${t.count === 1 ? "attack" : "attacks"}`} onClick={() => onChoose(filter.place === t.code ? null : t.code)}><b>{t.count}</b>{countryName(t.code)}</button>
                ))}
            </div>
        </div>
    );
}
