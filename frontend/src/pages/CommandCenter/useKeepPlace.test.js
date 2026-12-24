// @vitest-environment happy-dom
import { afterEach, expect, test } from "vitest";
import { heightOf, placeIn } from "./useKeepPlace";

const scrolled = (y) => { for (const [k, value] of [["innerHeight", 800], ["scrollY", y]]) Object.defineProperty(window, k, { value, configurable: true }); };

/** A page of parts with these heights, scrolled to y, in a window 800 high. */
function pageOf(parts, y) {
    scrolled(y);
    const page = document.createElement("div"); document.body.append(page);
    let top = 0;
    for (const [name, tall] of parts) {
        const el = document.createElement("section"), at = top; el.dataset.scene = name;
        el.getBoundingClientRect = () => ({ top: at - window.scrollY }); Object.defineProperty(el, "offsetHeight", { value: tall, configurable: true });
        page.append(el); top += tall;
    }
    return page;
}
afterEach(() => { document.body.replaceChildren(); scrolled(0); });

test("the part on the screen is found, and how far through it the reader is", () => {
    const page = pageOf([["hero", 800], ["analyse", 1300], ["recon", 1300]], 1050), { el, k } = placeIn(page);
    expect(el.dataset.scene).toBe("analyse");
    expect(k).toBeCloseTo(0.5);
    // The same part, shorter: no way left to go in it, so its top.
    Object.defineProperty(el, "offsetHeight", { value: 800 });
    expect(heightOf(page, { el, k })).toBe(800);
});

test("a part that is gone hands over to the globe", () => {
    const page = pageOf([["hero", 800], ["through", 1000], ["world", 1300]], 900), place = placeIn(page);
    expect(place.el.dataset.scene).toBe("through");
    place.el.remove();
    expect(heightOf(page, place)).toBe(1800);
});
