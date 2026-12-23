import { describe, expect, it } from "vitest";
import { formatRetrieved } from "./time";

describe("formatRetrieved", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    it("describes recency", () => {
        expect(formatRetrieved("2026-12-21T11:59:50Z", now)).toBe("just now");
        expect(formatRetrieved("2026-12-21T11:15:00Z", now)).toBe("45 min ago");
        expect(formatRetrieved("2026-12-20T12:00:00Z", now)).toBe("24 h ago");
        expect(formatRetrieved("2026-11-01T00:00:00Z", now)).toBe("2026-11-01");
        expect(formatRetrieved("nope", now)).toBe("time unknown");
    });
});
