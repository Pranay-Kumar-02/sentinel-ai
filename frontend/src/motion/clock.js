// The one clock of the site. GSAP's ticker moves the smooth scroll, then everything that
// follows the scroll, then whatever a page draws. Nothing else asks for animation frames.

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { motion } from "./scroll";

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText);
gsap.ticker.lagSmoothing(0);
gsap.defaults({ ease: "power3.out", duration: 0.7 });
// A phone's address bar changes the height all the time; that is no reason to measure again.
ScrollTrigger.config({ ignoreMobileResize: true });

/** Starts the smooth scroll. Returns the way to stop it. */
export function startScroll() {
    const lenis = new Lenis({ autoRaf: false, lerp: 0.105, allowNestedScroll: true, stopInertiaOnNavigate: true });
    const step = (time) => lenis.raf(time * 1000);
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(step, false, true); // before everything that follows the scroll
    motion.lenis = lenis;
    import("./moves").then((moves) => { if (motion.lenis === lenis) motion.moves = moves; }, () => {});
    return () => { gsap.ticker.remove(step); motion.lenis = motion.moves = null; lenis.destroy(); };
}

export { gsap, ScrollTrigger, SplitText, useGSAP };
