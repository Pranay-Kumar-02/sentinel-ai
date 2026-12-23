// @vitest-environment happy-dom

import { beforeEach, expect, it } from "vitest";
import { getSavedThemeId, setTheme } from "./index";

beforeEach(() => localStorage.clear());

it("starts in Ember", () => expect(getSavedThemeId()).toBe("ember"));

it("replaces the old default that nobody chose", () => {
    localStorage.setItem("sentinel_theme", "cyber");
    expect(getSavedThemeId()).toBe("ember");
});

it("keeps every theme someone did choose", () => {
    localStorage.setItem("sentinel_theme", "nebula");
    expect(getSavedThemeId()).toBe("nebula");
    setTheme("cyber");
    expect(getSavedThemeId()).toBe("cyber");
});

it("ignores a saved theme that does not exist", () => {
    localStorage.setItem("sentinel_theme", "gone");
    expect(getSavedThemeId()).toBe("ember");
});
