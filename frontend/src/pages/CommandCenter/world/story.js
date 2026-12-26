// What the scroll does. Every part of the page has one picture (a set of values for the
// stage). While a part is on the screen its picture drifts a little; between two parts
// the camera travels from one picture to the next. One timeline, as long as the page.

import { gsap, ScrollTrigger } from "../../../motion/clock";
import { HEIGHT } from "./turn";
import { SIDE } from "./parcel";
import { FROM, HIT, RADIUS } from "./shield";
import { ORBIT, START, WEAK } from "./stage";

const RAD = Math.PI / 180, SENT = HIT.clone().multiplyScalar(RADIUS + 0.012).addScaledVector(FROM, SIDE * 0.8), HOLE = WEAK.clone().multiplyScalar(RADIUS);
const above = (p) => { const u = p.clone().normalize(); return { ux: u.x, uy: u.y, uz: u.z }; };
const near = (p) => ({ x: p.x, y: p.y, z: p.z });
// What is on in no part but one is off in all others.
const BARE = { ...START, key: 0.25, hold: 0, parcel: 0, x: 0, y: 0, z: 0 };

/** How much further away everything is on narrow and squarish screens, so the words keep their room. */
export const zoomFor = (w, h) => (w <= 1000 ? Math.max(1.32, (0.82 * h) / w) : Math.max(1, (1.5 * h) / w));

/**
 * narrow: one column, the object above the text. `then` is where the picture drifts to.
 * sun: how far round the Earth the sun stands right now, in degrees from the front.
 * zoom: how much further away everything is on this screen.
 */
export const pictures = (narrow, sun = 130, zoom = 1) => {
    // How high the camera must be to have the sun just above the edge of the Earth, `more` degrees further.
    const rise = (far, more) => Math.asin(1.004 / (far * zoom)) + (more - HEIGHT) * RAD;
    const at = (sx, up = 0.42) => (narrow ? { sx: 0, sy: up } : { sx, sy: 0 });
    return {
        // An attack is stopped.
        hero: { set: { ...START, key: 0.25, sway: 1, ...(narrow ? { sx: 0.16, sy: window.innerWidth > 600 ? 0.26 : 0.42, far: 4.9 } : { sx: 0.47, sy: -0.13, far: 4.85 }) } },
        // The shield opens where it was struck.
        opening: { set: { ...START, key: 0.25, open: 0.05, hold: 0.8, yaw: -0.12, pitch: 0.06, far: 4.7, sx: 0, sy: narrow ? 0.30 : 0.16 }, then: { open: 1, hold: 0.55, yaw: -0.42, pitch: 0.12, far: 4.55 } },
        // Close to what was caught: light goes through it, and shows what is inside.
        analyse: { set: { ...START, ...near(SENT), open: 0.03, hold: 0.5, yaw: 0.50, pitch: 0.30, ...above(HIT), far: 0.52, scan: 0, room: 0.2, day: 0.20, ...at(0.46) }, then: { yaw: 0.28, far: 0.46, scan: 0.68 } },
        // The satellite looks down on the lit cities.
        recon: { set: { ...BARE, ...near(ORBIT), shell: 0, key: 1, yaw: 0.98, pitch: 0.34, ux: -1.0, far: 1.04, sat: 1, look: 1, sweep: 0, ...at(zoom > 1.1 ? -0.62 : -0.50) }, then: { yaw: 0.80, sweep: 1 } },
        // Cells are missing, and are put back one by one.
        exposure: { set: { ...BARE, ...near(HOLE), yaw: 0.34, pitch: 0.16, far: 1.75, bad: 1, fixed: 0, hold: 0, ...at(0.42) }, then: { yaw: 0.16, fixed: 1 } },
        // The days, engraved round the Earth.
        records: { set: { ...BARE, y: -0.14, z: 0.25, shell: 0.35, yaw: -0.28, pitch: 0.40, far: 5.5, key: 0.8, ring: 1, days: 9, ...at(-0.50) }, then: { yaw: -0.05, z: 0.6, far: 5.0, days: 0 } },
        through: { set: { ...BARE, yaw: 0, pitch: 0.10, far: 4.6, sx: 0, sy: 0, hold: 0.3 }, then: { burst: 1, far: 3.4 } },
        world: { set: { ...BARE, shell: 0, burst: 1, day: 0.62, yaw: 0, pitch: 0, far: narrow ? 5.2 : 4.5, sx: narrow ? 0 : -0.26, sy: narrow ? 0.36 : -0.02, turn: 1, marks: 1 }, then: { far: narrow ? 4.9 : 4.25 } },
        // The shield closes, and the sun comes up behind it.
        end: { set: { ...BARE, open: 0.8, yaw: (sun + 180) * RAD, pitch: rise(4.4, -3), far: 4.4, sx: 0, sy: narrow ? -0.62 : -0.86, sun: 1 }, then: { open: 0, pitch: rise(3.7, 0.3), far: 3.7 } },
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
        const { sun } = world.home, zoom = zoomFor(window.innerWidth, window.innerHeight), shots = pictures(narrow, Math.atan2(sun.x, sun.z) / RAD, zoom), rig = world.rig;
        world.put({ x: 1, y: 0, zoom });
        Object.assign(rig, START, shots.hero.set);
        line = gsap.timeline({ paused: true, defaults: { ease: "sine.inOut" } });
        let from = 0;
        for (const { name, top, end } of now) {
            const shot = shots[name];
            if (!shot) { from = end; continue; }
            if (name === "end") { const cut = Math.max(from, top - window.innerHeight * 1.02); line.set(rig, shot.set, cut); from = Math.max(cut, top - window.innerHeight * 0.75); line.to(rig, { ...shot.then, duration: Math.max(1, end - from), ease: "power2.inOut" }, from); continue; }
            if (name !== "hero") {
                const go = Math.max(1, top - from);
                line.to(rig, { ...shot.set, duration: go, ease: name === "world" ? "power2.out" : "sine.inOut" }, from);
            }
            const hold = Math.max(1, end - top);
            if (name === "through") {
                line.to(rig, { ...shot.then, duration: hold, ease: "power1.inOut" }, top)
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
