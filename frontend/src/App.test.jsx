// @vitest-environment happy-dom
// The whole app, page by page, with recorded answer shapes in place of the server.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { ROUTES } from "./routes";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
let root;
let answers;
let errors;
const text = () => document.querySelector("#main").textContent;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const wait = (ms = 20) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const until = async (find) => { for (let i = 0; i < 100; i++) { const x = find(); if (x) return x; await wait(); } throw new Error(`Not found: ${find}\n${text().slice(0, 400)}`); };
const button = (name, box = document) => [...box.querySelectorAll("button, summary, a")].find((b) => b.textContent.trim() === name || b.getAttribute("aria-label") === name);
const click = async (name) => { const b = await until(() => button(name)); await act(async () => b.click()); };
const type = (value, sel = "#main textarea") => act(() => {
    const box = document.querySelector(sel);
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value").set.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
});
const send = (sel = "#main form") => act(async () => { document.querySelector(sel).dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
const open = async (path) => {
    window.history.replaceState({}, "", path);
    root = createRoot(document.body.appendChild(document.createElement("div")));
    await act(async () => root.render(<App />));
    await until(() => document.querySelector("#main h1"));
};
const calls = (path) => fetch.mock.calls.filter(([u]) => String(u).includes(path));

beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
    answers = {};
    errors = vi.spyOn(console, "error").mockImplementation(() => {});
    globalThis.fetch = vi.fn(async (url) => { const k = Object.keys(answers).find((p) => String(url).includes(p)); return k ? reply(answers[k]) : reply({ detail: "Not Found" }, 404); });
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; errors.mockRestore(); });

it("opens every page with one main heading and its own title, without errors", async () => {
    const titles = new Set();
    for (const path of Object.keys(ROUTES)) {
        await open(path);
        expect(document.querySelectorAll("#main h1"), path).toHaveLength(1);
        titles.add(document.title);
        act(() => root.unmount());
        document.body.innerHTML = "";
    }
    expect(titles.size).toBe(Object.keys(ROUTES).length);
    expect(errors.mock.calls).toEqual([]);
    await open("/");
}, 20000);

it("keeps the second website to itself: every link on every page stays in it", async () => {
    localStorage.setItem("sentinel_theme", "nebula");
    localStorage.setItem("sentinel_theme_chosen", "1");
    for (const path of Object.keys(ROUTES)) {
        await open(path === "/" ? "/2" : `/2${path}`);
        expect(document.documentElement.dataset.theme, path).toBe("dusk");
        await click("More");
        const out = [...document.querySelectorAll("a[href^='/']")].filter((a) => !/^\/2(\/|$)/.test(a.getAttribute("href")));
        expect(out.length, path).toBeGreaterThan(0);
        for (const a of out) expect(`${a.textContent} ${a.getAttribute("aria-label") ?? ""}`, path).toContain("Dashboard 1");
        act(() => root.unmount());
        document.body.innerHTML = "";
    }
    expect(localStorage.getItem("sentinel_theme")).toBe("nebula");
    expect(errors.mock.calls).toEqual([]);
    await open("/email");
    expect(document.documentElement.dataset.theme).toBe("nebula");
    expect(document.querySelectorAll("a[href^='/2']")).toHaveLength(0);
}, 30000);

it("a tool opened from the second home stays in the second website, and so does going back", async () => {
    await open("/dashboard-2");
    expect(window.location.pathname).toBe("/2"); // its old address still works
    const card = await until(() => document.querySelector(".d2-stack a[href='/2/email']"));
    await act(async () => card.click());
    await until(() => text().includes("Find out who really"));
    expect([window.location.pathname, document.documentElement.dataset.theme]).toEqual(["/2/email", "dusk"]);
    const press = (key, more) => act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key, ctrlKey: true, shiftKey: true, bubbles: true, ...more })));
    await press("T");
    expect(document.documentElement.dataset.theme).toBe("dusk");
    act(() => root.unmount());
    document.body.innerHTML = "";
    await open("/2/nothing-here");
    await click("All tools");
    await until(() => text().includes("Threat Scanner"));
    expect(window.location.pathname).toBe("/2/workspace");
});

it("says so when an address does not exist, and leads back", async () => {
    await open("/nothing-here");
    expect(text()).toContain("There is no page here");
    await click("All tools");
    await until(() => text().includes("Threat Scanner"));
    expect(window.location.pathname).toBe("/workspace");
});

it("changes the theme once for each press of the shortcut", async () => {
    await open("/about");
    const press = () => act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "T", ctrlKey: true, shiftKey: true, bubbles: true })));
    expect(document.documentElement.dataset.theme).toBe("ember");
    await press();
    expect(document.documentElement.dataset.theme).toBe("nebula");
    await press();
    expect(document.documentElement.dataset.theme).toBe("cyber");
});

it("Copilot: labels built-in answers, asks a server without chat only once, and links to the lesson", async () => {
    await open("/about");
    await click("Copilot");
    await click("How do I check if a URL is safe before clicking?");
    await until(() => document.querySelector(".cop-links"));
    const panel = () => document.querySelector(".cop").textContent;
    expect(panel()).toContain("Built-in guidance, not an AI answer.");
    expect(panel()).toContain("This server has no AI chat");
    type("what is the weather", ".cop textarea");
    await send(".cop form");
    await until(() => panel().includes("There is no built-in answer for that"));
    expect(calls("/chat")).toHaveLength(1);
    await click("Read the lesson");
    await until(() => text().includes("Fake Websites"));
    expect(window.location.pathname + window.location.hash).toBe("/learn#typosquatting");
});

it("Copilot: shows a real answer as written by AI", async () => {
    answers["/chat"] = { response: "Look at the domain first." };
    await open("/about");
    await click("Copilot");
    type("is this ok", ".cop textarea");
    await send(".cop form");
    await until(() => document.querySelector(".cop").textContent.includes("Look at the domain first."));
    expect(document.querySelector(".cop").textContent).toContain("Written by an AI model. It can be wrong.");
});

it("Command Check: shows a hidden layer and defanged addresses", async () => {
    answers["/cmd/check"] = {
        verdict: "SUSPICIOUS", summary: "It hides what it does.", advice: "Ask first.", steps: [], limitations: "Judged as text only.", truncated: false,
        findings: [{ id: "a", title: "Encoded command", entity: "abc", severity: "medium", explanation: "The text is encoded." }],
        decoded_layers: [{ kind: "base64", decoded: "Get-Date http://one.example/x" }], indicators: { urls: [], hosts: ["one[.]example"], ips: [] },
    };
    await open("/cmdcheck");
    type("run abc");
    await send();
    await until(() => text().includes("Hidden instructions, decoded"));
    for (const words of ["Encoded command", "Get-Date", "one[.]example", "If you already ran it", "Judged as text only."]) expect(text()).toContain(words);
    expect(text()).not.toContain("http://one.example");
});

it("Workflow Audit: names the file, the line and the fix", async () => {
    answers["/workflow/audit"] = {
        verdict: "HIGH_RISK", counts: { high: 1, medium: 0, low: 0 }, files: [{ file: "workflow.yml", triggers: ["issue_comment"], hits: 1, worst: "high", notes: [] }], errors: [], limitations: "Reads the files only.",
        findings: [{ id: "f", title: "Untrusted text is pasted into a script", entity: "comment.body", severity: "high", confidence: "high", explanation: "It becomes code.", recommendation: "Pass it through env.", evidence: { rule: "script-injection", count: 1, locations: [{ file: "workflow.yml", line: 2, job: "reply", code: "- run: echo comment.body" }] } }],
    };
    await open("/workflows");
    await click("Paste or upload");
    type("jobs:\n- run: echo comment.body");
    await send();
    await until(() => text().includes("Untrusted text is pasted into a script"));
    for (const words of ["Pass it through env.", "workflow.yml runs on issue_comment", "Problems: 1 serious.", "Reads the files only."]) expect(text()).toContain(words);
});

it("Secret Scanner: checks the text without sending it anywhere", async () => {
    await open("/secrets");
    await click("Load an example");
    const before = fetch.mock.calls.length;
    await send();
    await until(() => text().includes("Your text with the secrets removed"));
    expect(fetch.mock.calls.length).toBe(before);
    expect(text()).toContain("GitHub token removed");
});

it("Is this safe?: keeps the verdict, the reason and the advice in plain words", async () => {
    answers["/fullscan"] = { master_verdict: "SUSPICIOUS", llm_analysis: { summary: { analysis_mode: "rules_only", ai_status: "not_configured" }, ai_analysis: { ai_status: "not_configured" }, findings: [{ id: "1", title: "Pressure", severity: "medium", entity: "now", explanation: "It pushes you to act now." }], rule_assessment: { explanation: "One rule matched." } } };
    await open("/easy");
    type("act now");
    await send();
    await until(() => text().includes("Be careful with this"));
    for (const words of ["It pushes you to act now.", "What to do", "Technical details"]) expect(text()).toContain(words);
});

it("Scan History: finds, removes and deletes only after a second yes", async () => {
    const row = (id, input) => ({ id, input, scanType: "message", verdict: "SAFE", confidence: 80, riskScore: 5, timestamp: new Date().toISOString() });
    localStorage.setItem("sentinel_scan_history", JSON.stringify([row("a", "first one"), row("b", "second one")]));
    await open("/history");
    type("second", ".hist-search input");
    expect(text()).not.toContain("first one");
    type("", ".hist-search input");
    await click("Delete all");
    expect(JSON.parse(localStorage.getItem("sentinel_scan_history"))).toHaveLength(2);
});
