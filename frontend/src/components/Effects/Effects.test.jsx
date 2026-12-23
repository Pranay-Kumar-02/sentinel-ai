// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MotionGlobalConfig } from "framer-motion";
import { expect, it } from "vitest";
import { ThemeProvider } from "../../context/ThemeContext";
import Effects from "./index";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

it("stands still, without pointer effects, when motion is reduced", () => {
    const box = document.createElement("div");
    const root = createRoot(box);
    act(() => root.render(<ThemeProvider><Effects pointer reduced mode="idle" verdictLevel={null} path="/" /></ThemeProvider>));
    expect(MotionGlobalConfig.skipAnimations).toBe(true);
    expect(box.querySelector("canvas")).toBeNull();
    act(() => root.unmount());
});
