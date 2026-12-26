// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../utils/api", () => ({ default: { threatFeedLive: vi.fn(), attacksLive: vi.fn(), attacksDay: vi.fn() }, APIError: class APIError extends Error {}, BASE_URL: "" }));
vi.mock("../../hooks/useSize", () => ({ useSize: () => [{ current: null }, { width: 1200, height: 600 }] }));
// What the plain globe is told to do. Its picture is tested in paint.test.js and in a real browser.
const plain = vi.hoisted(() => ({ works: false, fired: [], closed: 0 }));
vi.mock("./hall/plain", () => ({ createPlainHall: async () => {
    if (!plain.works) throw new Error("This browser cannot draw.");
    const nothing = () => {};
    return { view: { zoom: 1, see: 0, grow: 0 }, size: nothing, places: nothing, hours: nothing, clock: nothing, spin: nothing, touch: nothing, frame: nothing, spot: () => [0, 0, 0], finer: async () => {}, zoom: (k) => k, clear: nothing, fire: (from, to, band) => plain.fired.push([from, to, band]) };
} }));
import api from "../../utils/api";
import { resetSharedThreatFeed } from "../../hooks/useThreatFeed";
import Intelligence from "./index";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
globalThis.ResizeObserver ??= class { observe() {} disconnect() {} };
const now = () => Date.now() / 1000;
// Made-up attacks for the test only. They happened 46 to 50 seconds ago, so they are on now.
const attack = (id, ago, o) => ({ id, t: now() - ago, from: "BR", to: "LV", kind: "sslvpn_login_attempt", level: "high", service: "https", product: "FortiGate (x)", ...o });
const LIVE = () => ({ now: now(), places: { BR: [-53, -11], FR: [2, 46], LV: [25, 57] }, attacks: [attack("a", 46), attack("b", 48, { from: "FR", level: "medium", kind: "vnc_auth_attempt", service: "vnc", product: "RealVNC" }), attack("c", 50)], answered: true });
const DAY = { at: 0, totals: { events: 1234, addresses: 56 }, hours: [{ t: 3600, n: 10 }, { t: 7200, n: 30 }, { t: 10800, n: 4 }], countries: [{ key: "FR", n: 900, addresses: 12 }], services: null, techniques: [{ key: "T1110", n: 800, name: "Brute Force" }], cves: [{ key: "CVE-2024-0001", n: 3, addresses: 1, kev: true }, { key: "CVE-2024-0002", n: 9, kev: false }] };
const item = (id, o) => ({ id, timestamp: "2026-12-22 14:48:19 UTC", severity: "HIGH", type: "Arm", domain: null, ip: `192.0.2.${id}`, ioc: `192.0.2.${id}`, country: "IT", lat: 42, lon: 12, mitre: "T1105", sector: "Unclassified", confidence: 85, description: "x (status: online)", reference: `https://urlhaus.abuse.ch/url/${id}/`, ...o });
const ITEMS = [item(1), item(2), item(3, { type: "Mozi", severity: "LOW", country: "CN", lat: 31, lon: 121, description: "x (status: offline)" })];
let root, box;
const show = async () => {
    HTMLCanvasElement.prototype.getContext = () => null;
    box = document.body.appendChild(document.createElement("div"));
    root = createRoot(box);
    await act(async () => root.render(createElement(Intelligence, { onNavigate: () => {} })));
};
const click = (el) => act(async () => el.click());
const rows = () => [...box.querySelectorAll("tbody tr")].map((r) => r.textContent);
beforeEach(() => { plain.works = false; plain.fired.length = 0; resetSharedThreatFeed(); api.threatFeedLive.mockReset().mockResolvedValue({ items: ITEMS }); api.attacksLive.mockReset().mockRejectedValue(new Error("The attack feed did not answer.")); api.attacksDay.mockReset().mockRejectedValue(new Error("The attack feed did not answer.")); });
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });

it("shows the same reports on the map, in the timeline and in the table", async () => {
    api.threatFeedLive.mockResolvedValue({ items: ITEMS });
    await show();
    expect(rows()).toHaveLength(3);
    expect([...box.querySelectorAll(".intel-map button")].map((b) => b.getAttribute("aria-label"))).toEqual(["Italy, 2 reports", "China, 1 report"]);
    expect(box.querySelector(".intel-times svg").getAttribute("aria-label")).toMatch(/Arm: 2.*Mozi: 1/);
    expect(box.textContent).not.toMatch(/Unclassified|COMMAND/);
});
it("filters by malware and by place, and opens a full record", async () => {
    api.threatFeedLive.mockResolvedValue({ items: ITEMS });
    await show();
    await click(box.querySelector('.intel-map button[aria-label^="China"]'));
    expect(rows()).toHaveLength(1);
    expect(box.querySelector(".intel-card").textContent).toMatch(/Mozi.*192\.0\.2\.3.*Offline.*Low.*85%.*T1105/s);
    await click([...box.querySelectorAll(".ns-chips button")].find((b) => b.textContent.startsWith("Arm")));
    expect(box.textContent).toMatch(/No report matches these filters/);
});
it("never shows an empty feed as good news", async () => {
    api.threatFeedLive.mockRejectedValue(new Error("Threat feed not configured: set URLHAUS_AUTH_KEY"));
    await show();
    expect(box.querySelector(".intel-now h2").textContent).toMatch(/did not answer|not set up/);
    expect(box.querySelector("table")).toBeNull();
});
it("shows the attacks that came in, and the day's counts, without the 3D globe too", async () => {
    api.attacksLive.mockImplementation(async () => LIVE()); api.attacksDay.mockResolvedValue(DAY);
    await show();
    await act(async () => { await new Promise((r) => setTimeout(r, 1400)); });
    const hall = box.querySelector(".hall");
    expect(hall.dataset.scene).toBe("failed");
    expect(hall.querySelector(".hall-live").textContent).toMatch(/Live, 45 seconds behind/);
    expect(hall.querySelector(".hall-counts dd").textContent).toBe("3");
    expect(hall.querySelector(".hall-bands").textContent).toBe("High2Medium1Low0");
    expect(hall.querySelector(".hall-log").textContent).toMatch(/Brazil to Latvia\s*VPN login attempt, FortiGate/);
    await click(hall.querySelectorAll(".hall-bands button")[1]);
    expect(hall.querySelector(".hall-log").textContent).not.toMatch(/Brazil/);
    expect(box.querySelector(".day-work").textContent).toMatch(/France900.*This part did not answer.*Brute Force800.*CVE-2024-00013 tries from 1 address/s);
    expect(box.querySelector(".day-work").textContent).not.toMatch(/CVE-2024-0002/);
});
it("sends the real attacks to the plain globe when the browser has no 3D graphics, and says so", async () => {
    plain.works = true; api.attacksLive.mockImplementation(async () => LIVE()); api.attacksDay.mockResolvedValue(DAY);
    await show();
    await act(async () => { await new Promise((r) => setTimeout(r, 1400)); });
    const hall = box.querySelector(".hall");
    expect(hall.dataset.scene).toBe("plain");
    // Only what landed in the last seconds before the globe was ready is drawn; the rest is counted.
    expect(plain.fired).toEqual([[[-53, -11], [25, 57], 2]]);
    expect(hall.querySelector(".hall-counts dd").textContent).toBe("3");
    expect(hall.querySelector(".hall-key").textContent).toMatch(/3D graphics turned off.*same live data.*close the browser fully/);
    expect(hall.querySelector(".hall-hand").textContent).toMatch(/turning/);
    expect(hall.querySelector(".hall-flat")).toBeNull();
    expect(hall.querySelectorAll("canvas")).toHaveLength(1);
});
it("draws and counts no attacks when the attack feed is down", async () => {
    await show();
    const hall = box.querySelector(".hall");
    expect(hall.textContent).toMatch(/No connection.*Without real data no rays are drawn/s);
    expect(hall.querySelector(".hall-counts, .hall-log, .hall-bands")).toBeNull();
});
