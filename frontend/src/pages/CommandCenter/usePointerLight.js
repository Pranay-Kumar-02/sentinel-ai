// Surfaces with the class d2-lit catch a light where the pointer is, and the object
// on a card turns a little towards it. Only the surface under the pointer is written to.

import { useEffect } from "react";

export function usePointerLight(ref, on) {
    useEffect(() => {
        const el = ref.current;
        if (!on || !el || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return undefined;
        let lit = null;
        const off = () => { if (lit) for (const k of ["--mx", "--my", "--tx", "--ty"]) lit.style.removeProperty(k); lit = null; };
        const move = (spot) => {
            const now = spot.target.closest?.(".d2-lit") ?? null;
            if (now !== lit) off();
            lit = now;
            if (!lit) return;
            const box = lit.getBoundingClientRect(), x = spot.clientX - box.left, y = spot.clientY - box.top;
            lit.style.setProperty("--mx", `${x.toFixed(0)}px`);
            lit.style.setProperty("--my", `${y.toFixed(0)}px`);
            lit.style.setProperty("--tx", ((x / box.width) * 2 - 1).toFixed(3));
            lit.style.setProperty("--ty", ((y / box.height) * 2 - 1).toFixed(3));
        };
        el.addEventListener("pointermove", move, { passive: true });
        el.addEventListener("pointerleave", off);
        return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", off); off(); };
    }, [ref, on]);
}
