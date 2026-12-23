import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// WCAG 2 contrast ratio of two hex colours.
const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

const css = readFileSync("src/colors.css", "utf8");
const c = (name) => new RegExp(`--${name}: (#[0-9a-f]{6});`).exec(css)[1];
const lowest = (name) => Math.min(...["bg", "bg-card", "bg-surface"].map((s) => contrast(c(name), c(s))));

it("keeps text, controls and results readable on every surface", () => {
    expect(lowest("text")).toBeGreaterThanOrEqual(7);
    for (const name of ["text-sub", "text-muted", "accent", "red", "orange", "amber", "green", "blue"]) expect(lowest(name), name).toBeGreaterThanOrEqual(4.5);
    expect(lowest("control")).toBeGreaterThanOrEqual(3);
    expect(contrast(c("on-accent"), c("accent"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c("ns-on-strong"), c("ns-strong"))).toBeGreaterThanOrEqual(4.5);
});

it("keeps evidence readable on its sheet", () => {
    expect(contrast(c("on-lit"), c("lit"))).toBeGreaterThanOrEqual(7);
    for (const name of ["on-lit-sub", "lit-high", "lit-medium", "lit-ok"]) expect(contrast(c(name), c("lit")), name).toBeGreaterThanOrEqual(4.5);
});
