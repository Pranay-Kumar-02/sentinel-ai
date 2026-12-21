import { describe, it, expect } from "vitest";
import { formatRegistrar } from "./formatters";

describe("formatRegistrar", () => {
    it("returns registrar names", () => {
        expect(formatRegistrar("MarkMonitor Inc.")).toBe("MarkMonitor Inc.");
    });

    it("never returns non-strings (a raw RDAP vCard array crashed the OSINT page)", () => {
        expect(formatRegistrar(["version", {}, "text", "4.0"])).toBe("Unknown");
        expect(formatRegistrar({})).toBe("Unknown");
        expect(formatRegistrar(null)).toBe("Unknown");
        expect(formatRegistrar("   ")).toBe("Unknown");
    });
});
