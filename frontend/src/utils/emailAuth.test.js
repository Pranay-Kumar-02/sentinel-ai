import { describe, it, expect } from "vitest";
import { authKind, summarizeAuth } from "./emailAuth";

describe("authKind", () => {
    it("maps RFC 8601 results", () => {
        expect(["pass", "fail", "softfail", "none", "temperror", "not_checked", undefined].map(authKind))
            .toEqual(["pass", "fail", "weak", "weak", "error", "unchecked", "unchecked"]);
    });
});

describe("summarizeAuth", () => {
    it("does not call unchecked results failures", () => {
        const s = summarizeAuth(["not_checked", "none", "not_checked"]);
        expect(s.tone).toBe("amber");
        expect(s.text).not.toMatch(/failed/);
        expect(summarizeAuth(["not_checked", "not_checked", "not_checked"]).tone).toBe("muted");
    });
    it("reports observed failures and full passes", () => {
        expect(summarizeAuth(["pass", "pass", "fail"]).text).toBe("✕ 1 of 3 checks failed");
        expect(summarizeAuth(["pass", "pass", "pass"]).tone).toBe("green");
    });
});
