// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../../utils/api", () => ({ default: { threatFeedLive: vi.fn() }, APIError: class APIError extends Error {}, BASE_URL: "" }));
vi.mock("../../hooks/useSize", () => ({ useSize: () => [{ current: null }, { width: 1200, height: 600 }] }));
vi.mock("../../hooks/useTheme", () => ({ useTheme: () => ({ colors: {} }) }));
import api from "../../utils/api";
import { resetSharedThreatFeed } from "../../hooks/useThreatFeed";
import Intelligence from "./index";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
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
beforeEach(() => { resetSharedThreatFeed(); api.threatFeedLive.mockReset(); });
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
    expect(box.querySelector("h1").textContent).toMatch(/did not answer|not set up/);
    expect(box.querySelector("table")).toBeNull();
});
