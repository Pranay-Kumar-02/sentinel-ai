// The movements that every page shares: the seam that opens onto a new page, and the
// head of a tool page coming in. Both start at once and never hold back a result.

import { gsap, SplitText } from "./clock";

/** Two dark halves with a lit seam between them, already apart as the new page appears. */
export function openSeam(el) {
    const [left, right, light] = el.children;
    gsap.killTweensOf([el, left, right, light]);
    gsap.timeline({ onComplete: () => gsap.set(el, { autoAlpha: 0 }) })
        .set(el, { autoAlpha: 1 })
        .fromTo(light, { opacity: 1, scaleY: 1 }, { opacity: 0, scaleY: 0.2, duration: 0.45, ease: "power2.in" }, 0)
        .fromTo(left, { xPercent: 0 }, { xPercent: -101, duration: 0.7, ease: "expo.inOut" }, 0)
        .fromTo(right, { xPercent: 0 }, { xPercent: 101, duration: 0.7, ease: "expo.inOut" }, 0);
}

/** One figure of a clock slides in from below as it changes. */
export function figureIn(el) {
    gsap.fromTo(el, { yPercent: 32, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.32, overwrite: true, clearProps: "transform,opacity" });
}

/** The time that has passed runs along each lane, and the deadlines come up behind it. */
export function railIn(el) {
    const ctx = gsap.context(() => {
        gsap.from(".inc-run", { scaleX: 0, duration: 1.1, ease: "power3.inOut", stagger: 0.05, delay: 0.25, clearProps: "transform" });
        gsap.from(".inc-lane > div > b", { scale: 0, duration: 0.6, ease: "back.out(2)", stagger: 0.06, delay: 0.55, clearProps: "transform" });
        gsap.from(".inc-now em", { scaleY: 0, transformOrigin: "50% 0", duration: 0.7, delay: 0.9, clearProps: "transform" });
    }, el);
    return () => ctx.revert();
}

/** The words of a head come up from behind their lines, the object rises and then turns with the pointer. */
export function headIn(head, late = 0) {
    const undo = [], h1 = head.querySelector("h1"), object = head.querySelector(".s2-object"), lamp = head.querySelector(".s2-lamp"), slot = head.querySelector('.s2-slots [data-on="true"]');
    const ctx = gsap.context(() => {
        const split = SplitText.create(h1, { type: "lines,words", mask: "lines", linesClass: "ln", aria: "none" });
        gsap.from(split.words, { yPercent: 115, duration: 0.85, ease: "power4.out", stagger: { amount: 0.18 }, delay: late, onComplete: () => split.revert() });
        const rest = [...h1.parentElement.children].slice(1);
        if (rest.length) gsap.from(rest, { y: 18, opacity: 0, duration: 0.6, stagger: 0.05, delay: late + 0.1, clearProps: "transform,opacity" });
        if (object) gsap.from(object, { y: 54, scale: 0.9, rotate: -4, opacity: 0, duration: 1.1, delay: late, clearProps: "transform,opacity" });
        if (lamp) gsap.from(lamp, { scale: 0.7, opacity: 0, duration: 0.7, ease: "back.out(1.6)", clearProps: "transform,opacity" });
        if (slot) gsap.from(slot, { scaleX: 0, duration: 0.7, ease: "expo.out", clearProps: "transform" });
    }, head);
    const img = object?.querySelector("img");
    if (img && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        gsap.set(img, { transformPerspective: 1000 });
        const x = gsap.quickTo(img, "rotationY", { duration: 0.9 }), y = gsap.quickTo(img, "rotationX", { duration: 0.9 });
        const move = (e) => { const b = object.getBoundingClientRect(); x(gsap.utils.clamp(-1, 1, (e.clientX - b.left - b.width / 2) / window.innerWidth * 1.6) * 16); y(gsap.utils.clamp(-1, 1, (e.clientY - b.top - b.height / 2) / window.innerHeight * 1.6) * -11); };
        window.addEventListener("pointermove", move, { passive: true });
        undo.push(() => { window.removeEventListener("pointermove", move); gsap.killTweensOf(img); gsap.set(img, { clearProps: "transform" }); });
    }
    return () => { undo.forEach((f) => f()); ctx.revert(); };
}
