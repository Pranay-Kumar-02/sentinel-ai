// What the scroll does. Every part of the page has one picture (a set of values for the
// stage). While a part is on the screen its picture drifts a little; between two parts
// the camera travels from one picture to the next. One timeline, as long as the page.

import { gsap, ScrollTrigger } from "../../../motion/clock";
import { AXIS } from "./layers";
import { START } from "./stage";

const LOW = -0.72, Y = AXIS + LOW;
const BARE = { cloth: 0, lift: LOW, wet: 1, apart: 1, open: 0 };

/** narrow: one column, the object above the text. `then` is where the picture drifts to. */
export const pictures = (narrow) => {
    const at = (sx, up = 0.42) => (narrow ? { sx: 0, sy: up } : { sx, sy: 0 });
    return {
        hero: { set: { ...START, ...(narrow ? { sx: 0, sy: window.innerWidth > 600 ? 0.26 : 0.50, far: 6.6 } : { sx: 0.44, sy: 0.02, far: 7.1, y: 0 }) } },
        opening: { set: { ...BARE, apart: 0.02, yaw: 0.30, pitch: 0.10, far: 6.4, y: Y + 0.12, z: 0, sx: 0, sy: narrow ? 0.30 : 0.10, glow: 1 }, then: { apart: 1, yaw: narrow ? 1.12 : 0.98, pitch: 0.17, far: narrow ? 9.2 : 7.4, z: 0.34, y: Y } },
        analyse: { set: { ...BARE, yaw: 0.50, pitch: 0.10, far: 3.5, z: 1.72, y: Y, split: 3, push: 0, spin: 0.2, ...at(0.42) }, then: { yaw: 0.66, spin: 1.1 } },
        recon: { set: { ...BARE, yaw: -0.62, pitch: 0.12, far: 2.9, z: 0.86, y: Y, split: 1.26, push: 2.8, spin: 1.3, ...at(-0.40) }, then: { yaw: -0.46, spin: 2.6 } },
        exposure: { set: { ...BARE, open: 0, yaw: 0.52, pitch: 0.07, far: 3.35, z: 0.02, y: Y + 0.17, split: 0.13, push: 4.4, spin: 2.6, iris: 0, ...at(0.42) }, then: { yaw: 0.32, open: 1, iris: 0.75 } },
        records: { set: { ...BARE, yaw: -0.66, pitch: 0.12, far: 2.7, z: -0.70, y: Y, split: -0.40, push: 4.4, run: 0, iris: 1, ...at(-0.42) }, then: { yaw: -0.40, run: 1 } },
        through: { set: { ...BARE, open: 0, yaw: 0, pitch: 0, far: 5.2, z: 0.2, y: Y, split: 3, push: 0, run: 1, iris: 1, aside: 1, floor: 0, sx: 0, sy: 0, earth: 0.12, glow: 0.8 }, then: { z: -7.2, far: 5.2, earth: 0.6, glow: 0.3 } },
        world: { set: { yaw: 0, pitch: 0, far: narrow ? 13.8 : 12.2, z: -17, y: Y, sx: narrow ? 0 : -0.24, sy: narrow ? 0.36 : -0.04, earth: 1, rush: 0, bend: 0, lock: 0, glow: 0.3, floor: 0, room: 0.8 }, then: { far: narrow ? 13.2 : 11.6 } },
        end: { set: { ...START, ...BARE, wet: 0.35, open: 1, apart: 0.55, yaw: -0.75, pitch: 0.14, far: 6.6, z: 0, y: Y + 0.10, sx: 0, sy: narrow ? 0.34 : 0.22 }, then: { apart: 0, open: 0, yaw: 0.0, spin: -1, far: narrow ? 5.6 : 5.9 } },
    };
};

/**
 * Ties the stage to the scroll. onScene(name, 0 to 1) tells which part is on; returns the way to stop.
 * Parts of the page carry data-scene. The part with data-scene="lists" covers the stage.
 */
export function tellStory(page, world, { onScene, onSeen }) {
    let line, last = "";
    const parts = () => [...page.querySelectorAll("[data-scene]")].map((el) => {
        const top = el.getBoundingClientRect().top + window.scrollY;
        return { name: el.dataset.scene, top, end: Math.max(top, top + el.offsetHeight - window.innerHeight) };
    });
    let list = [];
    function build() {
        const narrow = window.innerWidth <= 1000, now = parts(), sign = JSON.stringify([narrow, window.innerHeight, now]);
        if (sign === last) return;
        last = sign; list = now;
        line?.scrollTrigger?.kill(); line?.kill();
        world.put({ x: 1, y: 0, zoom: Math.max(narrow ? 1.32 : 1, 0.82 / (window.innerWidth / window.innerHeight)) });
        const shots = pictures(narrow), rig = world.rig;
        Object.assign(rig, START, shots.hero.set);
        line = gsap.timeline({ paused: true, defaults: { ease: "sine.inOut" } });
        let from = 0;
        for (const { name, top, end } of now) {
            const shot = shots[name];
            if (!shot) { from = end; continue; }
            if (name === "end") { const cut = Math.max(from, top - window.innerHeight * 1.02); line.set(rig, shot.set, cut); from = Math.max(cut, top - window.innerHeight * 0.75); line.to(rig, { ...shot.then, duration: Math.max(1, end - from), ease: "power2.inOut" }, from); continue; }
            if (name !== "hero") {
                const go = Math.max(1, top - from);
                if (name === "world") {
                    line.to(rig, { ...shot.set, lock: rig.lock, duration: go, ease: "power2.out" }, from).set(rig, { lock: 0 }, from + go * 0.2);
                } else if (name === "through") {
                    // The layers line up first; only then the camera moves.
                    line.to(rig, { ...shot.set, duration: go }, from);
                } else line.to(rig, { ...shot.set, duration: go }, from);
                if (name === "opening") line.to(rig, { cloth: 0, duration: go * 0.6, ease: "none" }, from + go * 0.25);
            }
            const hold = Math.max(1, end - top);
            if (name === "through") {
                line.to(rig, { ...shot.then, duration: hold, ease: "power1.in" }, top)
                    .to(rig, { rush: 1, duration: hold * 0.55, ease: "power2.in" }, top + hold * 0.35).to(rig, { rush: 0, duration: hold * 0.10 }, top + hold * 0.90)
                    .to(rig, { bend: 0.26, duration: hold * 0.30, ease: "power2.in" }, top + hold * 0.55).to(rig, { bend: 0, duration: hold * 0.15 }, top + hold * 0.85);
            } else if (shot.then) line.to(rig, { ...shot.then, duration: hold, ease: name === "opening" ? "power1.inOut" : "none" }, top);
            from = Math.max(end, top + 1);
        }
        const all = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        line.set({}, {}, all);
        line.time(window.scrollY);
        ScrollTrigger.create({ animation: line, start: 0, end: () => all, scrub: 0.35 });
        look();
    }
    let seen = null, on = null;
    function look() {
        const y = window.scrollY, h = window.innerHeight, lists = list.find((p) => p.name === "lists"), end = list.find((p) => p.name === "end");
        const show = !lists || y < lists.top + 40 || (end && y > end.top - h);
        if (show !== seen) { seen = show; onSeen(show); }
        let now = list[0];
        for (const p of list) if (y >= p.top - h * 0.5) now = p;
        if (now && now.name !== on) { on = now.name; onScene(on); }
    }
    build();
    const watch = ScrollTrigger.create({ start: 0, end: "max", onUpdate: look });
    ScrollTrigger.addEventListener("refresh", build);
    // Answers that arrive later make the lists longer.
    let later;
    const tall = new ResizeObserver(() => { clearTimeout(later); later = setTimeout(() => ScrollTrigger.refresh(), 180); });
    tall.observe(page);
    return () => { clearTimeout(later); tall.disconnect(); ScrollTrigger.removeEventListener("refresh", build); watch.kill(); line?.scrollTrigger?.kill(); line?.kill(); };
}
