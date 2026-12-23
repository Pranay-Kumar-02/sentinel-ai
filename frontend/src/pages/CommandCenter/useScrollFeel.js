// Panels lean a little with the speed of the scroll and settle when it stops.
// The scroll itself is the browser's own. The lean is written on the panels alone:
// on the page itself it would restyle every element in every frame.

import { useEffect } from "react";

export function useScrollFeel(ref, on) {
    useEffect(() => {
        const el = ref.current;
        if (!on || !el) return undefined;
        let frame = 0, last = 0, lean = 0, panels = [];
        const step = () => {
            const y = window.scrollY, speed = y - last;
            last = y;
            lean += (Math.max(-3, Math.min(3, speed * 0.045)) - lean) * 0.13;
            const done = speed === 0 && Math.abs(lean) < 0.01;
            if (done) lean = 0;
            for (const p of panels) p.style.setProperty("--lean", lean.toFixed(3));
            frame = done ? 0 : requestAnimationFrame(step);
        };
        const start = () => {
            if (frame) return;
            last = window.scrollY;
            panels = el.querySelectorAll(".d2-lean");
            frame = requestAnimationFrame(step);
        };
        window.addEventListener("scroll", start, { passive: true });
        return () => {
            window.removeEventListener("scroll", start);
            cancelAnimationFrame(frame);
            for (const p of el.querySelectorAll(".d2-lean")) p.style.removeProperty("--lean");
        };
    }, [ref, on]);
}
