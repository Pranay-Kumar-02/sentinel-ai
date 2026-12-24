// The drawn scene can give way to the still pictures at any moment: a slow machine, a lost
// graphics context, the Motion switch. The page then has another length. This keeps the reader
// at the same part of it, and the words that wait for the scroll at their right places.

import { useEffect, useLayoutEffect, useRef } from "react";
import { ScrollTrigger } from "../../motion/clock";
import { scrollPage } from "../../motion/scroll";

const topOf = (el) => el.getBoundingClientRect().top + window.scrollY;
const room = (el) => Math.max(0, el.offsetHeight - window.innerHeight);

/** The part on the screen and how far through it the reader is, 0 to 1. */
export function placeIn(page) {
    let on = null;
    for (const el of page.querySelectorAll("[data-scene]")) if (topOf(el) <= window.scrollY + window.innerHeight * 0.5) on = el;
    return on && { el: on, k: room(on) ? Math.min(1, Math.max(0, (window.scrollY - topOf(on)) / room(on))) : 0 };
}

/** Where to scroll to for a place; the flight through the shield has no still picture, so the part after it. */
export const heightOf = (page, { el, k }) => (el.isConnected ? topOf(el) + k * room(el) : topOf(page.querySelector('[data-scene="world"]')));

export function useKeepPlace(page, live) {
    const place = useRef(null), was = useRef(live);

    useEffect(() => {
        const note = () => { place.current = placeIn(page.current); };
        note();
        window.addEventListener("scroll", note, { passive: true });
        return () => window.removeEventListener("scroll", note);
    }, [page]);

    useLayoutEffect(() => {
        if (was.current === live) return;
        was.current = live;
        if (place.current && window.scrollY > 0) scrollPage(Math.round(heightOf(page.current, place.current)), { instant: true });
        ScrollTrigger.refresh();
    }, [page, live]);

    // The scene watches the length of the page itself while it is there.
    useEffect(() => {
        if (live) return undefined;
        let later;
        const tall = new ResizeObserver(() => { clearTimeout(later); later = setTimeout(() => ScrollTrigger.refresh(), 180); });
        tall.observe(page.current);
        return () => { clearTimeout(later); tall.disconnect(); };
    }, [page, live]);
}
