import { describe, expect, it } from "vitest";
import { arrivals, feedHeadline, feedRows, meaningOf, stateOf } from "./feedReport";

const item = (o) => ({ id: Math.random(), timestamp: "2026-12-22 14:48:19 UTC", severity: "HIGH", type: "Arm", domain: null, ip: "192.0.2.1", ioc: "192.0.2.1", country: "IT", description: "Arm — 192.0.2.1 (status: online)", ...o });
const git = (o) => item({ domain: "raw.githubusercontent.com", ioc: "raw.githubusercontent.com", ip: "192.0.2.9", country: "US", type: "Devpopper", ...o });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

describe("feedHeadline", () => {
    it("names the host that served most of the reports, and what the rest are", () => {
        const { title, words } = feedHeadline([...many(16, () => git()), ...many(9, (i) => item({ ip: `192.0.2.${i}`, country: ["IT", "CN", "BH"][i % 3] }))]);
        expect(title).toBe("GitHub’s file host served 16 of the last 25");
        expect(words).toBe("Every one carries Devpopper. The other 9 sit on 9 servers in 3 countries.");
    });
    it("words a single other report correctly", () => {
        expect(feedHeadline([...many(24, () => git()), item({ country: "CN" })]).words).toBe("Every one carries Devpopper. The other one sits on 1 server in China.");
    });
    it("says so when one host served every report", () => {
        expect(feedHeadline(many(25, () => git())).title).toBe("GitHub’s file host served all of the last 25");
    });
    it("names the most common tag when no host stands out", () => {
        const { title, words } = feedHeadline([...many(18, (i) => item({ ip: `192.0.2.${i}` })), ...many(7, (i) => item({ ip: `198.51.100.${i}`, type: `T${i}` }))]);
        expect(title).toBe("Arm is the tag on 18 of the last 25 reports");
        expect(words).toMatch(/25 servers in Italy/);
    });
    it("stays plain when nothing stands out, and copes with unknown places", () => {
        expect(feedHeadline([item({ country: "Unknown" })])).toEqual({ title: "1 malware link just reported", words: "They point to 1 server." });
    });
});

describe("feedRows", () => {
    it("joins reports of the same server, malware, minute and state", () => {
        const rows = feedRows([git({ severity: "LOW" }), git({ timestamp: "2026-12-22 14:48:59 UTC", severity: "CRITICAL" }), git({ timestamp: "2026-12-22 14:49:01 UTC" })]);
        expect(rows.map((r) => [r.time, r.list.length, r.severity])).toEqual([["14:49", 1, "HIGH"], ["14:48", 2, "CRITICAL"]]);
    });
    it("reads the state URLhaus gave, and does not guess", () => {
        expect([stateOf(item()), stateOf({ description: "x (status: offline)" }), stateOf({})]).toEqual(["Online", "Offline", "Unknown"]);
    });
});

describe("arrivals", () => {
    it("counts every report once, inside the axis", () => {
        const items = many(30, (i) => item({ timestamp: `2026-12-22 14:${String(i + 10)}:00 UTC` }));
        for (const w of [240, 1200]) {
            const a = arrivals(items, w);
            expect(a.rows[0].slots.reduce((s, x) => s + x.n, 0)).toBe(30);
            expect(a.rows[0].slots.every((x) => x.t >= a.start && x.t <= a.end)).toBe(true);
            expect(a.ticks.length).toBeGreaterThan(0);
        }
    });
    it("handles reports from one second, and reports without a time", () => {
        expect(arrivals([item()], 800).rows[0].slots).toHaveLength(1);
        expect(arrivals([item({ timestamp: "soon" })], 800)).toBeNull();
    });
});

it("explains known tags only", () => {
    expect(meaningOf("Mozi")).toMatch(/botnet/);
    expect(meaningOf("Qx9")).toBeNull();
});
