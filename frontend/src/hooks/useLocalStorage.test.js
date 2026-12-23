// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MotionGlobalConfig } from "framer-motion";
import { useReducedMotionPref } from "./useLocalStorage";
import { applyReducedMotion, isMotionReduced, useMotionReduced } from "./useMotionReduced";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root;
let host;
const shown = () => host.textContent;
const toggle = () => act(async () => host.querySelector("button").click());

function Setter() {
    const [value, onToggle] = useReducedMotionPref();
    return createElement("button", { onClick: () => onToggle() }, `setting ${value}`);
}

function Reader() {
    return createElement("p", null, `, reader ${useMotionReduced()}`);
}

beforeEach(async () => {
    localStorage.clear();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(createElement("div", null, createElement(Setter), createElement(Reader))));
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    applyReducedMotion(false);
});

describe("stored settings", () => {
    it("reach every component in the tab, in both directions", async () => {
        expect(shown()).toBe("setting false, reader false");
        await toggle();
        expect(shown()).toBe("setting true, reader true");
        expect(isMotionReduced()).toBe(true);
        await toggle();
        expect(shown()).toBe("setting false, reader false");
        expect(isMotionReduced()).toBe(false);
    });

    it("switch motion and CSS animation off together", () => {
        applyReducedMotion(true);
        expect(MotionGlobalConfig.skipAnimations).toBe(true);
        expect(document.documentElement.classList.contains("reduce-motion")).toBe(true);
    });
});
