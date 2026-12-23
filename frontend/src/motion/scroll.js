// Scrolling by code, with or without the smooth scroll. Small on purpose: the shell
// uses it before the animation libraries have arrived.

/** What is running: the smooth scroll and the shared movements, or null while motion is off or still loading. */
export const motion = { lenis: null, moves: null };

/** target: a height in pixels or an element. */
export function scrollPage(target, { instant = false, offset = 0 } = {}) {
    if (motion.lenis) { motion.lenis.scrollTo(target, { offset, immediate: instant, force: true, duration: instant ? undefined : 1.5, easing: (t) => 1 - (1 - t) ** 4 }); return; }
    const top = typeof target === "number" ? target : target.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + offset, behavior: instant ? "instant" : "smooth" });
}
