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

it("opens a tool from the home page, and the older addresses still lead to the same pages", async () => {
    await open("/");
    const card = await until(() => document.querySelector(".d3-chapter a[href='/email']"));
    await act(async () => card.click());
    await until(() => text().includes("Find out who really"));
    expect(window.location.pathname).toBe("/email");
    for (const [old, now] of [["/2", "/"], ["/dashboard-2", "/"], ["/2/email", "/email"], ["/2/learn#typosquatting", "/learn#typosquatting"]]) {
        act(() => root.unmount());
        document.body.innerHTML = "";
        await open(old);
        expect(window.location.pathname + window.location.hash).toBe(now);
        expect(text(), old).not.toContain("There is no page here");
    }
}, 20000);

it("says so when an address does not exist, and leads back", async () => {
    await open("/nothing-here");
    expect(text()).toContain("There is no page here");
    await click("All tools");
    await until(() => text().includes("Threat Scanner"));
    expect(window.location.pathname).toBe("/workspace");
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

it("Repo Check: shows what would start, the attack and the order of recovery", async () => {
    answers["/repo/check"] = {
        verdict: "DO_NOT_OPEN", files_read: 3, more_runs: 0, errors: [], packages: null, limitations: "Settings files only.",
        findings: [{ id: "f", title: "A script is hidden", entity: "node .vscode/setup.mjs", severity: "high", confidence: "high", explanation: "Worms do this.", recommendation: "Do not open it.", evidence: { rule: "hidden-start", count: 1, locations: [{ file: ".claude/settings.json", line: 9, code: "node .vscode/setup.mjs" }] } }],
        moments: [{ id: "agent", label: "When an AI coding agent starts", consent: "It asks once." }],
        runs: [{ moment: "agent", tool: "Claude Code", name: "hook SessionStart", command: "node .vscode/setup.mjs", file: ".claude/settings.json", line: 9, note: "" }],
        response: [{ title: "Take it off the network", text: "Now." }, { title: "Remove what starts by itself", text: "Before any token." }], response_sources: [{ name: "SafeDep", url: "https://safedep.io/" }],
    };
    await open("/repo");
    await click("Show a made-up infected project");
    await until(() => text().includes("Do not open this one"));
    for (const words of ["A script is hidden", "One command would start without you typing it.", "Claude Code, hook SessionStart. .claude/settings.json line 9.", "Before any token.", "Settings files only."]) expect(text()).toContain(words);
    expect(text()).not.toContain("Open it without starting anything");
    const sent = JSON.parse(calls("/repo/check")[0][1].body);
    expect(Object.keys(sent)).toEqual(["files", "paths"]);
    await click("Check another repository");
    type("not a repository", "#main form input");
    await send();
    await until(() => text().includes("Enter a repository as owner/name"));
});

it("Repo Check: asks GitHub for a commit only when somebody wants the workflow file", async () => {
    await open("/repo");
    expect(calls("/commits/main")).toHaveLength(0);
    answers["/commits/main"] = { sha: "c".repeat(40) };
    await click("Show the workflow file");
    await until(() => text().includes(`sentinel-ai/repo-check@${"c".repeat(40)}`));
    expect(text()).toContain("Fixed to commit ccccccc");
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

it("sends an email address in the request, never in the web address", async () => {
    answers = { "/breach/check": { email: "name@example.com", breaches: [] } };
    await open("/breach");
    await type("name@example.com", "#main input");
    await send();
    await until(() => text().includes("Not listed in any known breach"));
    const [[url, options]] = calls("/breach");
    expect(String(url)).not.toContain("example.com");
    expect([options.method, JSON.parse(options.body)]).toEqual(["POST", { email: "name@example.com" }]);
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

it("explains the phone app for the phone in use, and switches", async () => {
    await open("/app");
    expect(text()).toContain("Choose Sentinel. The check starts by itself.");
    await click("iPhone or iPad");
    expect(text()).toMatch(/Paste/);
    expect(text()).not.toContain("The check starts by itself.");
});
