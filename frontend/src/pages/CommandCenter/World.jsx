// The live scene behind the home page. It is drawn only while it can be seen. Without
// motion or without WebGL 2 there is no canvas; the page then shows its still pictures.

import { useEffect, useRef, useState } from "react";
import { gsap } from "../../motion/clock";
import { sceneFiles } from "./world/files";

const interactive = "a, button, input, textarea, form, label, h1, h2, h3, p, li";

/** Where the names of the places go: beside their mark, moved down where two would meet. */
function placeNames(svg, tags, world, width, height) {
    const used = [];
    let lines = "";
    world.earth.marks(world.camera, width, height, (i, x, y, face) => {
        const tag = tags[i];
        if (!tag) return;
        const near = face > 0.16;
        tag.style.opacity = near ? 1 : 0;
        if (!near) return;
        tag.wide ??= tag.offsetWidth;
        const dir = x < tags.mid ? -1 : 1, end = x + dir * 26, left = dir > 0 ? end + 8 : end - 8 - tag.wide;
        let ty = y - 20;
        for (const u of used) if (Math.abs(u.y - ty) < 25 && left < u.left + u.wide && u.left < left + tag.wide) ty = u.y + 26;
        used.push({ y: ty, left, wide: tag.wide });
        tag.style.transform = `translate(${left.toFixed(1)}px, ${(ty - 12).toFixed(1)}px)`;
        lines += `M${x.toFixed(1)} ${y.toFixed(1)}L${end.toFixed(1)} ${ty.toFixed(1)}h${dir * 6}`;
    });
    svg.firstChild.setAttribute("d", lines);
}

/** gaps: how many cells of the shield stand open. days: checks on each of the last days, today first. */
export default function World({ page, places, target, gaps, days, onState }) {
    const box = useRef(null), names = useRef(null), live = useRef(null);
    const [scene, setScene] = useState("hero");
    const latest = useRef({ places, gaps, days });

    useEffect(() => {
        const el = box.current, host = page.current, stop = new AbortController();
        const undo = [() => stop.abort()];
        const on = (t, type, fn) => t.addEventListener(type, fn, { passive: true, signal: stop.signal });
        const fail = () => { if (!stop.signal.aborted) onState("failed"); };
        const canvas = el.insertBefore(document.createElement("canvas"), el.firstChild);
        undo.push(() => canvas.remove());

        (async () => {
            sceneFiles();
            const [{ createWorld }, { tellStory }] = await Promise.all([import("./world/stage"), import("./world/story")]);
            if (stop.signal.aborted) return;
            const world = await createWorld(canvas, { signal: stop.signal, onFail: fail });
            live.current = world;
            const fit = () => { world.size(el.clientWidth, el.clientHeight); world.touch(); };
            fit();
            world.warm();
            const size = new ResizeObserver(fit);
            size.observe(el);
            world.earth.places(latest.current.places); world.holes(latest.current.gaps); world.days(latest.current.days);
            let seen = true, name = "hero", age = 0, quiet;
            const frame = (time, delta) => {
                if (!seen) return;
                age += delta;
                world.frame(delta / 1000, age > 1500);
                if (name === "world" && names.current) {
                    const tags = names.current.querySelectorAll("span");
                    tags.mid = ((world.rig.sx + 1) / 2) * el.clientWidth;
                    placeNames(names.current.querySelector("svg"), tags, world, el.clientWidth, el.clientHeight);
                }
            };
            gsap.ticker.add(frame);
            const end = tellStory(host, world, { onScene: (n) => { name = n; setScene(n); }, onSeen: (s) => { seen = s; world.touch(); } });
            undo.unshift(() => gsap.ticker.remove(frame), end, () => size.disconnect(), () => clearTimeout(quiet), () => { live.current = null; });
            onState("live");
            const spot = (e) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1]; };
            on(window, "pointermove", (e) => { if (e.pointerType === "mouse") world.aim(spot(e)); });
            on(document.documentElement, "pointerleave", () => world.aim(null));
            // While something is typed or pasted the shield answers; a tap on it sends a wave from there.
            const hero = host.querySelector('[data-scene="hero"]');
            on(hero, "input", () => { world.busy(true); clearTimeout(quiet); quiet = setTimeout(() => world.busy(false), 1400); });
            on(host, "click", (e) => { if (!e.target.closest(interactive)) world.tap(spot(e)); });
            // The first picture is there; the finer Earth can follow.
            const later = setTimeout(() => world.finer().catch(() => {}), 2500);
            undo.unshift(() => clearTimeout(later));
        })().catch((e) => { if (e.name !== "AbortError") fail(); });
        return () => undo.forEach((f) => f());
    }, [page, onState]);

    useEffect(() => { latest.current = { places, gaps, days }; const w = live.current; if (w) { w.earth.places(places); w.holes(gaps); w.days(days); } }, [places, gaps, days]);

    // The globe turns to the report in question, or stands as the Earth does now.
    const [lon, lat] = target ?? [null, null];
    useEffect(() => {
        const world = live.current;
        if (!world) return undefined;
        const from = world.facing(), k = { v: 0 };
        const turn = gsap.to(k, { v: 1, duration: 1.3, ease: "power3.inOut", onUpdate: () => world.face(lon, lat, k.v, from) });
        return () => turn.kill();
    }, [lon, lat, scene]);

    return (
        <div ref={box} className="d3-world" data-scene-now={scene} aria-hidden="true">
            <div ref={names} className="d3-names">
                <svg><path /></svg>
                {places.map((p) => <span key={p.name}><b>{p.count}</b>{p.name}</span>)}
            </div>
        </div>
    );
}
