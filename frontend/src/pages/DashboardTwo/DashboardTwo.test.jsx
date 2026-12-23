// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ThemeProvider } from "../../context/ThemeContext";
import { HOMES, NAV_FOOTER } from "../../components/Sidebar/navigation";
import { LIVE_TOOLS } from "../Workspace/tools";
import DashboardTwo from "./index";

const flaw = (id, name) => ({ id, score: 9.8, published: new Date().toISOString(), description: `About ${id}`, priority: { tier: "act", reasons: [{ text: "Easy to attack" }], ...(name && { kev: { name, due_date: "2026-01-02" } }) } });
vi.mock("../../hooks/useRecentCves", () => ({ useRecentCves: () => globalThis.recent }));
vi.mock("../../hooks/useThreatFeed", () => ({ useThreatFeed: () => ({ feed: [], error: "URLhaus is not set up." }) }));

let host, root;
const go = vi.fn();
beforeEach(async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.recent = { status: "done", cves: [flaw("CVE-2026-1", "Router takeover"), flaw("CVE-2026-2")], feeds: null };
    localStorage.clear();
    go.mockClear();
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () => root.render(<ThemeProvider><DashboardTwo onNavigate={go} /></ThemeProvider>));
    await act(async () => new Promise((r) => setTimeout(r, 10)));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

test("both home pages can be reached from the menu", () => {
    expect(HOMES).toContain("/dashboard-2");
    expect(NAV_FOOTER.map((p) => p.path)).toContain("/dashboard-2");
});

test("every tool is linked with its words, its sources and its own picture", () => {
    const cards = [...host.querySelectorAll(".d2-stack .d2-card")];
    expect(cards.map((c) => c.getAttribute("href"))).toEqual(LIVE_TOOLS.map((t) => t.path));
    LIVE_TOOLS.forEach((t, i) => {
        expect(cards[i].textContent).toContain(t.desc);
        expect(cards[i].textContent).toContain(t.source);
        expect(cards[i].querySelector("img").getAttribute("src")).toMatch(/dusk\/\w+\.webp/);
    });
});

test("shows the live answers, and says so when a source has none", () => {
    expect(host.querySelector(".watch-hot").textContent).toContain("Router takeover");
    expect(host.querySelector(".watch-next").textContent).toContain("CVE-2026-2");
    expect(host.textContent).toContain("URLhaus is not set up. No marks are shown on the globe.");
});

test("each source says what it last answered and leads to the tool that asks it", () => {
    const row = (name) => [...host.querySelectorAll(".d2-sources li")].find((l) => l.querySelector("b").textContent === name);
    expect(host.querySelectorAll(".d2-sources li")).toHaveLength(10);
    expect([row("NVD").dataset.on, row("NVD").textContent]).toEqual(["true", expect.stringContaining("answered")]);
    expect([row("URLhaus").dataset.on, row("URLhaus").textContent]).toEqual(["false", expect.stringContaining("no answer")]);
    expect(row("crt.sh").querySelector("a").getAttribute("href")).toBe("/ctwatch");
    const tools = LIVE_TOOLS.map((t) => t.path);
    host.querySelectorAll(".d2-sources a").forEach((a) => expect(tools).toContain(a.getAttribute("href")));
});

test("without WebGL 2 the stored picture stands in for the scene", () => {
    expect(host.querySelector(".d2-scene").dataset.state).toBe("failed");
    expect(host.querySelector(".d2-scene img")).not.toBeNull();
});

test("the motion switch turns motion off for the whole site and back on", async () => {
    const button = host.querySelector("[role=switch]");
    expect(button.getAttribute("aria-checked")).toBe("true");
    await act(async () => button.click());
    expect(button.getAttribute("aria-checked")).toBe("false");
    expect(host.querySelector(".d2").dataset.moving).toBe("false");
    expect(localStorage.getItem("sentinel_reduced_motion")).toBe("true");
    await act(async () => button.click());
    expect(host.querySelector(".d2").dataset.moving).toBe("true");
});

test("an open card follows the pointer and the keyboard", async () => {
    const items = [...host.querySelectorAll(".d2-stack .d2-folder:first-child .d2-cards li")];
    expect(items.map((i) => i.dataset.open).indexOf("true")).toBe(0);
    await act(async () => items[2].querySelector("a").focus());
    expect(items.map((i) => i.dataset.open)).toEqual(["false", "false", "true", "false", "false", "false"]);
});

test("the readouts link to their tools, and an unanswered source shows a dash, not zero", async () => {
    const read = () => [...host.querySelectorAll(".d2-now li")].map((l) => l.querySelector("b").textContent);
    expect(read()).toEqual(["1", "2", "–"]);
    expect([...host.querySelectorAll(".d2-now a")].map((a) => a.getAttribute("href"))).toEqual(["/cve", "/cve", "/intelligence"]);
    globalThis.recent = { status: "ready", cves: [flaw("CVE-2026-2")], feeds: null };
    await act(async () => root.render(<ThemeProvider><DashboardTwo onNavigate={go} key="again" /></ThemeProvider>));
    expect(read()[0]).toBe("–");
    expect(host.querySelector(".d2-now").textContent).toContain("CISA’s list did not answer");
});

test("the copy that warms up the graphics chip cannot be reached and goes away", async () => {
    const copy = host.querySelector(".d2-ahead");
    expect([copy.inert, copy.getAttribute("aria-hidden")]).toEqual([true, "true"]);
    await act(async () => { await new Promise((r) => setTimeout(r, 700)); });
    expect(host.querySelector(".d2-ahead")).toBeNull();
});
