// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handOff } from "../../utils/handoff";
import IncidentClock from "./index";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const KEY = "sentinel_incident", NOW = "2026-12-21T10:30:00.000Z";
let root, box;
const button = (words) => [...box.querySelectorAll("button")].find((b) => b.textContent === words);
const click = (el) => act(async () => el.click());
const stored = () => JSON.parse(localStorage.getItem(KEY));

beforeEach(async () => {
    vi.useFakeTimers({ now: new Date(NOW), toFake: ["Date", "setInterval", "clearInterval"] });
    localStorage.clear();
    window.scrollTo = () => {};
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
});
afterEach(async () => { await act(async () => root.unmount()); box.remove(); vi.useRealTimers(); });
const open = () => act(async () => root.render(<IncidentClock onNavigate={() => {}} />));
const keep = (more) => localStorage.setItem(KEY, JSON.stringify({ aware: "2026-12-21T09:30:00.000Z", who: ["india"], what: ["data"], where: ["eu"], started: true, ...more }));

it("asks for what is missing, then shows the deadlines", async () => {
    await open();
    await click(button("Show the deadlines"));
    expect(box.querySelector(".inc-go p").textContent).toBe("Enter when you noticed it.");
    await click(button("Just now"));
    const choice = (words) => [...box.querySelectorAll(".inc-ask label")].find((l) => l.textContent.startsWith(words)).querySelector("input");
    await click(choice("Our systems were broken into"));
    await click(choice("Company or public body in India"));
    expect(box.querySelector(".inc-go p").textContent).toBe("One law fits these answers. The first report is due in 6 h.");
    await click(button("Show the deadlines"));
    expect(box.querySelector("h1").textContent).toBe("Tell CERT-In next");
    expect(box.querySelector(".inc-count").textContent).toBe("06:00:00");
});

it("counts down, says when a report is late, and moves on when it is sent", async () => {
    keep();
    await open();
    expect(box.querySelector(".inc-count").textContent).toBe("05:00:00");
    await act(async () => { vi.advanceTimersByTime(61_000); });
    expect(box.querySelector(".inc-count").textContent).toBe("04:58:59");
    await act(async () => { vi.advanceTimersByTime(5 * 3_600_000); });
    expect(box.querySelector("h1").textContent).toBe("The report to CERT-In is late");
    await click(button("Mark as sent"));
    expect(box.querySelector("h1").textContent).toBe("Tell your data protection authority next");
    expect(box.textContent).toContain("Sent 1 min late");
    expect(Object.keys(stored().sent)).toEqual(["certin.report"]);
});

it("starts the next clock from the moment a report was sent", async () => {
    keep({ who: ["maker"], what: ["product"], where: [], sent: { "cra-incident.early": NOW } });
    await open();
    expect(box.textContent).toContain("Not started");
    await click(button("Mark as sent"));
    expect(box.textContent).not.toContain("Not started");
    expect(box.querySelector(".inc-steps li:last-child .inc-left").textContent).toBe("31 days left");
});

it("takes evidence from another page into the draft, with open gaps", async () => {
    keep();
    handOff("/incident", { kind: "Link", subject: "https://bad.example/x", title: "Dangerous. Do not open it.", findings: ["Listed by VirusTotal"], seen: [], flaws: [] }, undefined);
    await open();
    await click(button("Write the draft"));
    const text = box.querySelector("textarea").value;
    expect(text).toContain("hxxps://bad[.]example/x");
    expect(text).toContain("[fill in]");
});

it("deletes everything only after a second question", async () => {
    keep();
    await open();
    await click(button("Delete this incident"));
    expect(stored()).not.toBeNull();
    await click(button("Delete the incident"));
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(box.querySelector("h1").textContent).toBe("Know who to tell, and by when");
});
