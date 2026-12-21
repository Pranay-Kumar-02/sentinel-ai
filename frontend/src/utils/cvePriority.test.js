import { describe, it, expect } from "vitest";
import { feedsLine, pctFloor, tierStyle } from "./cvePriority";

describe("cvePriority", () => {
    it("floors percentages", () => {
        expect(pctFloor(0.99999)).toBe("99.9%");
        expect(pctFloor(0.598)).toBe("59.8%");
        expect(pctFloor(undefined)).toBe("—");
    });
    it("falls back to the lowest tier for unknown values", () => {
        expect(tierStyle("act").label).toBe("Act now");
        expect(tierStyle("bogus").label).toBe("Track");
    });
    it("states feed freshness and unavailability", () => {
        expect(feedsLine({ kev: { catalog_version: "2026.12.18", entries: 1861 }, epss: { score_date: "2026-12-20T12:00:21Z" } }))
            .toBe("Ranked with CISA KEV 2026.12.18 (1,861 CVEs) · EPSS scores of 2026-12-20");
        expect(feedsLine({ kev: {}, epss: {} })).toBe("Ranked with CISA KEV unavailable · EPSS unavailable");
        expect(feedsLine(null)).toBeNull();
    });
});
