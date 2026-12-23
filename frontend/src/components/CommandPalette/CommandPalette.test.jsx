// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Site } from "../../site";
import CommandPalette from "./CommandPalette";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root;
let props;

beforeEach(() => {
    props = { onClose: vi.fn(), onNavigate: vi.fn(), onAction: vi.fn() };
    HTMLElement.prototype.scrollIntoView = vi.fn();
    root = createRoot(document.body.appendChild(document.createElement("div")));
    act(() => root.render(<CommandPalette isOpen {...props} />));
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

const input = () => document.querySelector(".palette input");
const labels = () => [...document.querySelectorAll("[role=option] b")].map((b) => b.textContent);
function type(value) {
    act(() => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input(), value);
        input().dispatchEvent(new Event("input", { bubbles: true }));
    });
}
const press = (key) => act(() => { input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });

describe("CommandPalette", () => {
    it("lists every tool and action", () => {
        expect(labels().length).toBeGreaterThanOrEqual(24);
        expect(labels()).toEqual(expect.arrayContaining(["Command Center", "Secret Scanner", "Sentinel Score", "Settings", "Switch theme", "Open Copilot"]));
    });
    it("finds a tool by another word for it", () => {
        type("spf");
        expect(labels()[0]).toBe("Email Analyzer");
        press("Enter");
        expect(props.onNavigate).toHaveBeenCalledWith("/email");
    });
    it("offers to check anything else that is pasted", () => {
        type("CVE-2026-1234");
        expect(labels()).toEqual(["Check this as a CVE number"]);
        press("Enter");
        expect(props.onNavigate).toHaveBeenCalledWith("/cve");
    });
    it("on the second website names its own home and has no themes", () => {
        act(() => root.render(<Site value={2}><CommandPalette isOpen {...props} /></Site>));
        expect(labels()).toEqual(expect.arrayContaining(["Dashboard 2", "Dashboard 1", "Email Analyzer"]));
        expect(labels()).not.toContain("Command Center");
        expect(labels()).not.toContain("Switch theme");
    });
    it("closes on Escape", () => {
        press("Escape");
        expect(props.onClose).toHaveBeenCalled();
    });
});
