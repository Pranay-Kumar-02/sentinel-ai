// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import EasyCheck from "./index";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const shared = vi.hoisted(() => ({ item: null, app: true }));
vi.mock("../../utils/shared", async (real) => ({ ...await real(), takeShared: async () => shared.item, inApp: () => shared.app }));

const SCAM = { master_verdict: "DANGEROUS", summary: { verdict: "DANGEROUS", confidence: 90 }, osint_results: [{ safe_browsing: { is_dangerous: true, threats: ["MALWARE"] } }] };
let root, host, sent, server;
const settle = () => act(async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); });
async function show() {
    host = document.body.appendChild(document.createElement("main"));
    root = createRoot(host);
    await act(async () => root.render(<EasyCheck onNavigate={() => {}} />));
    await settle();
}
beforeEach(() => {
    sent = [];
    server = () => Response.json(SCAM);
    shared.item = null; shared.app = true;
    window.scrollTo = () => {};
    vi.stubGlobal("fetch", async (url, o) => { sent.push([String(url).replace(/^https?:\/\/[^/]+/, ""), o]); return server(String(url)); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("checks a shared message by itself in the app, with Google's notice beside its warning", async () => {
    shared.item = { text: "Pay now", type: "message" };
    await show();
    expect(sent.map(([u]) => u)).toEqual(["/fullscan"]);
    expect(host.querySelector("h1").textContent).toMatch(/dangerous/i);
    expect([...host.querySelectorAll("a")].map((a) => a.textContent)).toContain("Advisory provided by Google");
});

it("only fills the box when a website sent it to a browser tab", async () => {
    shared.item = { text: "Pay now", type: "message" }; shared.app = false;
    await show();
    expect(sent).toEqual([]);
    expect(host.querySelector("textarea").value).toBe("Pay now");
});

it("answers for an Android app without sending it", async () => {
    shared.item = { file: new File(["x"], "RTO Challan.apk"), more: 0 };
    await show();
    expect(sent).toEqual([]);
    expect(host.textContent).toMatch(/Do not install this.*RTO Challan\.apk/s);
});

it("checks the first shared file and says that the others are not", async () => {
    shared.item = { file: new File(["x"], "a.png", { type: "image/png" }), more: 2 };
    await show();
    expect(sent.map(([u]) => u)).toEqual(["/forensics/upload"]);
    expect(host.textContent).toContain("Only the first of 3 files is checked");
});

it("starts again by itself once the server answers, and stops after three tries", async () => {
    vi.useFakeTimers();
    let up = false;
    server = (url) => { if (!up || url.includes("fullscan")) throw new TypeError("lost"); return Response.json({}); };
    shared.item = { text: "Pay now", type: "message" };
    await show();
    expect(host.textContent).toContain("No connection to Sentinel");
    up = true;
    for (let i = 0; i < 12; i++) await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(sent.filter(([u]) => u === "/fullscan")).toHaveLength(4);
});
