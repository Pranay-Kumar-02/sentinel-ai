import { describe, it, expect } from "vitest";
import { countScansToday } from "./scanHistory";

describe("countScansToday", () => {
    const now = new Date(2026, 11, 21, 15, 0, 0);

    it("counts only entries from the same local day", () => {
        const history = [
            { timestamp: new Date(2026, 11, 21, 9, 30).toISOString() },
            { timestamp: new Date(2026, 11, 21, 0, 1).toISOString() },
            { timestamp: new Date(2026, 11, 20, 23, 59).toISOString() },
            { timestamp: new Date(2025, 11, 21, 12, 0).toISOString() },
        ];
        expect(countScansToday(history, now)).toBe(2);
    });

    it("ignores malformed entries and non-arrays", () => {
        expect(countScansToday([{}, { timestamp: "not a date" }, null], now)).toBe(0);
        expect(countScansToday(null, now)).toBe(0);
        expect(countScansToday({ timestamp: now.toISOString() }, now)).toBe(0);
    });
});
