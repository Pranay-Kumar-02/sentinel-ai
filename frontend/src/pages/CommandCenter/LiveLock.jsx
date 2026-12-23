// The live scene of the opening panel. It stops when it is out of sight, shows one
// still picture when motion is off, and a stored picture when WebGL 2 is missing.

import { useEffect, useRef, useState } from "react";
import drape from "../../assets/drape.bin?url";
import still from "../../assets/lock.webp";
import { createScene, pen } from "./lockScene";

export default function LiveLock({ moving }) {
    const box = useRef(null);
    const [state, setState] = useState("building");

    useEffect(() => {
        const el = box.current;
        const canvas = document.createElement("canvas");
        if (!pen(canvas)) {
            const later = setTimeout(() => setState("failed"));
            return () => clearTimeout(later);
        }
        el.append(canvas);
        const stop = new AbortController();
        const undo = [() => stop.abort(), () => canvas.remove()];
        const on = (target, type, fn) => target.addEventListener(type, fn, { passive: true, signal: stop.signal });

        const start = (data) => {
            if (stop.signal.aborted) return;
            const scene = createScene(canvas, data, { still: !moving, onReady: () => setState("ready"), onFail: () => setState("failed") });
            const size = new ResizeObserver(() => scene.size(el.clientWidth, el.clientHeight));
            size.observe(el);
            undo.unshift(() => size.disconnect(), () => scene.destroy());
            if (!moving) return;
            const seen = new IntersectionObserver(([e]) => scene.play(e.isIntersecting));
            seen.observe(el);
            let quiet;
            undo.unshift(() => seen.disconnect(), () => clearTimeout(quiet));
            on(window, "pointermove", (e) => scene.aim(e.clientX, e.clientY));
            on(document.documentElement, "pointerleave", () => scene.aim(null));
            on(window, "scroll", () => scene.scroll(Math.min(1, window.scrollY / window.innerHeight)));
            // The lock works while something is typed or pasted.
            on(el.parentElement, "input", () => { scene.busy(true); clearTimeout(quiet); quiet = setTimeout(() => scene.busy(false), 1400); });
            on(canvas, "click", () => scene.cover());
        };
        fetch(drape, { signal: stop.signal })
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
            .then(start)
            .catch(() => { if (!stop.signal.aborted) setState("failed"); });
        return () => undo.forEach((f) => f());
    }, [moving]);

    return (
        <div ref={box} className="d2-scene" data-state={state} aria-hidden="true">
            {state === "failed" && <img src={still} alt="" draggable="false" />}
        </div>
    );
}
