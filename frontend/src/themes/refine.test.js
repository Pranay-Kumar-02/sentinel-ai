import { describe, expect, it } from "vitest";
import { DUSK, THEMES } from "./index";
import { contrast } from "./refine";

describe.each([...THEMES, DUSK].map((t) => [t.name, t]))("%s", (_name, t) => {
    const surfaces = [t.bg, t.bgCard, t.bgSurface];
    const lowest = (colour) => Math.min(...surfaces.map((s) => contrast(colour, s)));

    it("keeps text readable on every surface", () => {
        expect(lowest(t.text)).toBeGreaterThanOrEqual(7);
        expect(lowest(t.textSub)).toBeGreaterThanOrEqual(4.5);
        expect(lowest(t.textMuted)).toBeGreaterThanOrEqual(4.5);
        expect(lowest(t.accent)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
        expect(lowest(t.control)).toBeGreaterThanOrEqual(3);
    });

    it("keeps evidence readable on the lit surface", () => {
        expect(contrast(t.onLit, t.lit)).toBeGreaterThanOrEqual(7);
        expect(contrast(t.onLitSub, t.lit)).toBeGreaterThanOrEqual(4.5);
        for (const mark of [t.litHigh, t.litMedium, t.litOk]) expect(contrast(mark, t.lit)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t.onStrong, t.strong)).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps every result colour readable", () => {
        for (const v of Object.values(t.verdicts)) expect(lowest(v.color)).toBeGreaterThanOrEqual(4.5);
    });
});
