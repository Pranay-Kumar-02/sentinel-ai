import { describe, expect, it } from "vitest";
import { countryName, exploited, feedView, minutesText, situation, sunAt, utcTime } from "./watch";

const kev = (due) => ({ score: 9.5, priority: { tier: "act", kev: { due_date: due } } });
const plain = { score: 8, priority: { tier: "track", kev: null } };
const feeds = { kev: { catalog_version: "2026.12.22" } };
const ready = (cves, f = feeds) => situation({ status: "ready", cves, feeds: f }, "2026-12-23");

describe("situation", () => {
    it("counts only flaws reported as exploited", () => {
        expect(exploited([kev("2026-12-20"), plain, { ssvc: { exploitation: "active" } }])).toHaveLength(2);
        expect(ready([kev("2026-12-20"), kev("2026-12-30"), plain])).toMatchObject({ title: "Two new flaws are being exploited now" });
        expect(ready([kev("2026-12-20"), kev("2026-12-30")]).words).toContain("For 1 of them");
        expect(ready([kev("2026-12-20")]).words).toContain("fixing it has passed");
    });
    it("does not say nothing is exploited when CISA's list is missing", () => {
        expect(ready([plain], { kev: { error: "down" } }).words).toContain("cannot say");
        expect(ready([plain]).title).toBe("No listed flaw is known to be exploited");
    });
    it("says so when the data is loading, failed or empty", () => {
        expect(situation({ status: "failed", cves: [] }, "").title).toContain("could not be loaded");
        expect(situation({ status: "loading", cves: [] }, "").title).toContain("Reading");
        expect(ready([]).title).toBe("No flaws came back");
    });
});

describe("feedView", () => {
    const items = [
        { id: 1, timestamp: "2026-12-22 17:17:10 UTC", ip: "192.0.2.1", type: "Arm", country: "VE", lat: 10, lon: -71 },
        { id: 2, timestamp: "2026-12-22 16:58:10 UTC", ip: "192.0.2.1", type: "Arm", country: "VE", lat: 10, lon: -71 },
        { id: 3, timestamp: "2026-12-22 17:00:10 UTC", domain: "files.example", type: "Elf", country: null, lat: null, lon: null },
    ];
    it("groups hosts, places and types without inventing a location", () => {
        const v = feedView(items);
        expect(v).toMatchObject({ count: 3, minutes: 19 });
        expect(v.hosts[0]).toMatchObject({ host: "192.0.2.1", count: 2, at: [-71, 10] });
        expect(v.hosts[1].at).toBeNull();
        expect(v.places).toEqual([{ name: "Venezuela", count: 2, lon: -71, lat: 10 }]);
        expect(v.types.map((t) => t.count)).toEqual([2, 1]);
    });
    it("copes with an empty feed", () => {
        expect(feedView([])).toEqual({ count: 0, minutes: null, hosts: [], places: [], types: [] });
    });
});

it("counts one minute as one", () => {
    expect([1, 2, 19].map(minutesText)).toEqual(["1 minute", "2 minutes", "19 minutes"]);
});

it("reads feed and NVD times as UTC, and names places", () => {
    expect(utcTime("2026-12-22 17:17:10 UTC")).toBe(Date.UTC(2026, 11, 22, 17, 17, 10));
    expect(utcTime("2026-12-17T16:18:20.400")).toBe(Date.UTC(2026, 11, 17, 16, 18, 20, 400));
    expect(utcTime(null)).toBeNull();
    expect(countryName("NI")).toBe("Nicaragua");
    expect(countryName(null)).toBe("Unknown place");
});

it("puts the sun over the right place", () => {
    const [lon, lat] = sunAt(Date.UTC(2026, 11, 22, 18));
    expect(lon).toBe(-90);
    expect(lat).toBeCloseTo(-23.4, 0);
});
