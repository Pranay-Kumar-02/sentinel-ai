// Words and rows that arrive as they are reached. Headings marked data-rise come up letter
// by letter from behind their own line; the children of data-rows follow one after another.
// Without motion nothing is touched: the text simply is there.

import { gsap, SplitText, useGSAP } from "./clock";

/** Pictures that move a little against the page while they cross the screen. The style reads --drift, -1 to 1. */
export function useDrift(scope, pictures, on) {
    useGSAP(() => {
        if (!on || !scope.current) return;
        for (const el of gsap.utils.toArray(pictures, scope.current)) {
            gsap.fromTo(el, { "--drift": -1 }, { "--drift": 1, ease: "none", scrollTrigger: { trigger: el.parentElement, start: "top bottom", end: "bottom top", scrub: 0.35 } });
        }
    }, { scope, dependencies: [on], revertOnUpdate: true });
}

export function useReveal(scope, on) {
    useGSAP(() => {
        if (!on || !scope.current) return;
        for (const el of gsap.utils.toArray("[data-rise]", scope.current)) {
            SplitText.create(el, {
                type: "lines,words,chars", mask: "lines", linesClass: "ln", autoSplit: true,
                onSplit: ({ chars }) => gsap.from(chars, { yPercent: 118, rotate: 5, duration: 1, ease: "power4.out", stagger: { amount: Math.min(0.5, chars.length * 0.022) }, scrollTrigger: { trigger: el, start: "top 88%", once: true } }),
            });
        }
        for (const el of gsap.utils.toArray("[data-rows]", scope.current)) {
            gsap.from(el.children, { y: 34, opacity: 0, duration: 0.8, stagger: 0.055, clearProps: "transform,opacity", scrollTrigger: { trigger: el, start: "top 88%", once: true } });
        }
    }, { scope, dependencies: [on], revertOnUpdate: true });
}
